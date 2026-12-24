import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { TURN_ON_TIMEOUT_MS, LookupTurnOn } from './fine-lookup-turn-on';
import { lookupSettings } from './fine-lookup.testing';

const OFF = lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE', manualCapCents: 7300 });
const ON = lookupSettings({ dayOfMonth: 28, nextRunDate: '2026-12-28' });

describe('ligar a busca automática (LookupTurnOn)', () => {
  let put: Subject<FineLookupSettings>;
  let company: string;
  const update = vi.fn();
  const get = vi.fn();
  const answered = vi.fn();
  const refreshed = vi.fn();

  function flow(settings = OFF) {
    return TestBed.runInInjectionContext(() => new LookupTurnOn(signal(settings), { answered, refreshed }));
  }
  const lost = (status = 0) => new HttpErrorResponse({ status });

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-21T15:00:00Z') });
    vi.clearAllMocks();
    put = new Subject();
    company = 'c-1';
    update.mockImplementation(() => put);
    get.mockImplementation(() => of(OFF));
    TestBed.configureTestingModule({
      providers: [
        { provide: FineLookupSettingsService, useValue: { update, get } },
        { provide: SessionService, useValue: { getItem: () => company, clears: 0 } },
        { provide: NotificationService, useValue: { error: vi.fn(), success: vi.fn() } },
      ],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('escolher e avançar não envia nada; só a confirmação manda, uma vez, com o limite que já valia', () => {
    const f = flow();
    expect([f.frequency(), f.day(), f.step()]).toEqual(['MONTHLY', 28, 'choose']);
    f.confirm();
    expect(update).not.toHaveBeenCalled();
    f.choose('WEEKLY');
    f.pickWeekday(3);
    f.next();
    expect(update).not.toHaveBeenCalled();
    f.confirm();
    f.confirm();
    f.back();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toEqual({ frequency: 'WEEKLY', manualCapCents: 7300, dayOfMonth: null, weekday: 3 });
    expect((update.mock.calls[0][1] as HttpContext).get(OWNED_HTTP_ERRORS)).toBe(true);
    expect([f.step(), f.locked()]).toEqual(['confirm', true]);
    put.next(ON);
    put.complete();
    expect(answered).toHaveBeenCalledExactlyOnceWith(ON);
    expect(f.phase()).toBe('done');
    f.confirm();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it.each([0, 500, 503])('resposta perdida (%s) e a releitura diz ligada: é sucesso', (status) => {
    get.mockImplementation(() => of(ON));
    const f = flow();
    f.next();
    f.confirm();
    put.error(lost(status));
    expect(f.trouble()).toBeNull();
    expect(answered).toHaveBeenCalledExactlyOnceWith(ON);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('servidor mudo: desiste, relê, e só então diz que nada foi cobrado; a escolha fica', () => {
    const read = new Subject<FineLookupSettings>();
    get.mockImplementation(() => read);
    const f = flow();
    f.choose('BIWEEKLY');
    f.next();
    f.confirm();
    vi.advanceTimersByTime(TURN_ON_TIMEOUT_MS + 1);
    expect(get).toHaveBeenCalledTimes(1);
    expect([f.trouble(), f.locked()]).toEqual([null, true]);
    read.next(OFF);
    read.complete();
    expect(f.trouble()).toEqual({ kind: 'off', text: 'Não foi possível ligar. Nada foi cobrado. Tente de novo.' });
    expect([f.frequency(), f.step(), f.locked()]).toEqual(['BIWEEKLY', 'confirm', false]);
    expect(refreshed).toHaveBeenCalledWith(OFF);
  });

  it('nem a releitura respondeu: diz que não confirmou e oferece conferir, sem mandar de novo', () => {
    get.mockImplementation(() => throwError(() => lost()));
    const f = flow();
    f.next();
    f.confirm();
    put.error(lost());
    expect(f.trouble()?.kind).toBe('unknown');
    expect(f.trouble()?.text).not.toMatch(/cobrad/);
    f.confirm();
    expect(update).toHaveBeenCalledTimes(1);
    get.mockImplementation(() => of(ON));
    f.checkAgain();
    expect(answered).toHaveBeenCalledExactlyOnceWith(ON);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('recusa do servidor: a frase dele, sem falar de cobrança, e a situação é relida', () => {
    const f = flow();
    f.next();
    f.confirm();
    put.error(new HttpErrorResponse({
      status: 400,
      error: { message: 'Há um pagamento em atraso.', code: 'FINES_PAID_FREQUENCY_UNAVAILABLE' },
    }));
    expect(f.trouble()).toEqual({ kind: 'refused', text: 'Há um pagamento em atraso.' });
    expect(refreshed).toHaveBeenCalledWith(OFF);
    expect(answered).not.toHaveBeenCalled();
  });

  it('trocou de empresa no meio: a resposta da outra não age nesta', () => {
    const f = flow();
    f.next();
    f.confirm();
    company = 'c-2';
    put.next(ON);
    expect(answered).not.toHaveBeenCalled();
  });

  it('as frases do dia seguem o servidor', () => {
    const f = flow();
    expect(f.hint()).toBe('A busca sai de madrugada.');
    f.pickDay(5);
    expect(f.hint()).toBe('O dia 5 já passou: a primeira busca pode sair já na próxima madrugada.');
    f.pickDay(21);
    expect(f.hint()).toBe('O dia 21 é hoje: a primeira busca pode sair já na próxima madrugada.');
    f.choose('BIWEEKLY');
    expect(f.hint()).toMatch(/3ª busca/);
    f.choose('WEEKLY');
    expect(f.hint()).toMatch(/5ª busca/);
    expect(f.plan()).toBe('Semanal, toda segunda');
  });
});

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
import { SETTLED_MS, TURN_ON_TIMEOUT_MS, LookupTurnOn } from './fine-lookup-turn-on';
import { lookupSettings } from './fine-lookup.testing';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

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
    const f = flow();
    f.next();
    f.confirm();
    get.mockImplementation(() => of(ON));
    put.error(lost(status));
    expect(f.trouble()).toBeNull();
    expect(answered).toHaveBeenCalledExactlyOnceWith(ON);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it.each([0, 502, 504])('resposta perdida (%s) e a releitura diz desligada: o pedido ainda pode entrar, nada se afirma', (status) => {
    const f = flow();
    f.next();
    f.confirm();
    put.error(lost(status));
    expect(f.trouble()?.kind).toBe('unknown');
    expect(f.trouble()?.text).not.toMatch(/cobrad/);
    f.confirm();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('servidor mudo: relê e não conclui; conferir cedo segue sem saber, e só depois do prazo libera tentar', () => {
    const f = flow();
    f.choose('BIWEEKLY');
    f.next();
    f.confirm();
    const read = new Subject<FineLookupSettings>();
    get.mockImplementation(() => read);
    vi.advanceTimersByTime(TURN_ON_TIMEOUT_MS + 1);
    expect(get).toHaveBeenCalledTimes(2);
    expect([f.trouble(), f.locked()]).toEqual([null, true]);
    read.next(OFF);
    read.complete();
    expect(f.trouble()?.kind).toBe('unknown');
    get.mockImplementation(() => of(OFF));
    f.checkAgain();
    expect(f.trouble()?.kind).toBe('unknown');
    vi.advanceTimersByTime(SETTLED_MS);
    f.checkAgain();
    expect(f.trouble()?.kind).toBe('off');
    expect(f.trouble()?.text).not.toMatch(/cobrad/);
    expect(update).toHaveBeenCalledTimes(1);
    expect([f.frequency(), f.step(), f.locked()]).toEqual(['BIWEEKLY', 'confirm', false]);
    expect(refreshed).toHaveBeenCalledWith(OFF);
  });

  it('nem a releitura respondeu: diz que não confirmou e oferece conferir, sem mandar de novo', () => {
    const f = flow();
    f.next();
    f.confirm();
    get.mockImplementation(() => throwError(() => lost()));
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

  it('o limite que vai é o de agora, não o de quando a página abriu', () => {
    get.mockImplementation(() => of({ ...OFF, manualCapCents: 12000 }));
    const f = flow();
    f.next();
    f.confirm();
    expect(update.mock.calls[0][0]).toMatchObject({ frequency: 'MONTHLY', manualCapCents: 12000 });
  });

  it('sem conseguir ler antes, nada é enviado, e dá para tentar de novo', () => {
    get.mockImplementation(() => throwError(() => lost()));
    const f = flow();
    f.next();
    f.confirm();
    expect(update).not.toHaveBeenCalled();
    expect(f.trouble()?.kind).toBe('refused');
    get.mockImplementation(() => of(OFF));
    f.confirm();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('o preço mudou depois de a tela abrir: mostra o novo e pede outra confirmação', () => {
    const dearer = { ...OFF, estimatedMonthlyCents: { ...OFF.estimatedMonthlyCents, MONTHLY: 9999 } } as FineLookupSettings;
    get.mockImplementation(() => of(dearer));
    const f = flow();
    f.next();
    f.confirm();
    expect(update).not.toHaveBeenCalled();
    expect(refreshed).toHaveBeenCalledWith(dearer);
    expect(f.trouble()?.text).toMatch(/valor mudou/);
  });

  it('já ligada por outra pessoa: não grava por cima', () => {
    get.mockImplementation(() => of(ON));
    const f = flow();
    f.next();
    f.confirm();
    expect(update).not.toHaveBeenCalled();
    expect(answered).toHaveBeenCalledExactlyOnceWith(ON);
  });

  it('trocou de empresa durante a leitura de antes: não envia para a outra', () => {
    const read = new Subject<FineLookupSettings>();
    get.mockImplementation(() => read);
    const f = flow();
    f.next();
    f.confirm();
    company = 'c-2';
    read.next(OFF);
    expect(update).not.toHaveBeenCalled();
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

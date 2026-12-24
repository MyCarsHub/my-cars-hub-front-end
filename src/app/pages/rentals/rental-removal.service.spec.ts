import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { RentalRemovalService, UNDO_MS } from './rental-removal.service';
import { RentalService } from './rental.service';

describe('RentalRemovalService', () => {
  let service: RentalRemovalService;
  let notifications: NotificationService;
  let answers: Subject<void>[];
  let remove: ReturnType<typeof vi.fn>;
  let getById: ReturnType<typeof vi.fn>;
  let company: string;
  let user: string | null;
  const page = { done: vi.fn(), failed: vi.fn() };

  const toast = () => notifications.notifications().find((n) => n.countdown);
  const fail = (status: number, message?: string): void =>
    answers[answers.length - 1].error(
      new HttpErrorResponse({ status, error: message ? { message } : null }),
    );
  const ask = (id = 'r-1', removeOverdue = false): void =>
    service.schedule({ id, removeOverdue }, page);

  beforeEach(() => {
    vi.useFakeTimers();
    company = 'c-1';
    user = 'u-1';
    answers = [];
    page.done.mockReset();
    page.failed.mockReset();
    remove = vi.fn(() => {
      const answer = new Subject<void>();
      answers.push(answer);
      return answer;
    });
    getById = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: RentalService, useValue: { remove, getById } },
        {
          provide: SessionService,
          useValue: {
            getUserId: () => user,
            getCompanyIdFromToken: () => company,
            getToken: () => null,
          },
        },
      ],
    });
    service = TestBed.inject(RentalRemovalService);
    notifications = TestBed.inject(NotificationService);
  });

  afterEach(() => {
    TestBed.inject(TenantResetRegistry).run();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('the row leaves at once and NOTHING is sent before the five seconds', () => {
    ask('r-1', true);
    expect([...service.gone()]).toEqual(['r-1']);
    expect(toast()).toMatchObject({ message: 'Aluguel excluído', action: { label: 'Desfazer' } });
    vi.advanceTimersByTime(UNDO_MS - 200);
    expect(remove).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.calls[0].slice(0, 2)).toEqual(['r-1', true]);
    expect(toast()).toBeUndefined();
    answers[0].next();
    expect(page.done).toHaveBeenCalledTimes(1);
    expect(service.gone().has('r-1')).toBe(true);
  });

  it('undo: the row is back and nothing is ever sent', () => {
    ask();
    toast()!.action!.run();
    vi.advanceTimersByTime(UNDO_MS * 3);
    expect(remove).not.toHaveBeenCalled();
    expect(service.gone().size).toBe(0);
    expect(toast()).toBeUndefined();
  });

  it('the finger on the notice stops the time', () => {
    ask();
    vi.advanceTimersByTime(2000);
    toast()!.countdown!.hold(true);
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(remove).not.toHaveBeenCalled();
    expect(Math.ceil(toast()!.countdown!.left() / 1000)).toBe(3);
    toast()!.countdown!.hold(false);
    vi.advanceTimersByTime(3200);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('the app out of sight stops the time too: closed there, nothing is deleted', () => {
    ask();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.advanceTimersByTime(UNDO_MS * 4);
    expect(remove).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    vi.advanceTimersByTime(UNDO_MS + 200);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('closing the app cancels', () => {
    ask();
    window.dispatchEvent(new Event('pagehide'));
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(remove).not.toHaveBeenCalled();
    expect(service.gone().size).toBe(0);
  });

  it('signing out or switching company cancels, even with the page leaving right after', () => {
    ask();
    TestBed.inject(TenantResetRegistry).run();
    company = 'c-2';
    service.leave(page);
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(remove).not.toHaveBeenCalled();
    expect(service.gone().size).toBe(0);
  });

  it.each([
    ['company', () => (company = 'c-2')],
    ['person', () => (user = 'u-2')],
    ['session', () => (user = null)],
  ])('another %s in the session, without the warning: still never sent', (_, change) => {
    ask();
    change();
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(remove).not.toHaveBeenCalled();
    expect(service.gone().size).toBe(0);
  });

  it('leaving the page sends at once, only once, and a refusal reaches the person as a notice', () => {
    ask();
    service.leave(page);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(toast()).toBeUndefined();
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(remove).toHaveBeenCalledTimes(1);
    fail(409, 'Há uma vistoria em andamento.');
    expect(page.failed).not.toHaveBeenCalled();
    expect(notifications.notifications().at(-1)).toMatchObject({
      kind: 'error',
      message: 'Há uma vistoria em andamento.',
    });
  });

  it.each([
    [409, 'Há uma vistoria em andamento.'],
    [500, 'Não deu para confirmar'],
    [0, 'Não deu para confirmar'],
  ])(
    'leaving with the request on its way, refused (%s): the person still hears it',
    (status, text) => {
      getById.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      ask();
      vi.advanceTimersByTime(UNDO_MS + 200);
      service.leave(page);
      expect(remove).toHaveBeenCalledTimes(1);
      fail(status, 'Há uma vistoria em andamento.');
      expect(page.failed).not.toHaveBeenCalled();
      expect(service.gone().size).toBe(0);
      const told = notifications.notifications().at(-1)!;
      expect(told.kind).toBe('error');
      expect(told.message).toContain(text);
    },
  );

  it('leaving with the request on its way, done: the page that is gone is not called', () => {
    ask();
    vi.advanceTimersByTime(UNDO_MS + 200);
    service.leave(page);
    answers[0].next();
    expect(page.done).not.toHaveBeenCalled();
    expect(notifications.notifications()).toHaveLength(0);
  });

  it('the session is about to end: not sent when the page leaves, and the person is told', () => {
    ask();
    const registry = TestBed.inject(TenantResetRegistry);
    registry.dropUnsent();
    service.leave(page);
    // A troca de sessão que vem depois limpa os avisos; este fica.
    registry.run();
    expect(notifications.notifications().at(-1)).toMatchObject({
      kind: 'warning',
      message: 'O aluguel não foi excluído: a sessão terminou antes.',
    });
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(remove).not.toHaveBeenCalled();
    expect(toast()).toBeUndefined();
    expect(service.gone().size).toBe(0);
  });

  it('nothing waiting when the session ends: nothing to say', () => {
    TestBed.inject(TenantResetRegistry).dropUnsent();
    TestBed.inject(TenantResetRegistry).run();
    expect(notifications.notifications()).toHaveLength(0);
  });

  it('another page leaving does not send it', () => {
    ask();
    service.leave({ done: vi.fn(), failed: vi.fn() });
    expect(remove).not.toHaveBeenCalled();
  });

  it('a second delete sends the first and opens its own five seconds', () => {
    ask('r-1');
    vi.advanceTimersByTime(3000);
    ask('r-2');
    expect(remove.mock.calls.map((c) => c[0])).toEqual(['r-1']);
    expect(notifications.notifications().filter((n) => n.countdown)).toHaveLength(1);
    vi.advanceTimersByTime(3000);
    expect(remove).toHaveBeenCalledTimes(1);
    toast()!.action!.run();
    vi.advanceTimersByTime(UNDO_MS * 2);
    expect(remove).toHaveBeenCalledTimes(1);
    expect([...service.gone()]).toEqual(['r-1']);
  });

  describe('the answer', () => {
    beforeEach(() => {
      ask();
      vi.advanceTimersByTime(UNDO_MS + 200);
    });

    it('refused: the row is back with the reason of the server', () => {
      fail(409, 'O contrato ainda está em assinatura.');
      expect(service.gone().size).toBe(0);
      expect(page.failed).toHaveBeenCalledWith('O contrato ainda está em assinatura.');
      expect(getById).not.toHaveBeenCalled();
    });

    it('404: it was already gone', () => {
      fail(404);
      expect(page.done).toHaveBeenCalled();
      expect(service.gone().has('r-1')).toBe(true);
    });

    it.each([0, 502, 504])('lost (%s): reads again before saying anything', (status) => {
      const read = new Subject<unknown>();
      getById.mockReturnValue(read);
      fail(status);
      expect(getById.mock.calls[0][0]).toBe('r-1');
      expect(page.failed).not.toHaveBeenCalled();
      expect(service.gone().has('r-1')).toBe(true);
      read.error(new HttpErrorResponse({ status: 404 }));
      expect(page.done).toHaveBeenCalled();
      expect(page.failed).not.toHaveBeenCalled();
    });

    it('lost, and the rental is still there: the row is back', () => {
      const read = new Subject<unknown>();
      getById.mockReturnValue(read);
      fail(0);
      read.next({ id: 'r-1' });
      expect(service.gone().size).toBe(0);
      expect(page.failed.mock.calls[0][0]).toContain('não foi excluído');
    });

    it('lost, and the reading fails too: it does not claim either way', () => {
      getById.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      fail(0);
      expect(service.gone().size).toBe(0);
      expect(page.failed.mock.calls[0][0]).toContain('Não deu para confirmar');
    });

    it('arriving in another session: says nothing', () => {
      TestBed.inject(TenantResetRegistry).run();
      fail(409, 'Segredo da empresa anterior');
      expect(page.failed).not.toHaveBeenCalled();
      expect(notifications.notifications()).toHaveLength(0);
    });
  });
});

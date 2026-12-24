import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from './api-error.service';
import { NotificationService } from './notification.service';
import { RecordWrites, clip, isAnswerLost } from './record-write';
import { RentalVisit } from './rental-visit';
import { SessionService } from './session.service';

const WORDS = { maybe: 'O registro pode ter sido salvo.', refused: 'Não foi possível salvar.' };
const failed = (status: number, message?: string) =>
  new HttpErrorResponse({ status, error: message ? { message } : null });

describe('isAnswerLost', () => {
  it.each([
    [0, true], [500, true], [503, true], [400, false], [404, false], [409, false],
  ])('status %i: %s', (status, lost) => {
    expect(isAnswerLost(failed(status))).toBe(lost);
  });

  it('um erro que não veio do servidor também deixa a dúvida', () => {
    expect(isAnswerLost(new Error('x'))).toBe(true);
  });
});

describe('clip', () => {
  it('corta só o que passa do limite, sem espaço antes das reticências', () => {
    expect(clip('Curto')).toBe('Curto');
    expect(clip('abcde fgh', 6)).toBe('abcde…');
  });
});

describe('RecordWrites', () => {
  const notifications = { error: vi.fn(), success: vi.fn() };
  let visit: RentalVisit;
  let writes: RecordWrites;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [{ provide: NotificationService, useValue: notifications }] });
    TestBed.runInInjectionContext(() => {
      visit = new RentalVisit();
      writes = new RecordWrites(visit);
    });
  });

  function send() {
    const answer = new Subject<string>();
    const next = vi.fn();
    const error = vi.fn();
    answer.pipe(writes.answer('Registro X', WORDS)).subscribe({ next, error });
    return { answer, next, error };
  }

  it('com o registro aberto, a resposta e a falha chegam à tela, sem aviso', () => {
    const ok = send();
    ok.answer.next('salvo');
    expect(ok.next).toHaveBeenCalledWith('salvo');
    const bad = send();
    bad.answer.error(failed(409, 'Alterado por outra pessoa.'));
    expect(bad.error).toHaveBeenCalledTimes(1);
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('depois de sair, o sucesso não age na tela nem avisa', () => {
    const { answer, next } = send();
    visit.leave();
    answer.next('salvo');
    expect(next).not.toHaveBeenCalled();
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('depois de sair, a recusa é avisada com o nome do registro e o motivo do servidor', () => {
    const { answer, error } = send();
    visit.leave();
    answer.error(failed(409, 'Alterado por outra pessoa.'));
    expect(error).not.toHaveBeenCalled();
    expect(notifications.error).toHaveBeenCalledExactlyOnceWith('Registro X: Alterado por outra pessoa.');
  });

  it('depois de sair, a resposta perdida diz que pode ter sido salvo', () => {
    const { answer } = send();
    visit.leave();
    answer.error(failed(0));
    expect(notifications.error).toHaveBeenCalledExactlyOnceWith(
      'Registro X: Não recebemos a resposta do servidor. O registro pode ter sido salvo. Confira antes de repetir.',
    );
  });

  it('a sessão vencida já tem o aviso dela', () => {
    const { answer } = send();
    visit.leave();
    answer.error(failed(401));
    expect(notifications.error).not.toHaveBeenCalled();
  });

  describe.each([
    ['saiu da conta', () => TestBed.inject(SessionService).clear()],
    ['trocou de empresa', () => TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra')],
  ] as const)('a pessoa %s com o pedido no caminho', (_, change) => {
    afterEach(() => TestBed.inject(SessionService).clear());

    it.each([true, false])('a falha não diz nada nem age (saiu da tela: %s)', (left) => {
      const { answer, error } = send();
      change();
      if (left) visit.leave();
      answer.error(failed(409, 'Alterado por outra pessoa.'));
      expect(notifications.error).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    });

    it('o sucesso não age na tela', () => {
      const { answer, next } = send();
      change();
      answer.next('salvo');
      expect(next).not.toHaveBeenCalled();
    });

    it('ninguém mais avisa a falha por ela', () => {
      const claim = vi.spyOn(TestBed.inject(ApiErrorService), 'claim');
      const { answer } = send();
      change();
      const err = failed(400);
      answer.error(err);
      expect(claim).toHaveBeenCalledWith(err);
    });
  });

  it('watch: diz se a pessoa saiu depois do pedido', () => {
    const before = writes.watch();
    expect(before.left()).toBe(false);
    visit.leave();
    expect(before.left()).toBe(true);
    expect(writes.watch().left()).toBe(false);
  });

  it('failure: o motivo do servidor, ou a frase da tela quando ele não diz', () => {
    expect(writes.failure(failed(409, 'Já existe.'), WORDS)).toBe('Já existe.');
    expect(writes.failure(failed(500), WORDS)).toContain('pode ter sido salvo');
    expect(writes.failure(failed(500), WORDS)).not.toContain(WORDS.refused);
  });
});

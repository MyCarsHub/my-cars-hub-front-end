import { Component, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import type { AdminChargeActionResult, AdminRetryableCharge } from '../../../types/admin-charges.types';
import { AdminChargesService } from './admin-charges.service';
import { ChargeRetryBatchSheet, stateForError, stateForResult } from './charge-retry-batch-sheet';

function charge(i: number): AdminRetryableCharge {
  return {
    chargeId: `ch-${i}`,
    companyName: `Empresa ${i}`,
    driverName: null,
    kind: 'RENTAL_PERIOD',
    amountCents: 75000,
    dueDate: `2026-12-0${i}`,
  };
}

function result(outcome: string, hint: string | null = null, adoptedExisting?: boolean): AdminChargeActionResult {
  return { chargeId: 'x', action: 'RETRY', outcome, status: null, done: outcome === 'RETRIED', hint, adoptedExisting };
}

const GENERATED = result('RETRIED', null, false);
const ADOPTED = result('RETRIED', null, true);
const slow = (code: string, status: number) =>
  new HttpErrorResponse({ status, error: { code, message: 'O Asaas não respondeu.' } });

@Component({
  imports: [ChargeRetryBatchSheet],
  template: `<app-charge-retry-batch-sheet [charges]="charges()" (finished)="finished = finished + 1" (closed)="closed = closed + 1" />`,
})
class Host {
  readonly charges = signal<AdminRetryableCharge[]>([charge(1), charge(2), charge(3)]);
  finished = 0;
  closed = 0;
}

describe('ChargeRetryBatchSheet (tentar de novo em lote)', () => {
  let calls: { id: string; body: unknown; reply: Subject<AdminChargeActionResult> }[];

  beforeEach(() => {
    calls = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        ApiErrorService,
        {
          provide: AdminChargesService,
          useValue: {
            retryInBatch: vi.fn((id: string, body: unknown) => {
              const reply = new Subject<AdminChargeActionResult>();
              calls.push({ id, body, reply });
              return reply.asObservable();
            }),
          },
        },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const chips = () => Array.from(el.querySelectorAll('[data-testid="batch-chip"]')).map((c) => c.textContent?.trim());
    const answer = (i: number, value: AdminChargeActionResult | HttpErrorResponse) => {
      if (value instanceof HttpErrorResponse) calls[i].reply.error(value);
      else {
        calls[i].reply.next(value);
        calls[i].reply.complete();
      }
      fixture.detectChanges();
    };
    return { fixture, el, chips, answer, host: fixture.componentInstance };
  }

  it('roda UMA de cada vez, com o motivo de falha de emissão, e mostra o resultado só no chip', () => {
    const { el, chips, answer, host } = render();

    expect(calls.map((c) => c.id)).toEqual(['ch-1']);
    expect(calls[0].body).toEqual({ reason: 'GATEWAY_FAILURE', note: null });
    expect(chips()).toEqual(['Tentando agora', 'Na fila', 'Na fila']);
    expect(el.textContent).toContain('Tentando de novo: 1 de 3');

    answer(0, GENERATED);
    expect(calls.map((c) => c.id)).toEqual(['ch-1', 'ch-2']);
    expect(chips()).toEqual(['Gerada', 'Tentando agora', 'Na fila']);

    answer(1, ADOPTED);
    answer(2, slow('ASAAS_UNAVAILABLE', 400));
    expect(chips()).toEqual(['Gerada', 'Já existia no Asaas', 'Asaas lento, tente depois']);
    expect(el.querySelector('[data-testid="batch-summary"]')?.textContent).toContain(
      '1 gerada · 1 já existia no Asaas · 1 para tentar depois',
    );
    expect(el.textContent).toContain('Terminou: 3 de 3');
    expect(host.finished).toBe(1);
    expect(el.querySelector('[data-testid="batch-close"]')).not.toBeNull();
  });

  it('"Parar depois da atual" deixa a atual terminar e não começa a próxima', () => {
    const { el, chips, answer, fixture, host } = render();

    (el.querySelector('[data-testid="batch-stop"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((el.querySelector('[data-testid="batch-stop"]') as HTMLButtonElement).disabled).toBe(true);

    answer(0, GENERATED);
    expect(calls).toHaveLength(1);
    expect(chips()).toEqual(['Gerada', 'Não tentada', 'Não tentada']);
    expect(el.textContent).toContain('Parou: 1 de 3');
    expect(host.finished).toBe(1);
  });

  it('erro que não é lentidão mostra a mensagem do servidor no chip e segue para a próxima', () => {
    const { chips, answer } = render();
    answer(
      0,
      new HttpErrorResponse({
        status: 409,
        error: { code: 'CHARGE_OVERDUE', message: 'Cobrança vencida não é reemitida.' },
      }),
    );
    expect(chips()[0]).toBe('Cobrança vencida não é reemitida.');
    expect(calls).toHaveLength(2);
  });

  it('classifica desfechos e erros', () => {
    expect(stateForResult(GENERATED).state).toBe('reissued');
    expect(stateForResult(ADOPTED).state).toBe('synced');
    expect(stateForResult(result('RETRIED')).state).toBe('reissued');
    // O servidor manda hint = null no RETRY: o chip é o texto em português, nunca o código cru.
    const pt: Record<string, string> = {
      ALREADY_PAID: 'Já estava paga',
      ALREADY_REFUNDED: 'Já estava estornada',
      SKIPPED: 'Não precisou',
    };
    for (const [outcome, text] of Object.entries(pt)) {
      expect(stateForResult(result(outcome))).toEqual({ state: 'info', message: text });
    }
    expect(stateForResult(result('SOMETHING_NEW'))).toEqual({ state: 'info', message: 'Nada foi gerado' });
    expect(stateForError(slow('ASAAS_UNAVAILABLE', 400)).state).toBe('slow');
    expect(stateForError(slow('RETRY_IN_FLIGHT', 409)).state).toBe('slow');
    expect(stateForError(new HttpErrorResponse({ status: 500 }))).toEqual({
      state: 'message',
      message: 'Não foi possível tentar de novo.',
    });
  });

  it('sucesso sem gerar (hint nulo, como o servidor manda) fica num chip neutro em português', () => {
    const { el, answer } = render();
    answer(0, result('ALREADY_PAID'));
    answer(1, result('SKIPPED'));
    const rows = Array.from(el.querySelectorAll('[data-testid="batch-row"]')) as HTMLElement[];
    expect(rows[0].dataset['state']).toBe('info');
    expect(rows[0].textContent).toContain('Já estava paga');
    expect(rows[1].textContent).toContain('Não precisou');
    expect(el.textContent).not.toContain('ALREADY_PAID');
    expect(el.textContent).not.toContain('SKIPPED');
    expect(el.querySelector('[data-testid="batch-summary"]')?.textContent).toContain('2 sem gerar');
  });
});

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { OwnerReimbursementsService } from '../../services/owner-reimbursements.service';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { Reimbursement } from '../../types/owner-period.types';
import { amountField, pickDay } from './payout-sheets.testing';
import {
  EditableReimbursement,
  ReimbursementSheet,
  ReimbursementVehicleOption,
} from './reimbursement-sheet';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const SAVED: Reimbursement = {
  id: 'rb1',
  vehicleId: 'v1',
  rentalId: null,
  driverId: null,
  kind: 'TOLL',
  occurredAt: '2026-12-09T14:32:00',
  description: 'Pedágio · Itapevi',
  plaza: 'Itapevi',
  provider: null,
  amountCents: 1240,
  hasAttachment: false,
  createdDate: null,
  settled: false,
};

@Component({
  imports: [ReimbursementSheet],
  template: `<app-reimbursement-sheet [vehicles]="vehicles()" [reimbursement]="item()" (saved)="saved.push($event)" />`,
})
class Host {
  readonly vehicles = signal<ReimbursementVehicleOption[]>([
    { id: 'v1', label: 'TEC0C06 · Onix' },
    { id: 'v2', label: 'RTA4E12 · HB20' },
  ]);
  readonly item = signal<EditableReimbursement | null>(null);
  readonly saved: Reimbursement[] = [];
}

describe.each([false, true])('ReimbursementSheet (visual novo: %s)', (next) => {
  let svc: Record<'create' | 'update' | 'attach', ReturnType<typeof vi.fn>>;

  function setup(item: EditableReimbursement | null = null) {
    TestBed.resetTestingModule();
    svc = {
      create: vi.fn().mockReturnValue(of(SAVED)),
      update: vi.fn().mockReturnValue(of(SAVED)),
      attach: vi.fn().mockReturnValue(of(SAVED)),
    };
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [ApiErrorService, ...(next ? [provideUiNextOn()] : []), { provide: OwnerReimbursementsService, useValue: svc }],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.item.set(item);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance };
  }
  const q = <T extends Element>(sel: string) => document.querySelector(sel) as T;
  const type = (sel: string, value: string) => {
    const input = q<HTMLInputElement | HTMLSelectElement>(sel);
    input.value = value;
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input'));
  };
  const amount = (value: string) => {
    const input = amountField(next, '[data-rb-amount]');
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const kind = (label: string) =>
    Array.from(document.querySelectorAll<HTMLElement>('app-reimbursement-sheet [role="radio"]')).find(
      (el) => text(el) === label,
    )!;
  /** O campo está marcado como errado e a mensagem está ligada a ele. */
  const fault = (field: Element) => {
    expect(field.getAttribute('aria-invalid')).toBe('true');
    return text(document.getElementById(field.getAttribute('aria-describedby') ?? ''));
  };
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('sem carro e sem valor: mostra os erros e não chama o back', () => {
    const { fixture } = setup();
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(svc.create).not.toHaveBeenCalled();
    expect(fault(amountField(next, '[data-rb-amount]'))).toBe('Informe o valor.');
    const car = q('[data-rb-vehicle]');
    expect(car.getAttribute('aria-invalid')).toBe('true');
    expect(next ? fault(car) : text(car.parentElement)).toContain('Escolha o carro.');
  });

  it('data no futuro é recusada', () => {
    const { fixture } = setup();
    type('[data-rb-vehicle]', 'v1');
    amount('12,40');
    // O calendário do visual novo nem deixa escolher; o campo de hoje aceita e a folha recusa.
    expect(pickDay(next, '2026-12-20', () => fixture.detectChanges(), '[data-rb-date]')).toBe(!next);
    if (next) return;
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(svc.create).not.toHaveBeenCalled();
    expect(text(q('[data-rb-error="date"]'))).toBe('A data não pode ser no futuro.');
  });

  it('preenchido: cria com o payload do back', () => {
    const { fixture, host } = setup();
    type('[data-rb-vehicle]', 'v2');
    kind('Combustível').click();
    pickDay(next, '2026-12-09', () => fixture.detectChanges(), '[data-rb-date]');
    type('[data-rb-time]', '14:32');
    amount('180,5');
    type('[data-rb-plaza]', 'Posto Ipiranga');
    fixture.detectChanges();
    expect(kind('Combustível').getAttribute('aria-checked')).toBe('true');
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(svc.create).toHaveBeenCalledWith({
      vehicleId: 'v2',
      kind: 'FUEL',
      occurredAt: '2026-12-09T14:32:00',
      description: 'Combustível · Posto Ipiranga',
      plaza: 'Posto Ipiranga',
      provider: null,
      amountCents: 18050,
    });
    expect(svc.attach).not.toHaveBeenCalled();
    expect(host.saved).toEqual([SAVED]);
  });

  it('edição: preenche, esconde a troca de carro e salva com PUT', () => {
    const { fixture } = setup({ ...SAVED });
    expect(q('[data-rb-vehicle]')).toBeNull();
    expect(amountField(next, '[data-rb-amount]').value).toBe('12,40');
    expect(q<HTMLInputElement>('[data-rb-time]').value).toBe('14:32');
    amount('15,00');
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(svc.update).toHaveBeenCalledWith('rb1', expect.objectContaining({ vehicleId: 'v1', amountCents: 1500 }));
    expect(svc.create).not.toHaveBeenCalled();
  });

  it('hora que não existe: o erro fica ligado ao campo e nada é enviado', () => {
    const { fixture } = setup({ ...SAVED, occurredAt: '2026-12-09T99:99:00' });
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(svc.update).not.toHaveBeenCalled();
    const time = q('[data-rb-time]');
    expect(time.getAttribute('aria-invalid')).toBe('true');
    expect(next ? fault(time) : text(time.parentElement)).toContain('Hora inválida.');
  });

  it('dois toques seguidos gravam uma vez só', () => {
    const { fixture, host } = setup({ ...SAVED });
    const reply = new Subject<Reimbursement>();
    svc.update.mockReturnValue(reply);
    const button = q<HTMLButtonElement>('[data-rb-save]');
    button.click();
    fixture.detectChanges();
    button.click();
    q<HTMLFormElement>('#reimbursement-form').dispatchEvent(new Event('submit', { cancelable: true }));
    reply.next(SAVED);
    expect(svc.update).toHaveBeenCalledTimes(1);
    expect(host.saved).toEqual([SAVED]);
  });

  it('período repassado: a recusa do back aparece no formulário', () => {
    const { fixture } = setup({ ...SAVED });
    svc.update.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'Esse período já foi repassado ao proprietário e não pode mais mudar.' },
          }),
      ),
    );
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(text(document.querySelector('app-reimbursement-sheet app-alert-banner'))).toContain(
      'já foi repassado',
    );
  });
});

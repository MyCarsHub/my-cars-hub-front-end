import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { OwnerReimbursementsService } from '../../services/owner-reimbursements.service';
import { Reimbursement } from '../../types/owner-period.types';
import {
  EditableReimbursement,
  ReimbursementSheet,
  ReimbursementVehicleOption,
} from './reimbursement-sheet';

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

describe('ReimbursementSheet', () => {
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
      providers: [ApiErrorService, { provide: OwnerReimbursementsService, useValue: svc }],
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
    expect(text(q('[data-rb-error="amount"]'))).toBe('Informe o valor.');
    expect(text(q('#rb-vehicle')?.parentElement ?? null)).toContain('Escolha o carro.');
  });

  it('data no futuro é recusada', () => {
    const { fixture } = setup();
    type('[data-rb-vehicle]', 'v1');
    type('[data-rb-amount]', '12,40');
    type('[data-rb-date]', '2026-12-20');
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(svc.create).not.toHaveBeenCalled();
    expect(text(q('[data-rb-error="date"]'))).toBe('A data não pode ser no futuro.');
  });

  it('preenchido: cria com o payload do back', () => {
    const { fixture, host } = setup();
    type('[data-rb-vehicle]', 'v2');
    q<HTMLButtonElement>('[data-rb-kind="FUEL"]').click();
    type('[data-rb-date]', '2026-12-09');
    type('[data-rb-time]', '14:32');
    type('[data-rb-amount]', '180,5');
    type('[data-rb-plaza]', 'Posto Ipiranga');
    fixture.detectChanges();
    expect(q('[data-rb-kind="FUEL"]').getAttribute('aria-checked')).toBe('true');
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
    expect(q<HTMLInputElement>('[data-rb-amount]').value).toBe('12,40');
    expect(q<HTMLInputElement>('[data-rb-time]').value).toBe('14:32');
    type('[data-rb-amount]', '15,00');
    q<HTMLButtonElement>('[data-rb-save]').click();
    fixture.detectChanges();
    expect(svc.update).toHaveBeenCalledWith('rb1', expect.objectContaining({ vehicleId: 'v1', amountCents: 1500 }));
    expect(svc.create).not.toHaveBeenCalled();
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

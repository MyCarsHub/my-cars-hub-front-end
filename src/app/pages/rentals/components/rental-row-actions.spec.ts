import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DriverService } from '../../../services/driver.service';
import { FeatureFlagsService } from '../../../services/feature-flags.service';
import type { RentalListItemDto } from '../../../types/rental.types';
import { RentalRowActions } from './rental-row-actions';

const RENTAL: RentalListItemDto = {
  id: 'r-1',
  vehicleId: 'v-1',
  driverId: 'd-1',
  startDate: '2026-01-01',
  endDate: '2026-01-10',
  totalAmount: 1000,
  caucaoAmount: 0,
  status: 'ACTIVE',
  billingFrequency: 'DAILY',
  automaticCharge: false,
};

describe('RentalRowActions', () => {
  let fixture: ComponentFixture<RentalRowActions>;
  let answer: Subject<unknown>;
  let getOne: ReturnType<typeof vi.fn>;
  const chargesFlex = signal(true);

  const items = (): HTMLElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="menuitem"]'));
  const labels = (): string[] => items().map((el) => el.textContent!.trim());
  const item = (label: string): HTMLElement => items()[labels().indexOf(label)];
  const show = (rental: Partial<RentalListItemDto> = {}, opened = true): void => {
    fixture = TestBed.createComponent(RentalRowActions);
    fixture.componentRef.setInput('rental', { ...RENTAL, ...rental });
    fixture.componentRef.setInput('opened', opened);
    fixture.detectChanges();
  };

  beforeEach(() => {
    chargesFlex.set(true);
    answer = new Subject();
    getOne = vi.fn(() => answer);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DriverService, useValue: { getOne } },
        { provide: FeatureFlagsService, useValue: { chargesFlex } },
      ],
    });
  });

  it.each([
    ['RESERVED', false, ['Editar', 'Iniciar aluguel', 'Nova anotação', 'Cancelar', 'Excluir']],
    ['RESERVED', true, ['Editar', 'Nova anotação', 'Cancelar', 'Excluir']],
    [
      'ACTIVE',
      false,
      ['Editar', 'Renovar aluguel', 'Concluir aluguel', 'Nova anotação', 'Excluir'],
    ],
    ['COMPLETED', false, ['Nova anotação', 'Excluir']],
    ['CANCELLED', false, ['Nova anotação', 'Excluir']],
  ] as const)(
    '%s, automatic charge %s: what the rental allows',
    (status, automaticCharge, list) => {
      show({ status: status as RentalListItemDto['status'], automaticCharge });
      expect(labels()).toEqual(['Cobranças', 'Contrato', 'Vistoria', ...list]);
    },
  );

  it('Renovar follows the same key as the rental page', () => {
    chargesFlex.set(false);
    show();
    expect(labels()).not.toContain('Renovar aluguel');
    expect(labels()).toContain('Concluir aluguel');
  });

  it('the phone is asked once, only when the menu opens', () => {
    show({}, false);
    expect(getOne).not.toHaveBeenCalled();
    fixture.componentRef.setInput('opened', true);
    fixture.detectChanges();
    expect(getOne).toHaveBeenCalledTimes(1);
    expect(getOne.mock.calls[0][0]).toBe('d-1');
    answer.next({ contact: { phone: '+55 (11) 98888-7777' } });
    fixture.detectChanges();
    expect(item('WhatsApp').getAttribute('href')).toBe('https://wa.me/5511988887777');
    expect(item('WhatsApp').getAttribute('rel')).toContain('noopener');
    fixture.componentRef.setInput('opened', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('opened', true);
    fixture.detectChanges();
    expect(getOne).toHaveBeenCalledTimes(1);
  });

  it('while the phone is being read the place is kept, out of reach of the keyboard', () => {
    show();
    const waiting = (fixture.nativeElement as HTMLElement).querySelectorAll('[data-round]')[1];
    expect(waiting.getAttribute('role')).toBe('none');
    expect(waiting.getAttribute('aria-hidden')).toBe('true');
    expect(waiting.hasAttribute('href')).toBe(false);
    expect(labels()).not.toContain('WhatsApp');
    answer.next({ contact: { phone: '11988887777' } });
    fixture.detectChanges();
    expect(waiting.getAttribute('role')).toBe('menuitem');
    expect(waiting.hasAttribute('aria-hidden')).toBe(false);
  });

  it.each([null, '', '123'])('no usable phone (%s): no button', (phone) => {
    show();
    answer.next({ contact: { phone } });
    fixture.detectChanges();
    expect(labels()).not.toContain('WhatsApp');
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-round]')).toHaveLength(3);
  });

  it('the read failed: no button and no error on the screen', () => {
    getOne.mockReturnValue(throwError(() => new Error('403')));
    show();
    expect(labels()).not.toContain('WhatsApp');
  });

  it('Contrato and Vistoria open the step of the rental page', () => {
    show();
    expect(item('Contrato').getAttribute('href')).toBe('/alugueis/r-1?step=contract');
    expect(item('Vistoria').getAttribute('href')).toBe('/alugueis/r-1?step=checkout');
    show({ status: 'RESERVED' });
    expect(item('Vistoria').getAttribute('href')).toBe('/alugueis/r-1?step=checkin');
  });

  it.each([
    ['Cobranças', 'charges'],
    ['Renovar aluguel', 'renew'],
    ['Concluir aluguel', 'complete'],
    ['Nova anotação', 'note'],
  ])('%s asks the rental page, outside the address', (label, asked) => {
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    show();
    item(label).click();
    expect(String(go.mock.calls[0][0])).toBe('/alugueis/r-1');
    expect(go.mock.calls[0][1]?.state).toEqual({ rentalAsked: asked });
  });

  it('Iniciar, Cancelar and Excluir are asked to the list', () => {
    show({ status: 'RESERVED' });
    const asked: string[] = [];
    fixture.componentInstance.act.subscribe((action) => asked.push(action));
    for (const label of ['Iniciar aluguel', 'Cancelar', 'Excluir']) item(label).click();
    expect(asked).toEqual(['activate', 'cancel', 'delete']);
  });
});

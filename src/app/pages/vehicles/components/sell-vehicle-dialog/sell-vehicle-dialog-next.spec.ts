import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture } from '@angular/core/testing';

import { stubMedia } from '../../../../components/core/bottom-sheet/sheet.testing';
import { renderNext } from '../../../../services/ui-next.testing';
import { SellVehicleDialog } from './sell-vehicle-dialog';

describe('SellVehicleDialog no visual novo', () => {
  let fixture: ComponentFixture<SellVehicleDialog>;
  const root = (): HTMLElement => fixture.nativeElement;
  const cancelled = vi.fn();
  const confirmed = vi.fn();
  const type = (selector: string, value: string): void => {
    const field = root().querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const click = (label: string): void => {
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!.click();
    fixture.detectChanges();
  };
  const escape = (): boolean =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));

  beforeEach(() => {
    // Computador: a data é digitada. No celular o mesmo campo abre o calendário na folha.
    stubMedia('reduce', '64rem');
    cancelled.mockReset();
    confirmed.mockReset();
    fixture = renderNext(SellVehicleDialog, { open: true, maxSaleDate: '2026-08-20' });
    fixture.componentInstance.cancelled.subscribe(cancelled);
    fixture.componentInstance.confirmed.subscribe(confirmed);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('abre no motor da folha com o foco no comprador e registra a venda em centavos', () => {
    expect(root().querySelector('app-bottom-sheet h2')!.textContent).toBe('Vender veículo');
    expect(document.activeElement?.id).toBe('sell-vehicle-buyer');

    click('Registrar venda');
    expect(root().querySelector('#sell-vehicle-buyer-error')).not.toBeNull();
    type('#sell-vehicle-buyer', 'Maria');
    type('#sell-vehicle-date', '2026-08-20');
    type('#sell-vehicle-amount', '45.000,00');
    click('Registrar venda');
    expect(confirmed).toHaveBeenCalledWith({
      buyerName: 'Maria',
      saleDate: '2026-08-20',
      saleValueCents: 4_500_000,
    });
  });

  it('a data é a do sistema: vazia mostra dd/mm/aaaa, e o erro só aparece ao registrar', () => {
    const date = (): HTMLElement => root().querySelector<HTMLElement>('app-date-field')!;
    expect(date().textContent).toContain('Data da venda');
    expect(date().querySelector('[data-date-blank]')?.textContent).toBe('dd/mm/aaaa');
    expect(date().textContent).not.toContain('Informe a data');

    click('Registrar venda');
    expect(date().querySelector('[role="alert"]')?.textContent).toBe('Informe a data da venda.');
    type('#sell-vehicle-date', '2026-08-21');
    expect(date().querySelector('[role="alert"]')?.textContent).toBe(
      'A venda não pode ser no futuro.',
    );
    expect(confirmed).not.toHaveBeenCalled();
  });

  it('vazia, o Esc fecha uma vez', () => {
    escape();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it('preenchida, nem o Esc nem o fundo descartam; o Voltar sai', () => {
    type('#sell-vehicle-buyer', 'Maria');
    escape();
    root().querySelector<HTMLElement>('[aria-hidden="true"]')!.click();
    expect(cancelled).not.toHaveBeenCalled();
    click('Voltar');
    expect(cancelled).toHaveBeenCalledTimes(1);
  });
});

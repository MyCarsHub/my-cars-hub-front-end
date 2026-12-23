import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../../components/core/dock/dock.store';
import { renderNext } from '../../../services/ui-next.testing';
import type { Fine } from '../../../types/fine.types';
import { FineDeleteSheet } from './fine-delete-sheet';
import { FinePaySheet } from './fine-pay-sheet';
import { FineSubject } from './fine-subject';

const FINE = { id: 'a', description: 'Avançar o sinal', amountCents: 13016 } as Fine;
const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ');

describe('Os popups da multa no visual novo', () => {
  it('marcar como paga: valor, infração, carro e motorista, e a data de hoje', () => {
    const f = renderNext(FinePaySheet, { fine: FINE, plate: 'ABC1D23', driverName: 'ANDERSON EXEMPLO' }, [provideNoopAnimations(), DockStore]);
    const el = f.nativeElement as HTMLElement;
    expect(text(el)).toMatch(/130.*Avançar o sinal.*ABC-1D23.*Anderson Exemplo.*Data do pagamento/);
    expect(el.querySelector('[data-action="cancel-pay"]')?.textContent).toContain('Voltar');
    const confirmed = vi.fn();
    f.componentInstance.confirmed.subscribe(confirmed);
    el.querySelector<HTMLElement>('[data-action="confirm-pay"]')?.click();
    expect(confirmed).toHaveBeenCalledTimes(1);
  });

  it('excluir: o selo, a pergunta e a ação', () => {
    const f = renderNext(FineDeleteSheet, { hasDriver: true }, [provideNoopAnimations(), DockStore]);
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alertdialog"] [data-delete-seal]')).not.toBeNull();
    expect(text(el)).toContain('Ela sai da lista e do extrato do motorista.');
    const confirmed = vi.fn();
    f.componentInstance.confirmed.subscribe(confirmed);
    el.querySelector<HTMLElement>('[data-action="confirm-delete"]')?.click();
    expect(confirmed).toHaveBeenCalledTimes(1);
  });

  it('nome comprido: cortado em 2 linhas, com o valor sempre à vista fora dele', () => {
    const el = renderNext(FineSubject, {
      plate: 'ABC1D23', description: 'x'.repeat(200), amountCents: 13016, infractionDate: '2026-11-11T14:30:00', driverName: null, hadCar: false,
    }).nativeElement as HTMLElement;
    expect(el.querySelector('.line-clamp-2')?.textContent).not.toMatch(/130,16/);
    expect(text(el)).toMatch(/130,16/);
  });
});

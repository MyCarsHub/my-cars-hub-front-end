import { Injector, type Signal, afterNextRender, effect, inject } from '@angular/core';
import { Router } from '@angular/router';

import type { RentalChargeSyncDto } from '../../types/rental.types';

/** O que o menu da lista pede para a página do aluguel abrir: os fluxos moram nela, não na lista. */
export type RentalAsked = 'charges' | 'renew' | 'complete' | 'note';

const STATE_KEY = 'rentalAsked';
const KNOWN: readonly RentalAsked[] = ['charges', 'renew', 'complete', 'note'];

export const askedState = (asked: RentalAsked): Record<string, unknown> => ({ [STATE_KEY]: asked });

/**
 * Na página do aluguel: abre, uma vez, o que foi pedido na lista. Só na entrada por clique: numa
 * volta do navegador ou numa recarga o mesmo pedido abriria de novo sozinho. Quem decide se pode é a
 * própria página, em cada fluxo.
 */
export function openAsked(ready: Signal<unknown>, open: Record<RentalAsked, () => void>): void {
  const navigation = inject(Router).currentNavigation();
  const state: unknown = navigation?.extras.state?.[STATE_KEY];
  const asked = KNOWN.find((known) => known === state);
  if (!asked || navigation?.trigger !== 'imperative') return;
  const injector = inject(Injector);
  const watch = effect(() => {
    if (!ready()) return;
    watch.destroy();
    afterNextRender(() => open[asked](), { injector });
  });
}

export function revealCharges(document: Document): void {
  const card = document.querySelector<HTMLElement>('app-rental-charges-card');
  if (!card) return;
  card.tabIndex = -1;
  card.style.outline = 'none';
  card.style.scrollMarginTop = '6rem';
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'start' });
}

/** O que veio no `state` da navegação é `unknown`: só entra se tiver a forma certa. */
export function isChargeSync(value: unknown): value is RentalChargeSyncDto {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v['failed'] === 'number' && Number.isFinite(v['failed']);
}

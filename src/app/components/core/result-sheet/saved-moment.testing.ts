import { TestBed } from '@angular/core/testing';

/** A cena "deu certo" que está na tela (fica no fim do `body`, fora da página). */
export const savedMoment = (): HTMLElement | null => document.querySelector<HTMLElement>('app-saved-moment');

/**
 * Visual novo: o cadastro termina na cena, e o registro só abre no toque da ação dela. No visual de
 * hoje não faz nada: a página abre sozinha.
 */
export function openSaved(next: boolean): void {
  if (!next) return;
  TestBed.tick();
  const action = savedMoment()?.querySelector<HTMLButtonElement>('button[appButton]');
  if (!action) throw new Error('A cena "deu certo" não abriu.');
  action.click();
}

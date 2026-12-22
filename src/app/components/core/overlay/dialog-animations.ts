import { animate, style, transition, trigger } from '@angular/animations';

/**
 * Entrada e saída dos diálogos do visual de hoje (`@backdrop` e `@dialog`). No visual novo quem
 * move é a mola da folha; isto sai junto com ele.
 */
export const DIALOG_ANIMATIONS = [
  trigger('backdrop', [
    transition(':enter', [style({ opacity: 0 }), animate('150ms ease-out', style({ opacity: 1 }))]),
    transition(':leave', [animate('150ms ease-in', style({ opacity: 0 }))]),
  ]),
  trigger('dialog', [
    transition(':enter', [
      style({ opacity: 0, transform: 'scale(0.95) translateY(-8px)' }),
      animate(
        '200ms cubic-bezier(0.4, 0, 0.2, 1)',
        style({ opacity: 1, transform: 'scale(1) translateY(0)' }),
      ),
    ]),
    transition(':leave', [
      animate(
        '150ms cubic-bezier(0.4, 0, 0.2, 1)',
        style({ opacity: 0, transform: 'scale(0.95) translateY(-8px)' }),
      ),
    ]),
  ]),
];

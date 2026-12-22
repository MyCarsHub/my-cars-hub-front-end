import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';

import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icon-set';
import { CountdownRing } from './countdown';
import { PixPayment } from './pix-payment';

/** `success` = deu certo · `pix` = falta pagar · `error` = não deu, e o que fazer agora. */
export type ResultKind = 'success' | 'pix' | 'error';

/** Uma linha de "o que acontece agora". */
export interface ResultStep {
  readonly icon: IconName;
  readonly title: string;
  readonly detail?: string;
}

/** A cor fica só na faixa de cima, nunca no popup inteiro (o dono recusou o popup todo verde). */
const TONE = {
  blue: { band: 'bg-brand-blue text-on-brand-blue', cut: 'border-brand-blue' },
  green: { band: 'bg-emerald-700 text-white', cut: 'border-emerald-700' },
} as const;

let nextId = 0;

/**
 * O fim de uma ação, no motor dos popups: o que aconteceu, o que vem agora e UMA ação laranja.
 *
 * Existe enquanto o `@if` de quem usa o mantiver; `closed` chega depois que ele saiu da tela. Todo
 * texto do acontecimento vem de fora. Os do Pix são os que o app já usa.
 *
 * ```html
 * <app-result-sheet kind="success" lead="Multa paga" title="com desconto" [steps]="steps"
 *   actionLabel="Ver a multa" (action)="open()" secondaryLabel="Voltar" (secondary)="close()"
 *   (closed)="close()" />
 * ```
 */
@Component({
  selector: 'app-result-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, CountdownRing, Icon, PixPayment],
  templateUrl: './result-sheet.html',
})
export class ResultSheet {
  readonly kind = input.required<ResultKind>();
  /** A linha leve em cima do título. */
  readonly lead = input('');
  readonly title = input.required<string>();
  readonly message = input('');

  /** Só `success`. Verde é dinheiro que entrou ou saiu; o resto é azul. */
  readonly tone = input<keyof typeof TONE>('blue');
  readonly photo = input<string | null>(null);
  readonly photoAlt = input('');
  readonly stepsTitle = input('');
  readonly steps = input<readonly ResultStep[]>([]);

  /** Só `pix`. */
  readonly amountCents = input(0);
  readonly pixCode = input('');
  readonly qrSrc = input('');

  /** `pix`: até expirar. `error`: até tentar de novo. Quem conta é quem usa. */
  readonly secondsLeft = input<number | null>(null);
  readonly secondsTotal = input(0);

  /** A ação laranja. No `pix`, só depois de expirar: antes dela é "Copiar código Pix". */
  readonly actionLabel = input('');
  readonly secondaryLabel = input('');
  /** A ação está em voo: o anel gira nela e o popup não fecha. */
  readonly busy = input(false, { transform: booleanAttribute });

  readonly action = output<void>();
  readonly secondary = output<void>();
  readonly closed = output<void>();
  /** O código do Pix foi copiado de verdade. */
  readonly copied = output<void>();

  protected readonly titleId = `result-sheet-title-${++nextId}`;
  protected readonly band = computed(() => (this.kind() === 'success' ? TONE[this.tone()].band : ''));
  /** O selo recorta a foto com a cor da faixa. */
  protected readonly cut = computed(() => TONE[this.tone()].cut);
  /** Vale para o código que está na tela: outro Pix volta a pedir a cópia. */
  protected readonly wasCopied = linkedSignal({
    source: () => this.pixCode(),
    computation: () => false,
  });
  protected readonly copies = computed(
    () => this.kind() === 'pix' && (this.secondsLeft() ?? 1) > 0,
  );
  private readonly pix = viewChild(PixPayment);

  protected async copy(): Promise<void> {
    const code = this.pixCode();
    if (!(await this.pix()?.copy()) || code !== this.pixCode()) return;
    this.wasCopied.set(true);
    this.copied.emit();
  }
}

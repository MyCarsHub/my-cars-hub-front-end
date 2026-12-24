import { NgTemplateOutlet } from '@angular/common';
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

import type { VehicleThumbSource } from '../../vehicles/vehicle-thumb/vehicle-thumb';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';
import { CountdownRing } from './countdown';
import { PixPayment } from './pix-payment';
import { playsOnce } from './plays-once';
import { ResultStep, ResultSuccess, ResultTone } from './result-success';

export type { ResultStep, ResultTone };

/** `success` = deu certo · `pix` = falta pagar · `error` = não deu, e o que fazer agora. */
export type ResultKind = 'success' | 'pix' | 'error';

/** No celular as ações ficam no fundo da tela; na janela, à direita, sobre o branco dos dois temas. */
const FOOTER_PAGE =
  'sticky bottom-0 z-10 mt-auto flex flex-col gap-1 bg-canvas px-4 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] ' +
  'md:flex-row-reverse md:items-center md:gap-2 md:bg-white md:px-9 md:pt-8 md:pb-7.5 ' +
  'md:[--color-fg-muted:var(--color-neutral-600)] md:[--color-fg:var(--color-neutral-900)]';
const FOOTER_SHEET =
  'sticky bottom-0 flex flex-col gap-1 bg-surface px-5 pt-6 pb-5 md:px-6 md:pb-6';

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
  imports: [BottomSheet, Button, CountdownRing, Icon, NgTemplateOutlet, PixPayment, ResultSuccess],
  templateUrl: './result-sheet.html',
})
export class ResultSheet {
  readonly kind = input.required<ResultKind>();
  /** A linha leve em cima do título. */
  readonly lead = input('');
  readonly title = input.required<string>();
  readonly message = input('');

  /** Só `success`. Verde é dinheiro que entrou ou saiu; o resto é azul. */
  readonly tone = input<ResultTone>('blue');
  readonly photo = input<string | null>(null);
  readonly photoAlt = input('');
  /** O retrato: o carro do registro, ou as iniciais de quem é o acontecimento. */
  readonly vehicle = input<VehicleThumbSource | null>(null);
  readonly person = input('');
  /** O carro 3D ao lado do título, do tablet para cima: o acontecimento é de um carro. */
  readonly car = input(false, { transform: booleanAttribute });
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
  /**
   * Só `success`: o servidor ainda não respondeu. A mesma tela mostra apenas o slot `resultPending`,
   * sem ações e sem fechar; quando passa a `false`, o resultado entra no lugar, sem trocar de folha.
   */
  readonly pending = input(false, { transform: booleanAttribute });
  /** O carro 3D já estava na tela, neste lugar: aparece em vez de chegar de fora. */
  readonly carParked = input(false, { transform: booleanAttribute });

  /** A ação está em voo: o anel gira nela e o popup não fecha. */
  readonly busy = input(false, { transform: booleanAttribute });

  /** A página da ação está abrindo: o anel gira nela, e o X e a segunda saída continuam valendo. */
  readonly opening = input(false, { transform: booleanAttribute });

  /** A ação acabou de dar certo e a folha fica: o certo se risca no botão. Quem usa volta a `false`. */
  readonly done = input(false, { transform: booleanAttribute });

  readonly action = output<void>();
  readonly secondary = output<void>();
  readonly closed = output<void>();
  /** O código do Pix foi copiado de verdade. */
  readonly copied = output<void>();

  protected readonly titleId = `result-sheet-title-${++nextId}`;
  protected readonly succeeded = computed(() => this.kind() === 'success');
  private readonly playing = playsOnce(this.kind);
  /** A entrada do erro (prancha `LuxoErro`): o anel fecha e o texto sobe. A do sucesso é da peça dele. */
  protected readonly failing = computed(() => this.kind() === 'error' && this.playing());
  protected readonly footerClass = computed(() => (this.succeeded() ? FOOTER_PAGE : FOOTER_SHEET));
  /** Vale para o código que está na tela: outro Pix volta a pedir a cópia. */
  protected readonly wasCopied = linkedSignal({
    source: () => this.pixCode(),
    computation: () => false,
  });
  protected readonly copies = computed(
    () => this.kind() === 'pix' && (this.secondsLeft() ?? 1) > 0,
  );
  private readonly pix = viewChild(PixPayment);
  private readonly popup = viewChild.required(BottomSheet);

  /** Sai com a animação de fechar; `closed` chega depois. */
  requestClose(): void {
    this.popup().requestClose();
  }

  protected async copy(): Promise<void> {
    const code = this.pixCode();
    if (!(await this.pix()?.copy()) || code !== this.pixCode()) return;
    this.wasCopied.set(true);
    this.copied.emit();
  }
}

import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../../components/core/icon/icon';
import type { IconName } from '../../../../components/core/icon/icon-set';

const ROW =
  'press flex w-full min-h-17 items-center gap-3 rounded-inner border border-edge-field p-2 pr-3 text-left ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 ' +
  'disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Uma linha de "IPVA, seguro e financiamento": o ícone, o nome, o apoio e o que o toque faz. Com
 * `link` é o que já existe e abre a tela dele (contorno cheio, seta). Sem `link` é o que ainda não
 * existe: contorno tracejado e "+" que abre os campos logo abaixo, "−" que desiste. O
 * `app-icon-row` não serve porque ali só a ação da direita é tocável, e aqui a linha toda é o alvo.
 */
@Component({
  selector: 'app-extra-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, NgTemplateOutlet, RouterLink],
  host: { class: 'block' },
  template: `
    <ng-template #face>
      <span
        class="grid h-13 w-11 flex-none place-items-center rounded-xl bg-fg/[0.07] text-fg"
        aria-hidden="true"
      >
        <app-icon [name]="icon()" [size]="20" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-base text-fg">{{ title() }}</span>
        <span class="block text-sm text-pretty text-fg-muted">{{ detail() }}</span>
      </span>
    </ng-template>
    @if (link(); as to) {
      <a [class]="row" [routerLink]="to" [attr.aria-label]="name()">
        <ng-container [ngTemplateOutlet]="face" />
        <app-icon name="chevron-right" [size]="20" class="text-fg-muted" />
      </a>
    } @else {
      <button
        type="button"
        [class]="row"
        [class.border-dashed]="!open()"
        [disabled]="disabled()"
        [attr.aria-label]="name()"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="controls()"
        [attr.title]="reason()"
        (click)="toggled.emit()"
      >
        <ng-container [ngTemplateOutlet]="face" />
        <span
          class="grid size-11 flex-none place-items-center rounded-full bg-black text-white dark:bg-white dark:text-black"
          aria-hidden="true"
        >
          <app-icon [name]="open() ? 'minus' : 'plus'" [size]="20" />
        </span>
      </button>
    }
  `,
})
export class ExtraRow {
  readonly icon = input.required<IconName>();
  readonly title = input.required<string>();
  readonly detail = input.required<string>();
  /** O que o toque faz, por extenso: "Adicionar IPVA", "Ver financiamento". Vai antes do texto. */
  readonly label = input.required<string>();
  readonly link = input<readonly unknown[] | null>(null);
  readonly open = input(false, { transform: booleanAttribute });
  readonly controls = input<string | null>(null);
  readonly disabled = input(false);
  /** Por que está travado (veículo vendido). */
  readonly reason = input<string | null>(null);
  readonly toggled = output<void>();

  protected readonly row = ROW;
  protected readonly name = computed(() => `${this.label()}: ${this.title()}. ${this.detail()}`);
}

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { KvList } from '../../../components/core/kv-list/kv-list';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { formatBrl } from '../../../pipes/brl.pipe';
import type { ExtraChargeAction, ExtraChargeRow } from '../../../types/admin-extra-charges.types';
import {
  ACTION_COPY,
  failureView,
  kindLabel,
  periodLabel,
  quantityLine,
  rowActions,
  statusChip,
  whenAt,
} from './extras-copy';

const BTN =
  'press inline-flex items-center justify-center min-h-12 lg:min-h-11 w-full lg:w-auto px-4 ' +
  'rounded-xl text-[15px] lg:text-sm font-semibold whitespace-nowrap ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
const BTN_TONE: Record<ExtraChargeAction, string> = {
  ADOPT: 'bg-primary-500 hover:bg-primary-600 text-white',
  WITHDRAW: 'bg-surface-sunken hover:bg-surface-strong text-fg',
  CANCEL: 'text-rose-700 dark:text-rose-300 ring-1 ring-inset ring-rose-500/40 hover:bg-rose-500/10',
};

/**
 * Uma linha de Extras de uso. Toque abre os detalhes; as ações ficam no topo da linha aberta
 * (como Editar e Excluir no detalhe), só as que a API permite para ela.
 */
@Component({
  selector: 'app-extra-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KvList, StatusChip],
  host: { class: 'block rounded-xl bg-canvas min-w-0', '[attr.data-row-id]': 'row().id' },
  template: `
    <button
      type="button"
      class="flex w-full flex-col gap-1.5 rounded-xl px-4 py-3.5 text-left
             lg:grid lg:min-h-[60px] lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,.8fr)_minmax(0,.9fr)_minmax(0,1fr)_24px]
             lg:items-center lg:gap-x-4
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      [attr.aria-expanded]="expanded()"
      [attr.aria-controls]="panelId()"
      data-testid="extra-row-toggle"
      (click)="toggle.emit()"
    >
      <span class="flex items-center justify-between gap-3 lg:contents">
        <b class="min-w-0 truncate text-base font-semibold text-fg lg:text-[14.5px]">{{ company() }}</b>
        <span class="text-fg-subtle lg:order-last lg:justify-self-end" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path [attr.d]="expanded() ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
      </span>
      <span class="text-sm text-fg-soft lg:hidden">{{ kind() }} · {{ period() }}</span>
      <span class="hidden truncate text-[14.5px] text-fg-body lg:block">{{ kind() }}</span>
      <span class="hidden text-[14.5px] text-fg-body lg:block">{{ period() }}</span>
      <span class="mt-0.5 flex items-center justify-between gap-3 lg:contents">
        <span class="text-lg font-bold tabular-nums tracking-tight text-fg lg:text-right lg:text-[15px]">{{ amount() }}</span>
        <span class="lg:justify-self-start">
          <app-status-chip [tone]="chip().tone" data-testid="extra-row-chip">{{ chip().label }}</app-status-chip>
        </span>
      </span>
    </button>

    @if (expanded()) {
      <div
        [id]="panelId()"
        class="flex flex-col gap-4 px-4 pb-4 pt-1 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-5 lg:pb-5"
        data-testid="extra-row-panel"
      >
        @if (actions().length > 0) {
          <div class="flex flex-col gap-2 lg:col-span-2 lg:flex-row" data-testid="extra-row-actions">
            @for (action of actions(); track action) {
              <button
                type="button"
                [class]="buttonClass(action)"
                [attr.data-action]="action"
                (click)="act.emit(action)"
              >
                {{ copy[action].button }}
              </button>
            }
          </div>
        }
        <div class="flex min-w-0 flex-col gap-4">
          <div class="flex flex-col gap-1.5">
            <p class="text-xs font-semibold uppercase tracking-wider text-fg-muted">Motivo da falha</p>
            <p class="text-[15px] leading-snug text-fg-strong" data-testid="extra-row-why">{{ failure().sentence }}</p>
            @if (failure().code; as code) {
              <p class="font-mono text-[12.5px] text-fg-soft [overflow-wrap:anywhere]">{{ code }}</p>
            }
          </div>
          @if (actions().length > 0) {
            <ul class="flex flex-col gap-2">
              @for (action of actions(); track action) {
                <li class="text-[13.5px] leading-5 text-fg-soft">
                  <b class="font-semibold text-fg-body">{{ copy[action].button }}</b>: {{ copy[action].explain }}
                </li>
              }
            </ul>
          }
        </div>
        <dl appKvList flush>
          <div><dt>Quantidade</dt><dd>{{ quantity() }}</dd></div>
          <div><dt>Tentativas</dt><dd>{{ row().attempts }}</dd></div>
          <div><dt>Item no Stripe</dt><dd class="font-mono text-[13px] [overflow-wrap:anywhere]">{{ row().stripeInvoiceItemId ?? '—' }}</dd></div>
          <div><dt>Assinatura</dt><dd class="font-mono text-[13px] [overflow-wrap:anywhere]">{{ row().stripeSubscriptionId ?? '—' }}</dd></div>
          <div><dt>Criada</dt><dd>{{ created() }}</dd></div>
          <div><dt>Lançada</dt><dd>{{ posted() }}</dd></div>
        </dl>
      </div>
    }
  `,
})
export class ExtraRow {
  readonly row = input.required<ExtraChargeRow>();
  readonly canOperate = input(false);
  readonly expanded = input(false);
  readonly toggle = output<void>();
  readonly act = output<ExtraChargeAction>();

  protected readonly copy = ACTION_COPY;
  protected readonly panelId = computed(() => `extra-${this.row().id}-panel`);
  protected readonly company = computed(() => this.row().companyName ?? 'Empresa sem nome');
  protected readonly kind = computed(() => kindLabel(this.row().kind));
  protected readonly period = computed(() => periodLabel(this.row().periodMonth));
  protected readonly amount = computed(() => formatBrl(this.row().amountCents));
  protected readonly chip = computed(() => statusChip(this.row().status));
  protected readonly actions = computed(() => rowActions(this.row(), this.canOperate()));
  protected readonly failure = computed(() => failureView(this.row()));
  protected readonly quantity = computed(() => quantityLine(this.row()));
  protected readonly created = computed(() => whenAt(this.row().createdDate));
  protected readonly posted = computed(() => whenAt(this.row().postedAt));

  protected buttonClass(action: ExtraChargeAction): string {
    return `${BTN} ${BTN_TONE[action]}`;
  }
}

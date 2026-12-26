import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { DockActionOffer } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { UnitBlocks } from '../../../components/core/unit-blocks/unit-blocks';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { recordRights } from '../../../services/record-rights';
import type { InsuranceInstallment } from '../../../types/insurance.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { fullDate } from '../../../utils/owners-view';
import { daysBetween } from '../../driver-finance/driver-finance.calc';
import { installmentChip, paidAmountDiverges, paidAmountOf } from '../insurance-installments.view';

/** Quantas parcelas em aberto aparecem antes do "Ver as seguintes". */
const SHOWN = 3;

/**
 * As parcelas do prêmio no visual novo: a próxima em destaque, a lista e os totais. Só desenha; marcar,
 * desfazer e apagar continuam no `InsuranceInstallmentsCard`.
 */
@Component({
  selector: 'app-insurance-installments-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu, AlertBanner, BrlPipe, Button, DockActionOffer, Icon, ListChevron, ListGroup, ListRow,
    PaintedCard, StatusChip, UnitBlocks,
  ],
  host: { class: 'block space-y-stack' },
  template: `
    @if (nextRow(); as r) {
      <app-painted-card [tone]="r.dueDate < today ? 'orange' : 'dark'" data-card="next">
        <span class="text-sm">Próxima parcela</span>
        <span class="text-2xl font-medium tabular-nums">Parcela {{ r.number }}, {{ r.amountCents | brl }}</span>
        <span class="text-base">{{ dueLine() }}</span>
        <app-unit-blocks class="h-6.5" [total]="rows().length" [on]="paid().length" />
        <span class="text-sm tabular-nums">{{ paid().length }} de {{ rows().length }} parcelas pagas</span>
        @if (can.change()) {
          <button appButton="contrast" type="button" class="inline-flex min-h-12 self-start px-5"
            appDockAction="Marcar como paga" [phase]="busyId() === r.id ? 'busy' : 'idle'"
            [disabled]="busyId() !== null" (click)="pay.emit(r)">
            <app-icon name="check" [size]="20" /> Marcar como paga
          </button>
        }
      </app-painted-card>
    } @else {
      <app-painted-card tone="green" data-card="settled">
        <span class="text-sm">Prêmio</span>
        <span class="text-2xl font-medium tabular-nums">Todas as {{ rows().length }} parcelas pagas</span>
        <app-unit-blocks class="h-6.5" [total]="rows().length" [on]="rows().length" />
      </app-painted-card>
    }

    <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <app-painted-card tone="green" class="gap-2!" data-card="paid">
        <span class="text-sm">Pago</span>
        <span class="text-xl font-medium tabular-nums wrap-anywhere">{{ paidCents() | brl }}</span>
      </app-painted-card>
      <app-painted-card [tone]="overpaid() > 0 ? 'orange' : 'dark'" class="gap-2!" data-card="open">
        <span class="text-sm">{{ overpaid() > 0 ? 'Pago a mais' : 'Em aberto' }}</span>
        <span class="text-xl font-medium tabular-nums wrap-anywhere">{{ (overpaid() || openCents()) | brl }}</span>
      </app-painted-card>
      <app-painted-card tone="dark" class="col-span-2 gap-2! sm:col-span-1" data-card="total">
        <span class="text-sm">Total parcelado</span>
        <span class="text-xl font-medium tabular-nums wrap-anywhere">{{ totalCents() | brl }}</span>
      </app-painted-card>
    </div>

    @if (totalCents() !== premium()) {
      <app-alert-banner variant="warning" data-note="mismatch" [message]="mismatch()" />
    }
    @if (overpaid() > 0) {
      <app-alert-banner variant="warning" data-note="overpaid" [message]="overpaidNote()" />
    }

    <app-list-group heading="Parcelas" headInside flushTop data-card="schedule">
      @if (can.remove()) {
        <app-actions-menu groupNote label="Ações do cronograma" [menuWidth]="224" [pop]="true">
          <button type="button" role="menuitem" data-erase [disabled]="deleting()" (click)="erase.emit()"
            class="flex min-h-11 items-center px-3 text-left text-sm text-rose-700 hover:bg-surface-muted dark:text-rose-300">
            Apagar cronograma
          </button>
        </app-actions-menu>
      }
      @for (r of shown(); track r.id) {
        <div appListRow data-row>
          <span class="t">
            <span class="l1">
              <b class="tabular-nums">Parcela {{ r.number }}</b>
              <app-status-chip size="sm" [colorClass]="chip(r).chip">{{ chip(r).label }}</app-status-chip>
            </span>
            <small>{{ line(r) }}</small>
            @if (diverges(r)) {
              <small class="text-amber-800! dark:text-amber-200!" data-diverges>
                Pago {{ paidOf(r) | brl }}, diferente do valor da parcela
              </small>
            }
          </span>
          <span class="v tabular-nums">{{ r.amountCents | brl }}</span>
          @if (can.change()) {
          <app-actions-menu [label]="'Ações da parcela ' + r.number" [menuWidth]="208" [pop]="true">
            @if (r.paid) {
              <button type="button" role="menuitem" data-unpay [disabled]="busyId() !== null" (click)="unpay.emit(r)"
                class="flex min-h-11 items-center px-3 text-left text-sm text-fg-soft hover:bg-surface-muted">
                Desfazer pagamento
              </button>
            } @else {
              <button type="button" role="menuitem" data-pay [disabled]="busyId() !== null" (click)="pay.emit(r)"
                class="flex min-h-11 items-center px-3 text-left text-sm text-fg-soft hover:bg-surface-muted">
                Marcar como paga
              </button>
            }
          </app-actions-menu>
          }
        </div>
      }
      @if (open().length > limit) {
        <button appListRow type="button" data-more="open" [attr.aria-expanded]="allOpen()" (click)="allOpen.set(!allOpen())">
          <span class="t"><b>{{ allOpen() ? 'Ver só as próximas' : 'Ver as ' + (open().length - limit) + ' seguintes' }}</b></span>
          <app-list-chevron />
        </button>
      }
      @if (paid().length) {
        <button appListRow type="button" data-more="paid" [attr.aria-expanded]="showPaid()" (click)="showPaid.set(!showPaid())">
          <span class="t">
            <b>{{ showPaid() ? 'Recolher as pagas' : paid().length === 1 ? 'Ver a parcela paga' : 'Ver as ' + paid().length + ' pagas' }}</b>
          </span>
          <app-list-chevron />
        </button>
      }
      @if (totalCents() === premium()) {
        <p class="px-card pt-3 text-sm text-pretty text-fg-muted" data-note="match">
          A soma das {{ rows().length }} parcelas confere com o prêmio de {{ premium() | brl }}. Diferenças de
          centavos entre parcelas são do arredondamento e são esperadas.
        </p>
      }
    </app-list-group>
  `,
})
export class InsuranceInstallmentsBoard {
  readonly rows = input.required<InsuranceInstallment[]>();
  readonly premium = input.required<number>();
  /** Id da parcela sendo gravada: trava os botões. */
  readonly busyId = input<string | null>(null);
  readonly deleting = input(false);
  readonly pay = output<InsuranceInstallment>();
  readonly unpay = output<InsuranceInstallment>();
  readonly erase = output<void>();

  protected readonly can = recordRights('EXPENSES');
  protected readonly limit = SHOWN;
  protected readonly today = todayInBusinessTz();
  protected readonly paidOf = paidAmountOf;
  protected readonly diverges = paidAmountDiverges;
  protected readonly allOpen = signal(false);

  protected readonly open = computed(() => this.rows().filter((r) => !r.paid));
  protected readonly paid = computed(() => this.rows().filter((r) => r.paid));
  /** Uma parcela paga com valor errado nunca nasce escondida. */
  protected readonly showPaid = linkedSignal(() => this.paid().some(paidAmountDiverges));
  protected readonly nextRow = computed(() => this.open()[0] ?? null);
  protected readonly shown = computed(() => [
    ...(this.allOpen() ? this.open() : this.open().slice(0, SHOWN)),
    ...(this.showPaid() ? this.paid() : []),
  ]);

  protected readonly totalCents = computed(() => this.rows().reduce((sum, r) => sum + r.amountCents, 0));
  protected readonly paidCents = computed(() => this.paid().reduce((sum, r) => sum + paidAmountOf(r), 0));
  protected readonly openCents = computed(() => Math.max(0, this.totalCents() - this.paidCents()));
  protected readonly overpaid = computed(() => Math.max(0, this.paidCents() - this.totalCents()));

  protected readonly mismatch = computed(
    () =>
      `A soma das parcelas (${brl(this.totalCents())}) não bate com o prêmio atual (${brl(this.premium())}). ` +
      'O prêmio provavelmente mudou depois da geração. Apague o cronograma e gere de novo.',
  );
  protected readonly overpaidNote = computed(
    () =>
      `O total pago (${brl(this.paidCents())}) passa o total parcelado (${brl(this.totalCents())}) em ` +
      `${brl(this.overpaid())}. Confira as parcelas destacadas e desfaça o pagamento com valor errado.`,
  );

  protected readonly dueLine = computed(() => {
    const r = this.nextRow();
    if (!r) return '';
    const days = daysBetween(this.today, r.dueDate);
    if (days === 0) return `Vence hoje, ${fullDate(r.dueDate)}.`;
    const count = Math.abs(days) === 1 ? '1 dia' : `${Math.abs(days)} dias`;
    return days < 0
      ? `Venceu em ${fullDate(r.dueDate)}, há ${count}.`
      : `Vence em ${fullDate(r.dueDate)}, daqui a ${count}.`;
  });

  protected chip(r: InsuranceInstallment) {
    return installmentChip(r, this.today);
  }

  protected line(r: InsuranceInstallment): string {
    if (r.paid) return `Vencimento ${fullDate(r.dueDate)}, paga em ${fullDate(r.paidDate)}`;
    return `${r.dueDate < this.today ? 'Venceu' : 'Vence'} em ${fullDate(r.dueDate)}`;
  }
}

function brl(cents: number): string {
  return new BrlPipe().transform(cents);
}

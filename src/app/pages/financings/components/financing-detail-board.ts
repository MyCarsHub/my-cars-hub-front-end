import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { DockActionOffer } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { recordRights } from '../../../services/record-rights';
import type { FinancingDetail, FinancingInstallment } from '../../../types/vehicle.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPlate } from '../../../utils/display-format';
import { fullDate } from '../../../utils/owners-view';
import { daysBetween } from '../../driver-finance/driver-finance.calc';

/** Quantas parcelas em aberto aparecem antes do "Ver as seguintes". */
const SHOWN = 3;

const CHIP: Record<FinancingInstallment['status'], { label: string; tone: 'green' | 'red' | 'neutral' }> = {
  PAID: { label: 'Paga', tone: 'green' },
  OVERDUE: { label: 'Atrasada', tone: 'red' },
  PENDING: { label: 'Prevista', tone: 'neutral' },
};

const month = (iso: string, withYear = true): string =>
  new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    ...(withYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

/**
 * Detalhe do financiamento no visual novo: a próxima parcela em destaque, as parcelas (as três
 * próximas, o resto recolhido), o pago e o que falta, o contrato e o carro. Só desenha; marcar e
 * desmarcar continuam na página.
 */
@Component({
  selector: 'app-financing-detail-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu, Button, BrlPipe, DockActionOffer, Icon, KvList, ListChevron, ListGroup, ListRow,
    PaintedCard, RouterLink, StatusChip,
  ],
  host: { class: 'block' },
  template: `
    @let f = financing();
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        @if (nextRow(); as r) {
          <app-painted-card [tone]="r.status === 'OVERDUE' ? 'orange' : 'dark'" data-card="next">
            <span class="text-sm">Próxima parcela</span>
            <span class="text-2xl font-medium tabular-nums">Parcela {{ r.number }}, {{ r.amountCents | brl }}</span>
            <span class="text-base">{{ dueLine() }}</span>
            @if (can.change()) {
              <button appButton="contrast" type="button" class="inline-flex min-h-12 self-start px-5"
                appDockAction="Marcar como paga" [phase]="paying() === r.id ? 'busy' : 'idle'"
                [disabled]="paying() !== null" (click)="pay.emit(r)">
                <app-icon name="check" [size]="20" /> Marcar como paga
              </button>
            }
          </app-painted-card>
        }

        <app-list-group heading="Parcelas" headInside flushTop data-card="schedule">
          @for (r of shown(); track r.id) {
            <div appListRow data-row>
              <span class="t">
                <span class="l1">
                  <b class="tabular-nums">Parcela {{ r.number }}</b>
                  <app-status-chip size="sm" [tone]="chip(r).tone">{{ chip(r).label }}</app-status-chip>
                </span>
                <small>{{ rowLine(r) }}</small>
              </span>
              <span class="v tabular-nums">{{ r.amountCents | brl }}</span>
              @if (can.change()) {
              <app-actions-menu [label]="'Ações da parcela ' + r.number" [menuWidth]="208" [pop]="true">
                @if (r.status === 'PAID') {
                  <button type="button" role="menuitem" data-unpay [disabled]="paying() !== null" (click)="unpay.emit(r)"
                    class="flex min-h-11 items-center px-3 text-left text-sm text-fg-soft hover:bg-surface-muted">
                    Desmarcar
                  </button>
                } @else {
                  <button type="button" role="menuitem" data-pay [disabled]="paying() !== null" (click)="pay.emit(r)"
                    class="flex min-h-11 items-center px-3 text-left text-sm text-fg-soft hover:bg-surface-muted">
                    Marcar como paga
                  </button>
                }
              </app-actions-menu>
              }
            </div>
          } @empty {
            @if (!open().length && !paid().length) {
              <p class="px-card py-3 text-base text-pretty text-fg-muted">
                Este financiamento foi cadastrado antes do controle de parcelas por linha e não possui cronograma real
                disponível. Sem parcelas cadastradas.
              </p>
            }
          }
          @if (open().length > 3) {
            <button appListRow type="button" data-more="open" [attr.aria-expanded]="allOpen()" (click)="allOpen.set(!allOpen())">
              <span class="t">
                <b>{{ allOpen() ? 'Ver só as próximas' : 'Ver as ' + (open().length - 3) + ' seguintes' }}</b>
                <small>Até {{ date(lastDate()) }}</small>
              </span>
              <app-list-chevron />
            </button>
          }
          @if (paid().length) {
            <button appListRow type="button" data-more="paid" [attr.aria-expanded]="showPaid()" (click)="showPaid.set(!showPaid())">
              <span class="t">
                <b>{{ showPaid() ? 'Recolher as pagas' : paid().length === 1 ? 'Ver a parcela paga' : 'Ver as ' + paid().length + ' pagas' }}</b>
                <small>{{ paidCents() | brl }} desde {{ since() }}</small>
              </span>
              <app-list-chevron />
            </button>
          }
        </app-list-group>
      </div>

      <div class="min-w-0 space-y-stack">
        <div class="grid grid-cols-2 gap-3">
          <app-painted-card tone="green" class="gap-2!" data-card="paid">
            <span class="text-sm">Pago</span>
            <span class="text-xl font-medium tabular-nums wrap-anywhere">{{ paidCents() | brl }}</span>
            <span class="text-sm tabular-nums">{{ paid().length }} de {{ total() }} parcelas, {{ pct() }}%</span>
            <span class="block h-1.5 overflow-hidden rounded-full bg-white/25" aria-hidden="true">
              <span class="grow-bar block h-full rounded-full bg-white" [style.width.%]="pct()"></span>
            </span>
          </app-painted-card>
          <app-painted-card tone="dark" class="gap-2!" data-card="remaining">
            <span class="text-sm">Falta pagar</span>
            <span class="text-xl font-medium tabular-nums wrap-anywhere">{{ remainingCents() | brl }}</span>
            @if (lastDate(); as last) {
              <span class="text-sm">Até {{ monthOf(last) }}</span>
            }
          </app-painted-card>
        </div>

        <app-list-group heading="Contrato" headInside flushTop data-card="contract">
          <dl appKvList dense>
            @for (fact of facts(); track fact.label) {
              <div><dt>{{ fact.label }}</dt><dd class="tabular-nums">{{ fact.value }}</dd></div>
            }
          </dl>
        </app-list-group>

        <app-list-group data-card="vehicle">
          <a appListRow data-link="vehicle" [routerLink]="['/veiculos', f.vehicleId]">
            <span class="tile"><app-icon name="car" [size]="20" /></span>
            <span class="t"><b class="tabular-nums">{{ plate() }}</b><small>Ver o veículo</small></span>
            <app-list-chevron />
          </a>
        </app-list-group>
      </div>
    </div>
  `,
  styles: `
    @media (prefers-reduced-motion: no-preference) {
      .grow-bar {
        animation: grow-bar 600ms var(--ease-ios) both;
        transform-origin: left;
      }
    }
    @keyframes grow-bar {
      from {
        transform: scaleX(0);
      }
    }
  `,
})
export class FinancingDetailBoard {
  readonly financing = input.required<FinancingDetail>();
  readonly paidCents = input.required<number>();
  readonly remainingCents = input.required<number>();
  readonly pct = input.required<number>();
  readonly lastDate = input<string | null>(null);
  /** Id da parcela sendo gravada: trava os botões. */
  readonly paying = input<string | null>(null);
  readonly pay = output<FinancingInstallment>();
  readonly unpay = output<FinancingInstallment>();

  protected readonly can = recordRights('EXPENSES');
  private readonly today = todayInBusinessTz();
  protected readonly allOpen = signal(false);
  protected readonly showPaid = signal(false);
  protected readonly date = fullDate;
  protected readonly monthOf = month;

  private readonly rows = computed(() => this.financing().schedule ?? []);
  protected readonly open = computed(() => this.rows().filter((r) => r.status !== 'PAID'));
  protected readonly paid = computed(() => this.rows().filter((r) => r.status === 'PAID'));
  protected readonly total = computed(() => this.rows().length);
  protected readonly nextRow = computed(() => this.open()[0] ?? null);
  protected readonly shown = computed(() => [
    ...(this.allOpen() ? this.open() : this.open().slice(0, SHOWN)),
    ...(this.showPaid() ? this.paid() : []),
  ]);

  protected readonly dueLine = computed(() => {
    const r = this.nextRow();
    if (!r) return '';
    const days = daysBetween(this.today, r.dueDate);
    const on = fullDate(r.dueDate);
    if (days === 0) return `Vence hoje, ${on}.`;
    const count = Math.abs(days) === 1 ? '1 dia' : `${Math.abs(days)} dias`;
    return days < 0 ? `Venceu em ${on}, há ${count}.` : `Vence em ${on}, daqui a ${count}.`;
  });

  protected readonly since = computed(() => {
    const first = this.paid()[0];
    return first ? month(first.paidDate ?? first.dueDate, false) : '';
  });

  protected readonly plate = computed(() => formatPlate(this.financing().vehiclePlate));

  protected readonly facts = computed(() => {
    const f = this.financing();
    const money = (cents: number | null | undefined) => (cents == null ? '—' : new BrlPipe().transform(cents));
    return [
      { label: 'Valor de compra', value: money(f.purchasePrice) },
      { label: 'Entrada', value: money(f.downPayment) },
      { label: 'Financiado', value: money(f.totalFinanced) },
      {
        label: 'Parcelas',
        value: f.installments == null ? '—' : `${f.installments} de ${money(f.installmentAmount)}`,
      },
      { label: 'Data do contrato', value: fullDate(f.contractDate) },
      { label: 'Última parcela prevista', value: fullDate(this.lastDate()) },
      ...(f.paidOffDate ? [{ label: 'Quitado em', value: fullDate(f.paidOffDate) }] : []),
    ];
  });

  protected chip(r: FinancingInstallment) {
    return CHIP[r.status] ?? CHIP.PENDING;
  }

  protected rowLine(r: FinancingInstallment): string {
    if (r.status === 'PAID') return `Vencimento ${fullDate(r.dueDate)}, paga em ${fullDate(r.paidDate)}`;
    return `${r.status === 'OVERDUE' ? 'Venceu' : 'Vence'} em ${fullDate(r.dueDate)}`;
  }
}

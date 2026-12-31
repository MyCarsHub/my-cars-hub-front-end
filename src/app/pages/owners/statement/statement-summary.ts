import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { PaintedCard, PaintedStats } from '../../../components/core/painted-card/painted-card';
import { formatBRL } from '../../../types/dashboard.types';
import { PeriodStatement } from '../../../types/owner-period.types';
import { READER_OPEN, READER_READY } from '../../../utils/owner-payout-now';
import { fullDate } from '../../../utils/owners-view';
import { PAID_IN_PART } from '../../../utils/period-breakdown';
import { pixDaysText } from '../../../utils/pix-days';
import { nextDueDate, statementSummary } from '../../../utils/payout-periods';

export interface ReceiptView {
  url: string;
  image: boolean;
}

/**
 * O resumo da prestação de contas: aluguel, − taxa, + reembolsos, − descontos e o "Total a
 * repassar" grande, pintado de verde. Repassado: o selo "Repasse realizado" e o comprovante.
 */
@Component({
  selector: 'app-statement-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PaintedCard, PaintedStats],
  host: { class: 'block' },
  styles: `
    .seal { animation: seal-stamp 420ms cubic-bezier(0.34, 1.4, 0.64, 1) both; transform: rotate(-4deg); }
    @keyframes seal-stamp {
      from { opacity: 0; transform: rotate(-10deg) scale(1.25); }
      to { opacity: 1; transform: rotate(-4deg) scale(1); }
    }
    @media (prefers-reduced-motion: reduce) { .seal { animation: none; } }
  `,
  template: `
    @let s = statement();
    <section class="statement-block rounded-2xl bg-surface p-5 lg:p-7 flex flex-col gap-5" aria-labelledby="statement-summary-title">
      <h3 id="statement-summary-title" class="text-base font-semibold text-fg">Resumo</h3>

      <dl class="flex flex-col gap-2">
        @for (l of lines(); track l.key) {
          <div class="flex items-baseline justify-between gap-4" [attr.data-summary-line]="l.key">
            <dt class="min-w-0 text-sm text-fg-soft">
              {{ l.label }}
              @if (l.hint) { <span class="text-fg-subtle">· {{ l.hint }}</span> }
              @if (l.key === 'fee' && s.feeRule) {
                <span class="block mt-0.5 text-xs text-fg-subtle text-pretty" data-fee-rule>{{ s.feeRule }}</span>
              }
            </dt>
            <dd class="text-sm font-medium text-fg tabular-nums whitespace-nowrap">{{ l.sign ? l.sign + ' ' : '' }}{{ money(l.cents) }}</dd>
          </div>
        }
      </dl>

      <app-painted-card tone="green" data-statement-total>
        <div class="flex flex-col gap-1">
          <span class="text-sm text-white/85">{{ totalLabel() }}</span>
          <span class="text-4xl sm:text-5xl font-bold tabular-nums tracking-tight leading-none" data-total-value>{{ money(shownTotal()) }}</span>
        </div>
        @if (stats().length > 0) {
          <dl appPaintedStats [stats]="stats()"></dl>
        }
      </app-painted-card>

      @if (feeOnly(); as note) {
        <p class="text-sm text-fg-soft text-pretty" data-fee-only>{{ note }}</p>
      }
      @if (shownTotal() < 0) {
        <p class="text-sm text-fg-soft text-pretty" data-negative-total>
          O total deste período é negativo: a taxa e os descontos passaram do aluguel recebido.
        </p>
      }

      @if (s.status === 'PAID') {
        <div class="flex break-inside-avoid flex-col items-start gap-x-5 gap-y-4 sm:flex-row sm:items-center">
          <div
            class="seal inline-flex items-center gap-2 rounded-xl border-2 px-3.5 py-2"
            [class]="owed() ? 'border-brand-blue-strong text-brand-blue-strong' : 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300'"
            data-paid-seal
            role="img"
            [attr.aria-label]="stamp() + ' em ' + paidDays()"
          >
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
            <span class="flex flex-col leading-tight">
              <span class="text-sm font-extrabold uppercase tracking-[0.12em]">{{ stamp() }}</span>
              <span class="text-xs font-semibold tabular-nums">{{ paidDays() }}</span>
            </span>
          </div>
          <p class="text-sm text-fg-muted text-pretty min-w-0 sm:flex-1">
            Marcado {{ s.markedByName ? 'por ' + s.markedByName : 'pela equipe' }}. {{ closing() }}
          </p>
        </div>
      } @else if (s.status === 'NOT_RECEIVED') {
        <p class="text-sm text-fg-muted text-pretty" data-not-received>
          @if (s.totalCents === 0) {
            Nada foi recebido neste período, então não há repasse. Os reembolsos e descontos passam para o próximo período com aluguel recebido.
          } @else {
            Nenhum aluguel recebido neste período, então não há repasse a marcar. O total acima é o que o período soma.
          }
        </p>
        @if (!s.settledLater && !readOnly()) {
          <button
            type="button"
            data-not-received-dates
            (click)="changeDates.emit()"
            class="press no-print w-full lg:w-auto lg:self-start min-h-12 px-6 rounded-xl bg-surface-sunken dark:bg-canvas text-fg-soft hover:text-fg
                   text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          >Mudar datas</button>
        }
      } @else if (!markable()) {
        <p class="text-sm text-fg-muted text-pretty" data-mark-later>
          {{ markFrom() ? 'O período ainda está aberto. Dá para marcar o repasse a partir de ' + date(markFrom()) + '.' : 'O período ainda está aberto e nada foi recebido. Quando entrar um aluguel, já dá para marcar o repasse.' }}
        </p>
      } @else if (readOnly()) {
        <p class="text-sm text-fg-muted text-pretty" data-statement-ready>{{ early() ? readerOpen : readerReady }}</p>
      } @else {
        @if (early(); as after) { <p class="text-sm text-fg-muted text-pretty" data-mark-early>{{ readerOpen }} <span class="no-print">{{ after }}</span></p> }
        <button
          type="button"
          data-statement-mark
          (click)="mark.emit()"
          class="press no-print w-full lg:w-auto lg:self-end min-h-12 px-6 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold
                 shadow-sm transition-colors duration-150
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
        >Marcar como repassado</button>
      }

      @if (receipt(); as r) {
        <figure class="flex flex-col gap-2 statement-receipt" data-receipt>
          <figcaption class="text-sm font-semibold text-fg">Comprovante do Pix</figcaption>
          @if (r.image) {
            <a [href]="r.url" target="_blank" rel="noopener" class="block rounded-2xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
              <img
                [src]="r.url"
                alt="Comprovante do Pix ao proprietário"
                class="w-full max-h-[520px] object-contain bg-surface-sunken dark:bg-canvas outline outline-1 -outline-offset-1 outline-fg/10 rounded-2xl"
              />
            </a>
          } @else {
            <a
              [href]="r.url"
              target="_blank"
              rel="noopener"
              class="press no-print inline-flex items-center gap-3 self-start min-h-12 rounded-2xl bg-surface-sunken dark:bg-canvas px-4
                     text-sm font-semibold text-fg-soft hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              <span aria-hidden="true" class="text-xs font-bold tracking-wide text-fg-muted">PDF</span>
              Abrir comprovante
            </a>
          }
        </figure>
      } @else if (receiptLoading()) {
        <div class="h-24 rounded-2xl bg-placeholder-fill animate-pulse" aria-hidden="true"></div>
      }
    </section>
  `,
})
export class StatementSummary {
  readonly statement = input.required<PeriodStatement>();
  readonly receipt = input<ReceiptView | null>(null);
  readonly receiptLoading = input(false);
  /** O repasse pode ser marcado: o período terminou, ou corre e já tem valor. */
  readonly markable = input(true);
  /** O primeiro dia para marcar, num back que só marca depois do fim; `null` nos outros. */
  readonly markFrom = input<string | null>(null);
  /** O período ainda corre: o que acontece com o que chegar depois. */
  readonly early = input<string | null>(null);
  /** Quem só vê repasses: sem botão nenhum. */
  readonly readOnly = input(false);
  protected readonly readerReady = READER_READY;
  protected readonly readerOpen = READER_OPEN;
  readonly mark = output<void>();
  readonly changeDates = output<void>();

  protected readonly lines = computed(() => statementSummary(this.statement()));
  /** Repassado: o valor que saiu no Pix (pode diferir do calculado). */
  protected readonly shownTotal = computed(() => {
    const s = this.statement();
    return s.status === 'PAID' && s.paidAmountCents != null ? s.paidAmountCents : s.totalCents;
  });
  protected readonly totalLabel = computed(() => {
    if (this.statement().status === 'PAID') return 'Total repassado';
    return this.shownTotal() < 0 ? 'Total do período' : 'Total a repassar';
  });
  /** Taxa fixa num período sem aluguel: a taxa aparece com todas as letras, não some. */
  protected readonly feeOnly = computed(() => {
    const s = this.statement();
    if (s.rentCents !== 0 || s.feeCents === 0) return null;
    return `Sem aluguel neste período. A taxa fixa de administração de ${formatBRL(s.feeCents)} entra mesmo assim.`;
  });
  protected readonly stats = computed(() => {
    const s = this.statement();
    const out: { label: string; value: string }[] = [];
    const due = nextDueDate(s);
    if (due) out.push({ label: 'próximo vencimento', value: fullDate(due) });
    if (s.status === 'PAID' && s.paidAmountCents != null && s.paidAmountCents !== s.totalCents) {
      out.push({ label: 'calculado no período', value: formatBRL(s.totalCents) });
    }
    const later = s.complement?.differenceCents ?? 0;
    if (later > 0) out.push({ label: 'falta repassar', value: formatBRL(later) });
    if (later < 0) out.push({ label: 'Entrou depois', value: `menos ${formatBRL(-later)}` });
    return out;
  });

  /** Ainda falta sair a diferença: o repasse não está completo. */
  protected readonly owed = computed(() => Math.max(0, this.statement().complement?.differenceCents ?? 0));
  protected readonly stamp = computed(() => (this.owed() ? PAID_IN_PART.label : 'Repasse realizado'));
  protected readonly paidDays = computed(() => pixDaysText(this.statement()));
  protected readonly closing = computed(() => {
    const { complement } = this.statement();
    if (!complement) return 'O Pix foi feito fora do MyCarsHub; os valores deste período ficaram congelados.';
    if (this.owed()) return `O Pix foi feito fora do MyCarsHub. Ainda falta repassar ${formatBRL(this.owed())}.`;
    const after = complement.differenceCents < 0 ? ' O que entrou depois não foi descontado.' : '';
    return `O Pix foi feito fora do MyCarsHub; o que já foi repassado ficou congelado.${after}`;
  });

  protected money(cents: number): string {
    return formatBRL(cents);
  }

  protected date(iso: string | null): string {
    return fullDate(iso);
  }
}

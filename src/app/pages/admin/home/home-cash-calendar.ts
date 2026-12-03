import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subject, catchError, map, of, switchMap } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  FinancialCalendar,
  type CalendarTileLabels,
  type CalendarTotals,
} from '../../../components/financial-calendar/financial-calendar';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { formatBrl } from '../../../pipes/brl.pipe';
import { ApiErrorService } from '../../../services/api-error.service';
import type { AdminCashCalendar } from '../../../types/admin-home.types';
import { COSTS_ROUTE } from '../costs/costs-link';
import { AdminHomeService } from './admin-home.service';
import { cashDayTitle, dayRows, daySummary, describeCashDay, toCalendarEvent } from './home-cash-calendar.view';

const LABELS: CalendarTileLabels = { in: 'Entradas', out: 'Saídas', balance: 'Saldo' };

/** Onde o "Ver no Stripe" leva: a lista de repasses (o contrato não traz o id do repasse). */
export const STRIPE_PAYOUTS_URL = 'https://dashboard.stripe.com/payouts';

/** A partir daqui o dia aparece dentro do cartão, ao lado da grade; abaixo, numa folha inferior. */
const DESKTOP_QUERY = '(min-width: 1024px)';

/**
 * "Calendário financeiro" da Visão geral: o caixa da PLATAFORMA por dia (depósitos do Stripe,
 * pagamentos das empresas e custos). Reusa a grade do Início da locadora (`app-financial-calendar`,
 * variante `platform`) e tem o próprio mês (setas e Hoje): não segue o período da página.
 * Entradas e Saldo somam só os depósitos; o que os clientes pagaram fica na linha de baixo, porque
 * é o mesmo dinheiro em outro momento. Os totais são os do servidor.
 */
@Component({
  selector: 'app-home-cash-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageCard,
    FinancialCalendar,
    BottomSheet,
    StatusChip,
    ActionsMenu,
    DataListMenuItem,
    RouterLink,
    AlertBanner,
    NgTemplateOutlet,
  ],
  host: { class: 'block min-w-0' },
  template: `
    <app-page-card title="Calendário financeiro">
      <div class="px-4 pb-4 sm:px-6 sm:pb-6 min-w-0 flex flex-col" data-home-cash-calendar>
        <app-financial-calendar
          variant="platform"
          [events]="calendarEvents()"
          [labels]="labels"
          [totals]="totals()"
          [totalsPending]="!data()"
          [describeDay]="describe"
          [selectedDate]="selected()"
          (daySelect)="pick($event)"
          (monthChange)="loadMonth($event)"
        >
          <div class="-mt-2 mb-4 flex flex-col gap-1">
            <p class="text-xs text-fg-muted tabular-nums" data-customer-paid>{{ paidLine() }}</p>
            @if (data()?.payoutsUnavailable) {
              <p class="text-xs text-fg-muted" data-payouts-unavailable>
                Não foi possível carregar os depósitos do Stripe agora; Entradas e Saldo estão sem eles.
              </p>
            }
            @if (error(); as e) {
              <app-alert-banner [message]="e">
                <button type="button" class="ml-1 underline min-h-[44px]" (click)="reload()">Tentar novamente</button>
              </app-alert-banner>
            }
          </div>
          <!-- Computador: o dia escolhido fica no cartão, ao lado da grade. -->
          <div calendarAside class="hidden lg:flex flex-col gap-4 min-w-0" data-day-panel>
            <div class="flex flex-col gap-0.5" aria-live="polite">
              <p class="text-xs text-fg-subtle uppercase tracking-wide">Detalhes do dia</p>
              <b class="text-base font-semibold text-fg">{{ selectedTitle() ?? 'Nenhum dia escolhido' }}</b>
            </div>
            @if (selected()) {
              <ng-container [ngTemplateOutlet]="dayBody" [ngTemplateOutletContext]="{ menus: true }" />
            } @else {
              <p class="text-sm text-fg-subtle text-center py-6">
                Escolha um dia no calendário para ver depósitos, pagamentos dos clientes e custos.
              </p>
            }
          </div>
        </app-financial-calendar>
      </div>
    </app-page-card>

    <!-- menus: o ⋮ das linhas só no painel do computador. Na folha do celular as linhas ficam sem ⋮:
         a folha anima com transform e o menu (fixed) abriria deslocado; nenhuma folha do app tem ⋮
         dentro hoje. -->
    <ng-template #dayBody let-menus="menus">
      @if (rows().length) {
        @if (summary(); as s) {
          <div class="flex flex-col gap-0.5" data-day-summary>
            <p class="text-xs text-fg-subtle">Saldo do dia</p>
            <p class="text-2xl font-bold tracking-tight text-fg tabular-nums" data-day-total>{{ s.total }}</p>
            @if (s.line) {
              <p class="text-sm text-fg-muted tabular-nums">{{ s.line }}</p>
            }
            @if (s.paid) {
              <p class="text-sm text-fg-muted tabular-nums" data-day-paid>{{ s.paid }}</p>
            }
          </div>
        }
        <div class="flex flex-col gap-2" role="list" aria-label="Depósitos e custos do dia">
          @for (r of rows(); track r.key) {
            <div
              role="listitem"
              class="flex items-start gap-2 rounded-xl bg-surface-sunken py-3 pl-4 min-w-0"
              [class.pr-2]="menus && r.action"
              [class.pr-4]="!(menus && r.action)"
              data-day-row
            >
              <div class="flex-1 min-w-0 flex flex-col items-start gap-0.5">
                <b class="text-sm font-semibold text-fg break-words">{{ r.title }}</b>
                @if (r.sub) {
                  <span class="text-[13px] text-fg-subtle break-words">{{ r.sub }}</span>
                }
                <span class="mt-1.5 inline-flex"><app-status-chip size="sm" [tone]="r.tone">{{ r.chip }}</app-status-chip></span>
              </div>
              <span
                class="text-sm font-semibold tabular-nums whitespace-nowrap"
                [class.text-emerald-700]="r.incoming"
                [class.dark:text-emerald-300]="r.incoming"
                [class.text-fg]="!r.incoming"
                data-day-amount
                >{{ r.amount }}</span
              >
              @if (menus && r.action) {
                <div class="-mt-3">
                  <app-actions-menu [label]="'Ações de ' + r.title + ', ' + r.amount">
                    @if (r.action === 'costs') {
                      <a dataListMenuItem [routerLink]="costsRoute">Abrir em Custos</a>
                    } @else {
                      <a dataListMenuItem [href]="stripeUrl" target="_blank" rel="noopener noreferrer">Ver no Stripe</a>
                    }
                  </app-actions-menu>
                </div>
              }
            </div>
          }
        </div>
      } @else {
        <p class="text-sm text-fg-subtle text-center py-6">Nenhum depósito ou custo neste dia.</p>
      }
    </ng-template>

    <!-- Celular: folha inferior. -->
    @if (sheetDate(); as d) {
      <app-bottom-sheet #sheet variant="bare" [title]="cashDayTitle(d)" labelledBy="cash-day-title" (closed)="close()">
        <div sheetBare class="flex flex-col" data-day-sheet>
          <header class="px-5 pt-3 shrink-0">
            <div class="mx-auto mb-3 h-1.5 w-10 rounded-full bg-surface-strong" aria-hidden="true"></div>
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="text-xs text-fg-subtle uppercase tracking-wide">Detalhes do dia</p>
                <h2 id="cash-day-title" class="text-lg font-semibold text-fg">{{ cashDayTitle(d) }}</h2>
              </div>
              <button
                type="button"
                class="press -mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-subtle
                       hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                aria-label="Fechar"
                (click)="sheet.requestClose()"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                     stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </header>
          <div class="px-5 py-4 flex flex-col gap-4">
            <ng-container [ngTemplateOutlet]="dayBody" [ngTemplateOutletContext]="{ menus: false }" />
          </div>
        </div>
      </app-bottom-sheet>
    }
  `,
})
export class HomeCashCalendar {
  private readonly service = inject(AdminHomeService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly doc = inject(DOCUMENT);

  protected readonly labels = LABELS;
  protected readonly costsRoute = COSTS_ROUTE;
  protected readonly stripeUrl = STRIPE_PAYOUTS_URL;
  protected readonly cashDayTitle = cashDayTitle;

  protected readonly data = signal<AdminCashCalendar | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly selected = signal<string | null>(null);
  private readonly month = signal<string | null>(null);
  /** ≥1024px: o dia vai para o painel do cartão; abaixo, para a folha. Sem `matchMedia` (jsdom), celular. */
  protected readonly desktop = signal(false);

  private readonly events = computed(() => this.data()?.events ?? []);
  protected readonly calendarEvents = computed(() => this.events().map(toCalendarEvent));
  /** Nulo enquanto carrega ou depois de um erro: os cartõezinhos mostram "—", nunca R$ 0. */
  protected readonly totals = computed<CalendarTotals | null>(() => {
    const t = this.data()?.totals;
    return t ? { inCents: t.inCents, outCents: t.outCents, balanceCents: t.balanceCents } : null;
  });
  protected readonly paidLine = computed(() => {
    const t = this.data()?.totals;
    return `Pago pelos clientes no mês: ${t ? formatBrl(t.customerPaidCents) : '—'}`;
  });
  protected readonly describe = (date: string, day: number): string => describeCashDay(this.events(), date, day);

  protected readonly rows = computed(() => {
    const d = this.selected();
    return d ? dayRows(this.events(), d) : [];
  });
  protected readonly summary = computed(() => {
    const d = this.selected();
    return d ? daySummary(this.events(), d) : null;
  });
  protected readonly selectedTitle = computed(() => {
    const d = this.selected();
    return d ? cashDayTitle(d) : null;
  });
  /** A folha abre só quando o dia é tocado no celular; mudar de largura não a abre sozinha. */
  private readonly sheetOpen = signal(false);
  protected readonly sheetDate = computed(() => (this.sheetOpen() && !this.desktop() ? this.selected() : null));

  private readonly requests = new Subject<string>();

  constructor() {
    this.requests
      .pipe(
        switchMap((month) => {
          this.error.set(null);
          return this.service.cashCalendar(month).pipe(
            map((res) => ({ res, failure: null as unknown })),
            catchError((failure: unknown) => of({ res: null, failure })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ res, failure }) => {
        if (res) {
          this.data.set(res);
          return;
        }
        this.apiErrors.claim(failure);
        this.data.set(null);
        this.error.set('Não foi possível carregar o calendário.');
      });

    const media = this.doc.defaultView?.matchMedia?.(DESKTOP_QUERY);
    if (media) {
      this.desktop.set(media.matches);
      const onChange = (e: MediaQueryListEvent) => this.desktop.set(e.matches);
      media.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => media.removeEventListener('change', onChange));
    }
  }

  /** Mês da grade (`YYYY-MM`): busca o mês e larga o dia de outro mês. */
  protected loadMonth(month: string): void {
    this.month.set(month);
    if (this.selected()?.slice(0, 7) !== month) this.close();
    this.data.set(null);
    this.requests.next(month);
  }

  protected reload(): void {
    const m = this.month();
    if (m) this.requests.next(m);
  }

  protected pick(date: string): void {
    this.selected.set(date);
    this.sheetOpen.set(!this.desktop());
  }

  protected close(): void {
    this.selected.set(null);
    this.sheetOpen.set(false);
  }
}

import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BackLink } from '../../../components/core/back-link/back-link';
import { PaintedCard, PaintedStats } from '../../../components/core/painted-card/painted-card';
import {
  SegmentedTabs,
  SegmentedTabsOption,
} from '../../../components/core/segmented-tabs/segmented-tabs';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { ChangePayoutDatesSheet } from '../../../components/owner-payouts/change-payout-dates-sheet';
import { MarkPayoutSheet } from '../../../components/owner-payouts/mark-payout-sheet';
import { PeriodStepper } from '../../../components/owner-payouts/period-stepper';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnersService } from '../../../services/owners.service';
import { formatBRL } from '../../../types/dashboard.types';
import { Owner, PayoutFrequency } from '../../../types/owner.types';
import {
  PayoutPeriodRef,
  PayoutToMark,
  PeriodOwnerRow,
  PeriodStatement,
  PeriodSummary,
} from '../../../types/owner-period.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { cannotMark } from '../../../utils/payout-edit-view';
import {
  canMarkPeriod,
  defaultFrequency,
  frequencyNoun,
  frequencyTabs,
  hasNextPeriod,
  periodContaining,
  periodTitle,
  shiftPeriod,
} from '../../../utils/payout-periods';
import { PayoutPeriodRowItem } from './payout-period-row';

/** Até um ano de semanas para trás, para achar o repasse cujas datas mudaram (o máximo do back). */
const HISTORY_LIMIT = 52;

/**
 * Repasses por período: cada proprietário no ritmo dele (semanal, quinzenal ou mensal). Uma
 * aba por frequência em uso, o período com setas, o total a repassar pintado de verde e a
 * lista: quem falta repassar primeiro, com "Marcar como repassado" ali mesmo.
 * `?freq=WEEKLY&periodo=2026-12-07` guarda a vista (voltar do extrato cai no mesmo lugar).
 */
@Component({
  selector: 'app-payout-periods',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DefaultPageLayout,
    BackLink,
    AlertBanner,
    SegmentedTabs,
    PaintedCard,
    PaintedStats,
    ChangePayoutDatesSheet,
    MarkPayoutSheet,
    PeriodStepper,
    PayoutPeriodRowItem,
  ],
  templateUrl: './payout-periods.html',
})
export class PayoutPeriods implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly today = todayInBusinessTz();
  protected readonly owners = signal<Owner[]>([]);
  protected readonly ownersLoaded = signal(false);
  protected readonly frequency = signal<PayoutFrequency>('MONTHLY');
  protected readonly period = signal<PayoutPeriodRef>(periodContaining('MONTHLY', this.today));
  protected readonly summary = signal<PeriodSummary | null>(null);
  protected readonly error = signal<string | null>(null);
  /** A linha cujo extrato está sendo lido para abrir a folha de marcar. */
  protected readonly opening = signal<PeriodOwnerRow | null>(null);
  protected readonly marking = signal<PayoutToMark | null>(null);
  /** Marcar foi recusado e o repasse está sendo lido de novo. */
  protected readonly reloading = signal(false);
  protected readonly changing = signal<PayoutToMark | null>(null);
  /** `?periodo=` que o back não reconhece nesta frequência: nada é deduzido da chave na tela. */
  protected readonly notFound = signal(false);

  protected readonly tabs = computed(() => frequencyTabs(this.owners()));
  protected readonly tabOptions = computed<SegmentedTabsOption<PayoutFrequency>[]>(() =>
    this.tabs().map((t) => ({ value: t.value, label: t.label, testId: `freq-${t.value}` })),
  );
  protected readonly title = computed(() => periodTitle(this.period()));
  protected readonly isCurrent = computed(
    () => this.period().key === periodContaining(this.frequency(), this.today).key,
  );
  protected readonly canNext = computed(() => hasNextPeriod(this.period(), this.today));
  protected readonly currentLabel = computed(() => {
    const noun = frequencyNoun(this.frequency());
    return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} atual`;
  });
  /** De que lado o título novo entra: +1 vindo da direita (avançou), -1 da esquerda. */
  protected readonly direction = signal(0);
  protected readonly loading = computed(
    () => this.summary() === null && this.error() === null && !this.notFound(),
  );
  protected readonly rows = computed(() => this.summary()?.owners ?? []);
  /** Período aberto: o total ainda cresce e ninguém pode ser marcado. */
  protected readonly openPeriod = computed(() => !canMarkPeriod(this.period(), this.today));
  protected readonly heroStats = computed(() => {
    const s = this.summary();
    if (!s) return [];
    return [
      { label: s.pendingCount === 1 ? 'proprietário a pagar' : 'proprietários a pagar', value: String(s.pendingCount) },
      { label: `já repassado (${s.paidCount})`, value: formatBRL(s.paidCents) },
    ];
  });

  ngOnInit(): void {
    this.ownersService.list().subscribe({
      next: (owners) => {
        this.owners.set(owners);
        this.ownersLoaded.set(true);
        if (owners.length === 0) {
          this.summary.set(null);
          return;
        }
        const params = this.route.snapshot.queryParamMap;
        const asked = params.get('freq') as PayoutFrequency | null;
        const freq = this.tabs().some((t) => t.value === asked)
          ? (asked as PayoutFrequency)
          : defaultFrequency(this.tabs());
        const key = params.get('periodo');
        this.frequency.set(freq);
        this.period.set(periodContaining(freq, this.today));
        if (key) this.openFromUrl(freq, key);
        else this.load();
      },
      error: (err: unknown) => {
        this.ownersLoaded.set(true);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os proprietários.'));
      },
    });
  }

  /** `soft`: recarrega sem voltar ao esqueleto (depois de marcar). */
  protected load(soft = false): void {
    const freq = this.frequency();
    const key = this.period().key;
    if (!soft) this.summary.set(null);
    this.opening.set(null);
    this.error.set(null);
    this.notFound.set(false);
    this.periods.summary(freq, key).subscribe({
      next: (s) => {
        if (freq !== this.frequency() || key !== this.period().key) return;
        this.summary.set(s);
      },
      error: (err: unknown) => {
        if (freq !== this.frequency() || key !== this.period().key) return;
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os repasses.'));
      },
    });
  }

  /**
   * Link com `?periodo=`: a chave só vale se o back devolver um período com ela; senão (chave
   * desconhecida, de outra frequência ou recusada) a tela diz "Período não encontrado".
   */
  private openFromUrl(freq: PayoutFrequency, key: string): void {
    this.summary.set(null);
    this.error.set(null);
    this.notFound.set(false);
    this.periods.summary(freq, key).subscribe({
      next: (s) => {
        if (freq !== this.frequency()) return;
        if (s.period?.key !== key) {
          this.notFound.set(true);
          return;
        }
        this.period.set(s.period);
        this.summary.set(s);
      },
      error: (err: unknown) => {
        if (freq !== this.frequency()) return;
        this.apiErrors.claim(err);
        this.notFound.set(true);
      },
    });
  }

  protected pickFrequency(freq: PayoutFrequency): void {
    if (freq === this.frequency()) return;
    this.frequency.set(freq);
    this.direction.set(0);
    this.period.set(periodContaining(freq, this.today));
    this.sync();
  }

  protected step(delta: number): void {
    if (delta > 0 && !this.canNext()) return;
    this.direction.set(delta > 0 ? 1 : -1);
    this.period.set(shiftPeriod(this.period(), delta));
    this.sync();
  }

  protected goCurrent(): void {
    this.direction.set(1);
    this.period.set(periodContaining(this.frequency(), this.today));
    this.sync();
  }

  private sync(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { freq: this.frequency(), periodo: this.period().key },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.load();
  }

  /**
   * A folha abre com o valor a repassar da linha, o mesmo do extrato. Back que não o manda: a
   * linha não soma o que veio de antes, então o total vem do extrato.
   */
  protected askMark(row: PeriodOwnerRow): void {
    if (row.amountDueCents != null) {
      this.opening.set(null);
      this.marking.set({
        ownerId: row.ownerId,
        ownerName: row.ownerName,
        period: row.period,
        totalCents: row.amountDueCents,
        pixKeyMasked: this.owners().find((o) => o.id === row.ownerId)?.pixKeyMasked ?? null,
      });
      return;
    }
    this.opening.set(row);
    this.periods.statement(row.ownerId, row.period.key).subscribe({
      next: (s) => {
        if (this.opening() !== row) return;
        this.opening.set(null);
        if (!this.present(s)) this.load(true);
      },
      error: (err: unknown) => {
        if (this.opening() !== row) return;
        this.opening.set(null);
        this.notifications.error(this.apiErrors.messageFor(err, 'Não foi possível abrir este repasse.'));
      },
    });
  }

  /**
   * Marcar foi recusado porque o repasse mudou: ele pode estar em outra página da lista, então
   * a folha espera o extrato do proprietário no dia em que o período começava.
   */
  protected rereadMark(open: PayoutToMark): void {
    const day = open.period.start;
    this.reloading.set(true);
    this.load(true);
    this.periods
      .periods(open.ownerId, HISTORY_LIMIT)
      .pipe(
        switchMap((rows) => {
          const now = rows.find((r) => r.period.start <= day && day <= r.period.end) ?? open;
          return this.periods.statement(open.ownerId, now.period.key);
        }),
      )
      .subscribe({
        next: (s) => {
          if (this.marking() !== open) return;
          this.reloading.set(false);
          this.present(s);
        },
        error: (err: unknown) => {
          if (this.marking() !== open) return;
          this.closeMark();
          this.notifications.error(
            this.apiErrors.messageFor(err, 'O repasse mudou e não deu para ler como ele ficou. Nada foi marcado.'),
          );
        },
      });
  }

  /** Mostra o repasse na folha de marcar; se não dá mais para marcar, fecha e diz o motivo. */
  private present(s: PeriodStatement): boolean {
    const blocked = cannotMark(s, this.today);
    this.marking.set(blocked ? null : s);
    if (blocked) this.notifications.warning(blocked);
    return !blocked;
  }

  protected closeMark(): void {
    this.marking.set(null);
    this.reloading.set(false);
  }

  /** "Mudar" na folha de marcar: ela sai e entra a de "Mudar datas" do mesmo repasse. */
  protected changeDates(row: PayoutToMark): void {
    this.closeMark();
    this.changing.set(row);
  }

  protected canMark(row: PeriodOwnerRow): boolean {
    return canMarkPeriod(row.period, this.today);
  }

  /** Marcado: a linha passa a Repassado e os totais do topo se refazem pelo back. */
  protected onMarked(): void {
    this.load(true);
  }

  protected money(cents: number): string {
    return formatBRL(cents);
  }
}

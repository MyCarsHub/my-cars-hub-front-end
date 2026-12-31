import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BackLink } from '../../../components/core/back-link/back-link';
import { PaintedCard, PaintedStats } from '../../../components/core/painted-card/painted-card';
import {
  SegmentedTabs,
  SegmentedTabsOption,
} from '../../../components/core/segmented-tabs/segmented-tabs';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { PayoutMarkFlow } from '../../../components/owner-payouts/payout-mark-flow';
import { PeriodStepper } from '../../../components/owner-payouts/period-stepper';
import { ApiErrorService } from '../../../services/api-error.service';
import { OwnerPayoutPeriodsService } from '../../../services/owner-payout-periods.service';
import { OwnersService } from '../../../services/owners.service';
import { recordRights } from '../../../services/record-rights';
import { UiNext } from '../../../services/ui-next.service';
import { formatBRL } from '../../../types/dashboard.types';
import { Owner, PayoutFrequency } from '../../../types/owner.types';
import {
  PayoutPeriodRef,
  PeriodOwnerRow,
  PeriodSummary,
} from '../../../types/owner-period.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { payoutState } from '../../../utils/owner-payout-now';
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

/**
 * Repasses por período: cada proprietário no ritmo dele (semanal, quinzenal ou mensal). Uma
 * aba por frequência em uso, o período com setas, o total a repassar pintado de verde e a
 * lista: quem falta repassar primeiro, com "Marcar como repassado" ali mesmo.
 * `?freq=WEEKLY&periodo=2026-12-07` guarda a vista (voltar do extrato cai no mesmo lugar).
 * No visual novo a página não existe: Proprietários é a única lista, e o endereço cai nela.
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
    PayoutMarkFlow,
    PeriodStepper,
    PayoutPeriodRowItem,
  ],
  templateUrl: './payout-periods.html',
})
export class PayoutPeriods implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly uiNext = inject(UiNext).on;
  protected readonly can = recordRights('PAYOUTS');

  protected readonly today = todayInBusinessTz();
  protected readonly owners = signal<Owner[]>([]);
  protected readonly ownersLoaded = signal(false);
  protected readonly frequency = signal<PayoutFrequency>('MONTHLY');
  protected readonly period = signal<PayoutPeriodRef>(periodContaining('MONTHLY', this.today));
  protected readonly summary = signal<PeriodSummary | null>(null);
  protected readonly error = signal<string | null>(null);
  private readonly flow = viewChild.required(PayoutMarkFlow);
  /** A leitura da lista em curso: a seguinte a cancela, para a velha não chegar por último. */
  private reading = Subscription.EMPTY;
  /** A última linha em que se tocou "Marcar". */
  private readonly opening = signal<PeriodOwnerRow | null>(null);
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
  /** Período aberto: os totais ainda mudam, mesmo de quem já foi repassado. */
  protected readonly openPeriod = computed(() => !canMarkPeriod(this.period(), this.today));
  protected readonly heroStats = computed(() => {
    const s = this.summary();
    if (!s) return [];
    const toPay = s.toPayCount ?? s.pendingCount;
    return [
      { label: toPay === 1 ? 'proprietário a pagar' : 'proprietários a pagar', value: String(toPay) },
      { label: `já repassado (${s.paidCount})`, value: formatBRL(s.paidAmountCents ?? s.paidCents) },
    ];
  });

  constructor() {
    effect(() => {
      if (this.uiNext()) this.goToOwners();
    });
  }

  /**
   * O mesmo período e ritmo na lista única; sem período pedido, o que falta repassar. Link com período
   * e sem frequência: vale a que tem mais proprietários, como nesta página.
   */
  private goToOwners(): void {
    const params = this.route.snapshot.queryParamMap;
    const periodo = params.get('periodo');
    const freq = params.get('freq');
    if (freq || !periodo) {
      this.openOwners(freq, periodo);
      return;
    }
    this.ownersService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (owners) => this.openOwners(defaultFrequency(frequencyTabs(owners)), periodo),
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.openOwners(null, periodo);
        },
      });
  }

  private openOwners(ritmo: string | null, periodo: string | null): void {
    void this.router.navigate(['/proprietarios'], {
      queryParams: {
        ritmo,
        periodo,
        status: periodo ? null : 'PENDING',
      },
      replaceUrl: true,
    });
  }

  ngOnInit(): void {
    if (this.uiNext()) return;
    this.destroyRef.onDestroy(() => this.reading.unsubscribe());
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
    this.flow().cancelOpening();
    this.error.set(null);
    this.notFound.set(false);
    this.reading.unsubscribe();
    this.reading = this.periods.summary(freq, key).subscribe({
      next: (s) => this.summary.set(s),
      error: (err: unknown) => {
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
    this.reading.unsubscribe();
    this.reading = this.periods.summary(freq, key).subscribe({
      next: (s) => {
        if (s.period?.key !== key) {
          this.notFound.set(true);
          return;
        }
        this.period.set(s.period);
        this.summary.set(s);
      },
      error: (err: unknown) => {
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

  protected askMark(row: PeriodOwnerRow): void {
    this.opening.set(row);
    this.flow().open({
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      period: row.period,
      totalCents: null,
      pixKeyMasked: null,
    });
  }

  /** A linha cujo extrato está sendo lido: o botão dela espera. */
  protected isOpening(row: PeriodOwnerRow): boolean {
    return this.opening() === row && this.flow().opening() !== null;
  }

  protected canMark(row: PeriodOwnerRow): boolean {
    const due = { ...row, end: row.period.end, totalCents: row.amountDueCents ?? row.totalCents };
    return this.can.change() && payoutState(due, this.today) !== 'open';
  }

  protected money(cents: number): string {
    return formatBRL(cents);
  }
}

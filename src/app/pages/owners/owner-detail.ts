import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BackLink } from '../../components/core/back-link/back-link';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { KvList } from '../../components/core/kv-list/kv-list';
import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { PageCard } from '../../components/core/page-card/page-card';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { Icon } from '../../components/core/icon/icon';
import { NotesPanel } from '../../components/notes/notes-panel';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { recordRights } from '../../services/record-rights';
import { ROUTE_ACCESS } from '../../services/route-access';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnersService } from '../../services/owners.service';
import { UiNext } from '../../services/ui-next.service';
import { formatBRL } from '../../types/dashboard.types';
import type { PeriodStatement } from '../../types/owner-period.types';
import { Owner, OwnerDetail as Detail, OwnerPayoutRow } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import {
  carCountLabel,
  documentLabel,
  feeKpi,
  feeLabel,
  fullDate,
  payoutFrequencyLabel,
  rentedNowLabel,
} from '../../utils/owners-view';
import { frequencyNoun, ownerFrequency, periodRange } from '../../utils/payout-periods';
import { breakdownChip } from '../../utils/period-breakdown';
import { addressLine } from '../../utils/owner-address';
import { OWNER_INVITE_PARAM } from '../../utils/owner-access-view';
import { formatPhoneDisplay } from '../../utils/phone-mask';
import { OwnerAccessCard } from './owner-access-card';
import { OwnerCars } from './owner-cars';
import { OwnerPayoutNow } from './owner-payout-now';
import { OwnerRemoveStored } from './owner-remove-stored';
import { OwnerStatementEmailCard } from './owner-statement-email-card';
import { OwnerPayoutHistory } from './payouts/owner-payout-history';

/** Detalhe do proprietário (canvas de 11/12): o que falta repassar, dados, carros e meses. */
@Component({
  selector: 'app-owner-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    BackLink,
    DetailActions,
    KpiCard,
    ListGroup,
    ListRow,
    KvList,
    AlertBanner,
    ConfirmDialog,
    OwnerAccessCard,
    OwnerCars,
    OwnerRemoveStored,
    OwnerStatementEmailCard,
    NotesPanel,
    OwnerPayoutHistory,
    OwnerPayoutNow,
    LoadFailed,
    DataListMenuItem,
    Icon,
    RouterLink,
    PageCard,
  ],
  templateUrl: './owner-detail.html',
})
export class OwnerDetail implements OnInit {
  protected readonly uiNext = inject(UiNext).on;
  private readonly ownersService = inject(OwnersService);
  private readonly periodsService = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly destroyRef = inject(DestroyRef);
  /** A releitura do histórico em curso: a seguinte a cancela, para a velha não chegar por último. */
  private rereading = Subscription.EMPTY;

  protected readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  protected readonly today = todayInBusinessTz();
  /** Link antigo `?convidar=1`: o cartão de acesso rola até ele e foca "Convidar em Membros". */
  protected readonly autoInvite =
    this.route.snapshot.queryParamMap.get(OWNER_INVITE_PARAM) === '1';

  protected readonly detail = signal<Detail | null>(null);
  /** Os meses do proprietário (`/v1/owners/{id}/payouts`), do mais novo, cada um com os períodos. */
  protected readonly history = signal<OwnerPayoutRow[]>([]);
  protected readonly loading = signal(true);
  /** O repasse em foco no visual novo: a ação principal e as datas são dele. */
  protected readonly payout = viewChild(OwnerPayoutNow);
  protected readonly removeStored = viewChild(OwnerRemoveStored);
  private readonly statement = signal<PeriodStatement | null>(null);
  /** O que cada carro rendeu no período em foco. */
  protected readonly carAmounts = computed(
    () => new Map((this.statement()?.cars ?? []).map((c) => [c.vehicleId, c.totalCents])),
  );
  protected readonly error = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly deleting = signal(false);

  /** O período de hoje, como o back o mandou (sem conta na tela). */
  protected readonly current = computed(() => {
    const rows = this.history();
    const month = rows.find((r) => r.month === this.today.slice(0, 7)) ?? rows[0];
    const periods = month?.periods ?? [];
    return periods.find((p) => p.start <= this.today && this.today <= p.end) ?? periods.at(-1) ?? null;
  });
  /** "Repasse desta semana", "desta quinzena" ou "deste mês", pela frequência do proprietário. */
  protected readonly currentLabel = computed(() => {
    const o = this.detail()?.owner;
    const noun = frequencyNoun(o ? ownerFrequency(o) : 'MONTHLY');
    return noun === 'mês' ? 'Repasse deste mês' : `Repasse desta ${noun}`;
  });
  /** Cartões do topo (canvas de 14/12): o período corrente, os carros, o último repasse e a taxa. */
  protected readonly monthValue = computed(() => this.money(this.current()?.paidAmountCents ?? this.current()?.totalCents));
  protected readonly monthDetail = computed(() => {
    const p = this.current();
    if (!p) return 'nenhum período ainda';
    const label = breakdownChip(p, this.today).label;
    return `${label.charAt(0).toLowerCase()}${label.slice(1)} · ${periodRange(p)}`;
  });
  /** O último período repassado (o valor do Pix), com o dia do Pix. */
  protected readonly lastPaid = computed(() => {
    const paid = this.history()
      .flatMap((r) => r.periods ?? [])
      .filter((p) => p.status === 'PAID' && !p.paidInStart && !!p.paidOn)
      .sort((a, b) => b.end.localeCompare(a.end))[0];
    return paid
      ? { value: this.money(paid.paidAmountCents ?? paid.totalCents), detail: `Pix em ${fullDate(paid.paidOn)}` }
      : { value: '—', detail: 'nenhum repasse realizado' };
  });
  protected readonly rentedNow = computed(() =>
    rentedNowLabel((this.detail()?.vehicles ?? []).map((v) => v.status)),
  );
  protected readonly fee = computed(() => {
    const o = this.detail()?.owner;
    return feeKpi(o?.feeType ?? null, o?.feeValue ?? null, o?.payoutFrequency);
  });
  protected readonly subtitle = computed(() => {
    const d = this.detail();
    if (!d) return '';
    const cars = carCountLabel(d.vehicles.length);
    return `${cars}${this.uiNext() ? ',' : ' ·'} cadastrado em ${fullDate(d.owner.createdDate)}`;
  });
  protected readonly can = recordRights('PAYOUTS');
  protected readonly editLink = computed(() =>
    this.can.change() ? ['/proprietarios', this.detail()?.owner.id ?? this.id, 'editar'] : null,
  );
  /** O acesso do proprietário é um convite, e os convites moram em Membros. */
  private readonly access = inject(AccessService);
  protected readonly invites = computed(() => this.access.admits(ROUTE_ACCESS.settings));

  protected readonly deleteReason = computed(() =>
    this.can.remove() && (this.detail()?.vehicles.length ?? 0) > 0 ? 'Tire os carros deste proprietário antes de excluir.' : null,
  );

  protected onStatement(s: PeriodStatement | null): void {
    this.statement.set(s);
  }

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      detail: this.ownersService.get(this.id),
      history: this.periodsService.history(this.id),
    }).subscribe({
      next: ({ detail, history }) => {
        this.detail.set(detail);
        this.history.set(history);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o proprietário.'));
      },
    });
  }

  /** Repassado, datas mudadas ou mudou desde quando um carro conta: os totais dos períodos vêm de novo do back. */
  protected reloadHistory(): void {
    this.rereading.unsubscribe();
    this.rereading = this.periodsService
      .history(this.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (history) => this.history.set(history),
        error: (err: unknown) =>
          this.notifications.error(
            this.apiErrors.messageFor(err, 'Foi salvo, mas os totais não atualizaram. Recarregue a página.'),
          ),
      });
  }

  /** O cadastro como ficou depois de "Remover"; os carros são os mesmos. */
  protected stored(owner: Owner): void {
    this.detail.update((d) => (d ? { ...d, owner } : d));
  }

  protected confirmDelete(): void {
    this.deleting.set(true);
    this.ownersService.remove(this.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.confirming.set(false);
        this.notifications.success('Proprietário excluído.');
        void this.router.navigate(['/proprietarios']);
      },
      error: (err: unknown) => {
        this.deleting.set(false);
        this.confirming.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível excluir o proprietário.'));
      },
    });
  }

  /** O convite já abriu (ou o cartão já está à vista): a URL volta a ser a do detalhe. */
  protected clearInviteParam(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [OWNER_INVITE_PARAM]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected money(cents: number | null | undefined): string {
    return formatBRL(cents ?? 0);
  }

  protected readonly documentLabel = documentLabel;
  protected readonly feeLabel = feeLabel;
  protected readonly frequencyLabel = payoutFrequencyLabel;
  protected readonly fullDate = fullDate;
  protected readonly phone = formatPhoneDisplay;
  protected readonly address = computed(() => {
    const line = addressLine(this.detail()?.owner.address);
    return this.uiNext() ? (line?.replaceAll(' · ', ', ') ?? null) : line;
  });
}

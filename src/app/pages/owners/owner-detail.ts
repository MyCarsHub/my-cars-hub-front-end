import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { forkJoin } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BackLink } from '../../components/core/back-link/back-link';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { KvList } from '../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { NotesPanel } from '../../components/notes/notes-panel';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnersService } from '../../services/owners.service';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerDetail as Detail, OwnerVehicle } from '../../types/owner.types';
import { PeriodOwnerRow } from '../../types/owner-period.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import {
  carCountLabel,
  documentLabel,
  feeKpi,
  feeLabel,
  fullDate,
  paidLast12,
  payoutFrequencyLabel,
  rentedNowLabel,
} from '../../utils/owners-view';
import { frequencyNoun, ownerFrequency, periodChip, periodRange, periodTitle } from '../../utils/payout-periods';
import { addressLine } from '../../utils/owner-address';
import { OWNER_INVITE_PARAM } from '../../utils/owner-access-view';
import { formatPhoneDisplay } from '../../utils/phone-mask';
import { vehicleStatusMeta } from '../../utils/status-maps';
import { StatusChipTone } from '../../components/core/status-chip/status-chip';
import { OwnerAccessCard } from './owner-access-card';
import { OwnerStatementEmailCard } from './owner-statement-email-card';

const VEHICLE_TONE: Record<string, StatusChipTone> = {
  AVAILABLE: 'green',
  RENTED: 'blue',
  MAINTENANCE: 'amber',
};

/** Detalhe do proprietário (canvas de 11/12): o que falta repassar, dados, carros e meses. */
@Component({
  selector: 'app-owner-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DefaultPageLayout,
    BackLink,
    DetailActions,
    KpiCard,
    StatusChip,
    ListGroup,
    ListRow,
    ListChevron,
    KvList,
    AlertBanner,
    ConfirmDialog,
    OwnerAccessCard,
    OwnerStatementEmailCard,
    NotesPanel,
  ],
  templateUrl: './owner-detail.html',
})
export class OwnerDetail implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly periodsService = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  private readonly today = todayInBusinessTz();
  /** Link antigo `?convidar=1`: o cartão de acesso rola até ele e foca "Convidar em Membros". */
  protected readonly autoInvite =
    this.route.snapshot.queryParamMap.get(OWNER_INVITE_PARAM) === '1';

  protected readonly detail = signal<Detail | null>(null);
  /** Os períodos do proprietário (semana, quinzena ou mês, a frequência dele), do mais novo. */
  protected readonly history = signal<PeriodOwnerRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly deleting = signal(false);

  protected readonly current = computed(
    () =>
      this.history().find((r) => r.period.start <= this.today && this.today <= r.period.end) ??
      this.history()[0] ??
      null,
  );
  /** "Repasse desta semana", "desta quinzena" ou "deste mês", pela frequência do proprietário. */
  protected readonly currentLabel = computed(() => {
    const o = this.detail()?.owner;
    const noun = frequencyNoun(o ? ownerFrequency(o) : 'MONTHLY');
    return noun === 'mês' ? 'Repasse deste mês' : `Repasse desta ${noun}`;
  });
  /** Cartões do topo (canvas de 14/12): o período corrente, os carros, os 12 meses e a taxa. */
  protected readonly monthValue = computed(() => this.money(this.current()?.totalCents));
  protected readonly monthDetail = computed(() => {
    const r = this.current();
    if (!r) return 'a repassar';
    return `${r.status === 'PAID' ? 'repassado' : 'a repassar'} · ${periodRange(r.period)}`;
  });
  protected readonly rentedNow = computed(() =>
    rentedNowLabel((this.detail()?.vehicles ?? []).map((v) => v.status)),
  );
  /** Soma dos períodos repassados nos últimos 12 meses. */
  protected readonly paid12 = computed(() => paidLast12(this.history(), this.today));
  protected readonly fee = computed(() => {
    const o = this.detail()?.owner;
    return feeKpi(o?.feeType ?? null, o?.feeValue ?? null, o?.payoutFrequency);
  });
  protected readonly periods = computed(() =>
    [...this.history()].sort((a, b) => b.period.start.localeCompare(a.period.start)),
  );
  protected readonly subtitle = computed(() => {
    const d = this.detail();
    if (!d) return '';
    return `${carCountLabel(d.vehicles.length)} · cadastrado em ${fullDate(d.owner.createdDate)}`;
  });
  protected readonly deleteReason = computed(() =>
    (this.detail()?.vehicles.length ?? 0) > 0 ? 'Tire os carros deste proprietário antes de excluir.' : null,
  );

  ngOnInit(): void {
    forkJoin({
      detail: this.ownersService.get(this.id),
      history: this.periodsService.periods(this.id, 52),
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

  protected vehicleLine(v: OwnerVehicle): string {
    return [[v.brand, v.model].filter(Boolean).join(' '), v.yearModel].filter(Boolean).join(' · ');
  }

  protected vehicleChip(v: OwnerVehicle): { tone: StatusChipTone; label: string } {
    return { tone: VEHICLE_TONE[v.status ?? ''] ?? 'neutral', label: vehicleStatusMeta(v.status).label };
  }

  protected periodLine(r: PeriodOwnerRow): string {
    if (r.status === 'PAID' && r.paidOn) return `Pix em ${fullDate(r.paidOn)}`;
    if (r.status === 'PAID' && r.markedAt) return `marcado em ${fullDate(r.markedAt)}`;
    return carCountLabel(r.carCount);
  }

  protected readonly periodTitle = periodTitle;
  protected readonly periodChip = periodChip;
  protected readonly documentLabel = documentLabel;
  protected readonly feeLabel = feeLabel;
  protected readonly frequencyLabel = payoutFrequencyLabel;
  protected readonly fullDate = fullDate;
  protected readonly phone = formatPhoneDisplay;
  protected readonly address = addressLine;
}

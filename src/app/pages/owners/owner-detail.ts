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
import { OwnersService } from '../../services/owners.service';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerDetail as Detail, OwnerPayoutRow, OwnerVehicle } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { monthTitle, shiftMonth } from '../../utils/expenses-view';
import {
  carCountLabel,
  documentLabel,
  feeKpi,
  feeLabel,
  fullDate,
  monthWord,
  paidLast12,
  payoutFrequencyLabel,
  payoutChip,
  rentedNowLabel,
} from '../../utils/owners-view';
import { addressLine } from '../../utils/owner-address';
import { OWNER_INVITE_PARAM } from '../../utils/owner-access-view';
import { formatPhoneDisplay } from '../../utils/phone-mask';
import { vehicleStatusMeta } from '../../utils/status-maps';
import { StatusChipTone } from '../../components/core/status-chip/status-chip';
import { OwnerAccessCard } from './owner-access-card';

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
    NotesPanel,
  ],
  templateUrl: './owner-detail.html',
})
export class OwnerDetail implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  /** Link antigo `?convidar=1`: o cartão de acesso rola até ele e foca "Convidar em Membros". */
  protected readonly autoInvite =
    this.route.snapshot.queryParamMap.get(OWNER_INVITE_PARAM) === '1';
  protected readonly currentMonth = todayInBusinessTz().slice(0, 7);
  protected readonly monthLower = monthWord(this.currentMonth);

  protected readonly detail = signal<Detail | null>(null);
  protected readonly history = signal<OwnerPayoutRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly confirming = signal(false);
  protected readonly deleting = signal(false);

  protected readonly thisMonth = computed(
    () => this.history().find((r) => r.month === this.currentMonth) ?? null,
  );
  /** Cartões do topo (canvas de 14/12): o mês, os carros, os 12 meses e a taxa. */
  protected readonly monthValue = computed(() => this.money(this.thisMonth()?.totalCents));
  protected readonly monthDetail = computed(() =>
    this.thisMonth()?.status === 'PAID'
      ? `repassado em ${this.monthLower}`
      : `a repassar em ${this.monthLower}`,
  );
  protected readonly rentedNow = computed(() =>
    rentedNowLabel((this.detail()?.vehicles ?? []).map((v) => v.status)),
  );
  /** Soma dos meses repassados do histórico (o mês corrente e os 11 anteriores). */
  protected readonly paid12 = computed(() =>
    paidLast12(this.history(), this.currentMonth, shiftMonth(this.currentMonth, -11)),
  );
  protected readonly fee = computed(() => {
    const o = this.detail()?.owner;
    return feeKpi(o?.feeType ?? null, o?.feeValue ?? null, o?.payoutFrequency);
  });
  protected readonly months = computed(() =>
    [...this.history()].sort((a, b) => b.month.localeCompare(a.month)),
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
    forkJoin({ detail: this.ownersService.get(this.id), history: this.ownersService.history(this.id) }).subscribe({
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

  protected monthLine(r: OwnerPayoutRow): string {
    return r.status === 'PAID' && r.paidAt ? `Pix em ${fullDate(r.paidAt)}` : carCountLabel(r.carCount);
  }

  protected readonly monthTitle = monthTitle;
  protected readonly documentLabel = documentLabel;
  protected readonly feeLabel = feeLabel;
  protected readonly frequencyLabel = payoutFrequencyLabel;
  protected readonly fullDate = fullDate;
  protected readonly payoutChip = payoutChip;
  protected readonly phone = formatPhoneDisplay;
  protected readonly address = addressLine;
}

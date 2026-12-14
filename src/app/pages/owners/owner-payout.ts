import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BackLink } from '../../components/core/back-link/back-link';
import { KvList } from '../../components/core/kv-list/kv-list';
import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { formatBRL } from '../../types/dashboard.types';
import { CarPayout, OwnerPayoutMonth } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { monthTitle, shiftMonth } from '../../utils/expenses-view';
import {
  carCountLabel,
  feeLine,
  fineLine,
  fullDate,
  monthWord,
  paymentsLabel,
  payoutChip,
  payoutFeeDetail,
  payoutTotals,
  rentDetail,
  shortDate,
} from '../../utils/owners-view';

/**
 * Repasse do mês de um proprietário (canvas de 11/12): total pintado, a conta de cada carro
 * e "Marcar como repassado". O Pix é feito fora do MyCarsHub; aqui só fica o registro.
 */
@Component({
  selector: 'app-owner-payout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    DefaultPageLayout,
    BackLink,
    KpiCard,
    StatusChip,
    ListGroup,
    ListRow,
    KvList,
    AlertBanner,
  ],
  templateUrl: './owner-payout.html',
})
export class OwnerPayout implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly ownerId = this.route.snapshot.paramMap.get('id') ?? '';
  private readonly currentMonth = todayInBusinessTz().slice(0, 7);
  protected readonly monthOptions = Array.from({ length: 12 }, (_, i) => {
    const key = shiftMonth(this.currentMonth, -i);
    return { value: key, label: monthTitle(key) };
  });

  protected readonly month = signal(this.initialMonth());
  protected readonly payout = signal<OwnerPayoutMonth | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  protected readonly monthLower = computed(() => monthWord(this.month()));
  protected readonly subtitle = computed(() => {
    const p = this.payout();
    if (!p) return '';
    return [p.ownerName, p.documentMasked ? `CPF ${p.documentMasked}` : null, carCountLabel(p.cars.length)]
      .filter(Boolean)
      .join(' · ');
  });

  /** Totais do mês somados dos carros, para os quatro cartões do topo (canvas de 14/12). */
  protected readonly totals = computed(() => payoutTotals(this.payout()?.cars ?? []));
  protected readonly carsLabel = computed(() =>
    carCountLabel(this.payout()?.cars.length ?? 0).replace('Nenhum carro', '0 carros'),
  );
  protected readonly finesDetail = computed(() => {
    const fines = this.totals().finesCents;
    return fines > 0 ? `${this.money(fines)} em multas` : 'sem multas do proprietário';
  });

  ngOnInit(): void {
    this.load();
  }

  private initialMonth(): string {
    const asked = this.route.snapshot.queryParamMap.get('mes');
    return asked && /^\d{4}-\d{2}$/.test(asked) ? asked : this.currentMonth;
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    const month = this.month();
    this.ownersService.month(this.ownerId, month).subscribe({
      next: (p) => {
        if (month !== this.month()) return;
        this.payout.set(p);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o repasse.'));
      },
    });
  }

  protected pickMonth(month: string): void {
    this.month.set(month);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { mes: month },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.load();
  }

  protected mark(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.ownersService.mark(this.ownerId, this.month()).subscribe({
      next: (p) => {
        this.busy.set(false);
        this.payout.set(p);
        this.notifications.success('Repasse marcado como feito.');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível marcar o repasse.'));
      },
    });
  }

  protected undo(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    this.ownersService.unmark(this.ownerId, this.month()).subscribe({
      next: () => {
        this.busy.set(false);
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível desfazer.'));
      },
    });
  }

  protected money(cents: number | null | undefined): string {
    return formatBRL(cents ?? 0);
  }

  protected carTitle(c: CarPayout): string {
    return [c.brand, c.model].filter(Boolean).join(' ') || 'Veículo';
  }

  protected readonly payoutChip = payoutChip;
  protected readonly rentDetail = rentDetail;
  protected readonly paymentsLabel = paymentsLabel;
  protected readonly payoutFeeDetail = payoutFeeDetail;
  protected readonly feeLine = feeLine;
  protected readonly fineLine = fineLine;
  protected readonly shortDate = shortDate;
  protected readonly fullDate = fullDate;
}

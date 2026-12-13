import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { PageCard } from '../../components/core/page-card/page-card';
import { PaintedCard } from '../../components/core/painted-card/painted-card';
import {
  SegmentedTabs,
  SegmentedTabsOption,
} from '../../components/core/segmented-tabs/segmented-tabs';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { formatBRL } from '../../types/dashboard.types';
import { Owner, OwnerPayoutRow, OwnerPayoutSummary } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { monthTitle, shiftMonth } from '../../utils/expenses-view';
import {
  OwnerRow,
  PayoutFilter,
  carCountLabel,
  documentLabel,
  filterOwners,
  initials,
  mergeOwners,
  monthWord,
  payoutChip,
} from '../../utils/owners-view';

type Tab = 'proprietarios' | 'repasses';
type Sort = 'recent' | 'name';

/**
 * Proprietários (canvas de 11/12): donos dos carros que a locadora administra. A aba
 * Proprietários copia a lista de Veículos; a aba Repasses mostra o mês de todos.
 */
@Component({
  selector: 'app-owners-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    PaintedCard,
    SegmentedTabs,
    StatusChip,
    ActionsMenu,
    ConfirmDialog,
    AlertBanner,
    ListGroup,
    ListRow,
    ListChevron,
  ],
  templateUrl: './owners-list.html',
})
export class OwnersList implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly currentMonth = todayInBusinessTz().slice(0, 7);
  protected readonly tabOptions: readonly SegmentedTabsOption<Tab>[] = [
    { value: 'proprietarios', label: 'Proprietários' },
    { value: 'repasses', label: 'Repasses' },
  ];
  /** O mês corrente e os 11 anteriores, como o seletor do canvas. */
  protected readonly monthOptions = Array.from({ length: 12 }, (_, i) => {
    const key = shiftMonth(this.currentMonth, -i);
    return { value: key, label: monthTitle(key) };
  });

  protected readonly tab = signal<Tab>(
    this.route.snapshot.queryParamMap.get('aba') === 'repasses' ? 'repasses' : 'proprietarios',
  );
  protected readonly owners = signal<Owner[]>([]);
  protected readonly current = signal<OwnerPayoutSummary | null>(null);
  protected readonly payoutMonth = signal(this.currentMonth);
  protected readonly monthSummary = signal<OwnerPayoutSummary | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly status = signal<PayoutFilter>('ALL');
  protected readonly sort = signal<Sort>('recent');
  protected readonly deleting = signal<Owner | null>(null);
  protected readonly deletingBusy = signal(false);

  protected readonly monthLower = computed(() => monthWord(this.currentMonth));
  protected readonly rows = computed<OwnerRow[]>(() => {
    const rows = filterOwners(mergeOwners(this.owners(), this.current()), this.query(), this.status());
    return this.sort() === 'name'
      ? [...rows].sort((a, b) => a.owner.fullName.localeCompare(b.owner.fullName, 'pt-BR'))
      : [...rows].sort((a, b) => (b.owner.createdDate ?? '').localeCompare(a.owner.createdDate ?? ''));
  });
  protected readonly totalCars = computed(() =>
    this.owners().reduce((sum, o) => sum + o.vehicleCount, 0),
  );
  protected readonly countLine = computed(() => {
    const n = this.owners().length;
    return `${n} ${n === 1 ? 'proprietário' : 'proprietários'} · ${carCountLabel(this.totalCars()).replace('Nenhum carro', '0 carros')}`;
  });
  protected readonly payoutMonthLower = computed(() => monthWord(this.payoutMonth()));
  protected readonly payoutRows = computed<OwnerPayoutRow[]>(() => this.monthSummary()?.owners ?? []);

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      owners: this.ownersService.list(),
      summary: this.ownersService.summary(this.currentMonth),
    }).subscribe({
      next: ({ owners, summary }) => {
        this.owners.set(owners);
        this.current.set(summary);
        if (this.payoutMonth() === this.currentMonth) this.monthSummary.set(summary);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os proprietários.'));
      },
    });
  }

  protected selectTab(tab: Tab): void {
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { aba: tab === 'repasses' ? 'repasses' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected pickMonth(month: string): void {
    this.payoutMonth.set(month);
    if (month === this.currentMonth && this.current()) {
      this.monthSummary.set(this.current());
      return;
    }
    this.monthSummary.set(null);
    this.ownersService.summary(month).subscribe({
      next: (s) => {
        if (month === this.payoutMonth()) this.monthSummary.set(s);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os repasses.'));
      },
    });
  }

  protected money(cents: number | null | undefined): string {
    return formatBRL(cents ?? 0);
  }

  protected readonly initials = initials;
  protected readonly documentLabel = documentLabel;
  protected readonly carCountLabel = carCountLabel;
  protected readonly payoutChip = payoutChip;

  protected askDelete(o: Owner): void {
    this.deleting.set(o);
  }

  protected cancelDelete(): void {
    if (!this.deletingBusy()) this.deleting.set(null);
  }

  protected confirmDelete(): void {
    const o = this.deleting();
    if (!o) return;
    this.deletingBusy.set(true);
    this.ownersService.remove(o.id).subscribe({
      next: () => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.notifications.success('Proprietário excluído.');
        this.load();
      },
      error: (err: unknown) => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível excluir o proprietário.'));
      },
    });
  }
}

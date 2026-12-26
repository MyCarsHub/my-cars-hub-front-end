import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { LayoutStore } from '../../components/core/layouts/layout.store';
import { PageCard } from '../../components/core/page-card/page-card';
import { DockCreate } from '../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnersService } from '../../services/owners.service';
import { recordRights } from '../../services/record-rights';
import { UiNext } from '../../services/ui-next.service';
import { Owner, OwnerPayoutSummary } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { monthTitle, shiftMonth } from '../../utils/expenses-view';
import {
  OwnerRow,
  PayoutFilter,
  carCountLabel,
  filterOwners,
  mergeOwners,
  monthWord,
} from '../../utils/owners-view';
import { OwnerCard } from './owner-card';
import { OwnersOverview } from './owners-overview';
import { OwnersKpis } from './owners-kpis';
import { OwnersTable } from './owners-table';

const FILTERS: readonly PayoutFilter[] = ['ALL', 'PENDING', 'PAID', 'INCOMPLETE'];

/** Falta repassar, repassado, sem repasse ou sem linha no mês. */
function payoutRank(r: OwnerRow): number {
  if (r.payout?.status === 'PENDING' || r.payout?.status === 'PARTIAL') return 0;
  return r.payout?.status === 'PAID' ? 1 : 2;
}

/**
 * Proprietários, página única (canvas de 14/12): mês no topo, os quatro números do mês e o
 * cartão Lista com busca e Situação, no molde de Membros. Tocar num número filtra a lista.
 * No visual novo a página é outra (`OwnersOverview`), que carrega o que é dela.
 * A antiga aba Repasses (`?aba=repasses`) cai aqui mesmo: a página já mostra o mês de todos.
 */
@Component({
  selector: 'app-owners-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    AlertBanner,
    OwnersOverview,
    OwnersKpis,
    OwnerCard,
    OwnersTable,
    DockCreate,
  ],
  templateUrl: './owners-list.html',
})
export class OwnersList {
  private readonly ownersService = inject(OwnersService);
  private readonly periodsService = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly ui = inject(UiNext);
  protected readonly can = recordRights('PAYOUTS');
  protected readonly isMobile = inject(LayoutStore).isMobile;

  private readonly today = todayInBusinessTz();
  protected readonly currentMonth = this.today.slice(0, 7);
  /** O mês corrente e os 11 anteriores, como o seletor do canvas. */
  protected readonly monthOptions = Array.from({ length: 12 }, (_, i) => {
    const key = shiftMonth(this.currentMonth, -i);
    return { value: key, label: monthTitle(key) };
  });
  protected readonly filterOptions: readonly { value: PayoutFilter; label: string }[] = [
    { value: 'ALL', label: 'Todos' },
    { value: 'PENDING', label: 'Falta repassar' },
    { value: 'PAID', label: 'Repassado' },
    { value: 'INCOMPLETE', label: 'Cadastro incompleto' },
  ];

  protected readonly owners = signal<Owner[]>([]);
  protected readonly loaded = signal(false);
  protected readonly month = signal(this.currentMonth);
  protected readonly summary = signal<OwnerPayoutSummary | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly status = signal<PayoutFilter>('ALL');
  protected readonly deleting = signal<Owner | null>(null);
  protected readonly deletingBusy = signal(false);

  protected readonly monthLower = computed(() => monthWord(this.month()));
  /** O resumo do mês escolhido falhou: os números saem do esqueleto e o erro aparece. */
  protected readonly summaryFailed = signal(false);
  /** Um mês novo carregando: a lista mostra o esqueleto, não "Nenhum resultado". */
  protected readonly monthLoading = computed(
    () => this.loaded() && this.summary() === null && !this.summaryFailed(),
  );
  /** A ordem da antiga aba Repasses: quem falta repassar primeiro, depois pelo nome. */
  protected readonly rows = computed<OwnerRow[]>(() =>
    filterOwners(mergeOwners(this.owners(), this.summary()), this.query(), this.status()).sort(
      (a, b) =>
        payoutRank(a) - payoutRank(b) ||
        a.owner.fullName.localeCompare(b.owner.fullName, 'pt-BR'),
    ),
  );
  protected readonly totalCars = computed(() =>
    this.owners().reduce((sum, o) => sum + o.vehicleCount, 0),
  );
  protected readonly incompleteCount = computed(
    () => this.owners().filter((o) => !o.complete).length,
  );
  protected readonly anyFilter = computed(() => this.query().trim() !== '' || this.status() !== 'ALL');
  protected readonly resultsText = computed(() => {
    if (this.anyFilter()) {
      const n = this.rows().length;
      return n === 1 ? '1 proprietário encontrado' : `${n} proprietários encontrados`;
    }
    const n = this.owners().length;
    const cars = carCountLabel(this.totalCars()).replace('Nenhum carro', '0 carros');
    return `${n} ${n === 1 ? 'proprietário' : 'proprietários'} · ${cars}`;
  });

  private started = false;

  constructor() {
    // Num efeito, e não uma vez ao abrir: o visual novo pode ser desligado com a página aberta.
    effect(() => {
      if (this.ui.on() || this.started) return;
      this.started = true;
      untracked(() => {
        this.dropOldTab();
        this.load();
      });
    });
  }

  /** Links antigos da aba Repasses (`?aba=repasses`): a página única já é ela; limpa o URL. */
  private dropOldTab(): void {
    if (!this.route.snapshot.queryParamMap.has('aba')) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { aba: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.summaryFailed.set(false);
    const month = this.month();
    this.ownersService
      .list()
      .pipe(
        switchMap((owners) => {
          this.owners.set(owners);
          return this.periodsService.month(month);
        }),
      )
      .subscribe({
        next: (summary) => {
          if (month === this.month()) this.summary.set(summary);
          this.loaded.set(true);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          if (month === this.month()) this.summaryFailed.set(true);
          this.error.set(
            this.apiErrors.messageFor(err, 'Não foi possível carregar os proprietários.'),
          );
        },
      });
  }

  protected pickMonth(event: Event): void {
    const month = (event.target as HTMLSelectElement).value;
    this.month.set(month);
    this.summary.set(null);
    this.summaryFailed.set(false);
    this.error.set(null);
    this.periodsService.month(month).subscribe({
      next: (s) => {
        if (month === this.month()) this.summary.set(s);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        if (month !== this.month()) return;
        this.summaryFailed.set(true);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os repasses.'));
      },
    });
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected onStatus(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as PayoutFilter;
    this.status.set(FILTERS.includes(value) ? value : 'ALL');
  }

  /** Tocar num número do topo filtra a lista pela situação dele. */
  protected pickKpi(filter: PayoutFilter): void {
    this.status.set(filter);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.status.set('ALL');
  }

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

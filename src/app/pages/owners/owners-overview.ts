import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Observable, Subscription, map } from 'rxjs';

import { Button } from '../../components/core/button/button';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { Initials } from '../../components/core/initials/initials';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { ListCreate } from '../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { tabsWithCounts } from '../../components/lists/list-tabs';
import {
  ListFilterLabel,
  ListFilterSelect,
  ListPeriod,
  ListSummary,
  ListToolbar,
} from '../../components/lists/list-toolbar/list-toolbar';
import { ListUrl } from '../../components/lists/list-url';
import { PayoutMarkFlow } from '../../components/owner-payouts/payout-mark-flow';
import { PeriodStepper } from '../../components/owner-payouts/period-stepper';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { OwnersService } from '../../services/owners.service';
import { recordRights } from '../../services/record-rights';
import { OwnersPayoutsDue } from './owners-payouts-due';
import type { PayoutPeriodRef } from '../../types/owner-period.types';
import type { Owner } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import {
  OWNERS_TABS,
  type OverviewRow,
  type OwnersPage,
  type OwnersRhythm,
  type OwnersTab,
  RHYTHM_OPTIONS,
  inTab,
  monthPage,
  overviewKpis,
  overviewRows,
  payoutOf,
  periodOptions,
  periodPage,
  shownRows,
} from '../../utils/owners-overview';
import { carCountLabel, feeLabel, payoutFrequencyLabel } from '../../utils/owners-view';
import {
  hasNextPeriod,
  periodContaining,
  periodFromKey,
  shiftPeriod,
} from '../../utils/payout-periods';

/** `yyyy-MM` ou `yyyy-MM-dd`: outro texto no endereço não vai para a API. */
const PERIOD_KEY = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

/**
 * Proprietários no visual novo: a única lista de donos e repasses. O mês de todos (ou, em Filtros,
 * a semana, a quinzena ou o mês de quem repassa assim), os quatro cartões, as abas e as linhas. O
 * repasse que já dá para fazer é marcado aqui mesmo. A antiga página de Repasses cai nesta.
 */
@Component({
  selector: 'app-owners-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    ConfirmDialog,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    DefaultPageLayout,
    Initials,
    ListCreate,
    ListFilterLabel,
    ListFilterSelect,
    ListKpiCards,
    ListPeriod,
    ListSummary,
    ListToolbar,
    OwnersPayoutsDue,
    PayoutMarkFlow,
    PeriodStepper,
    RouterLink,
    StatusChip,
  ],
  templateUrl: './owners-overview.html',
})
export class OwnersOverview implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly periods = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly url = new ListUrl();
  protected readonly flow = viewChild.required(PayoutMarkFlow);

  protected readonly can = recordRights('PAYOUTS');
  private readonly today = todayInBusinessTz();
  protected readonly rhythmOptions = RHYTHM_OPTIONS;
  protected readonly noun = ['proprietário', 'proprietários'] as const;

  protected readonly owners = signal<Owner[] | null>(null);
  protected readonly query = signal('');
  protected readonly tab = signal<OwnersTab>('');
  protected readonly rhythm = signal<OwnersRhythm>('');
  protected readonly period = signal<PayoutPeriodRef>(periodContaining('MONTHLY', this.today));
  protected readonly direction = signal(0);
  private readonly page = signal<OwnersPage | null>(null);
  /** O período anterior, só com o de hoje na tela: o repasse que fechou e falta marcar. */
  private readonly before = signal<OwnersPage | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly loading = computed(
    () => (this.owners() === null || this.page() === null) && this.error() === null,
  );

  private readonly currentPeriod = computed(() =>
    periodContaining(this.period().frequency, this.today),
  );
  private readonly isCurrent = computed(() => this.period().key === this.currentPeriod().key);
  protected readonly canNext = computed(() => hasNextPeriod(this.period(), this.today));
  protected readonly periodOptions = computed(() => periodOptions(this.period(), this.today));

  private readonly all = computed(() =>
    overviewRows(
      this.owners() ?? [],
      this.rhythm(),
      this.period().start.slice(0, 7),
      this.page(),
      this.before(),
    ),
  );
  protected readonly rows = computed(() => shownRows(this.all(), this.query(), this.tab()));
  protected readonly kpis = computed(() =>
    overviewKpis(this.owners() ?? [], this.rhythm(), this.page(), this.period(), this.isCurrent()),
  );
  protected readonly tabs = computed(() =>
    tabsWithCounts(
      OWNERS_TABS,
      (tab) => (this.page() ? this.all().filter((r) => inTab(r, tab)).length : null),
      !this.query().trim(),
    ),
  );
  protected readonly filtered = computed(
    () => this.query().trim() !== '' || this.tab() !== '' || this.rhythm() !== '',
  );
  /** "1 proprietário, 2 carros", no pé da lista. */
  protected readonly footer = computed(() => {
    const cars = this.rows().reduce((sum, r) => sum + r.owner.vehicleCount, 0);
    const n = this.rows().length;
    return `${n} ${this.noun[n === 1 ? 0 : 1]}, ${carCountLabel(cars).toLowerCase()}`;
  });

  protected readonly columns: readonly DataListColumn<OverviewRow>[] = [
    { key: 'name', header: 'Proprietário', value: (r) => r.owner.fullName, primary: true },
    {
      key: 'cars',
      header: 'Carros',
      value: (r) => carCountLabel(r.owner.vehicleCount),
      card: 'below',
      nowrap: true,
    },
    {
      key: 'rhythm',
      header: 'Repasse',
      value: (r) => payoutFrequencyLabel(r.owner.payoutFrequency),
      card: 'none',
      optional: true,
    },
    {
      key: 'fee',
      header: 'Taxa',
      value: (r) => feeLabel(r.owner.feeType, r.owner.feeValue, r.owner.payoutFrequency),
      card: 'none',
      optional: true,
    },
    {
      key: 'amount',
      header: 'Valor',
      kind: 'money-cents',
      value: (r) => r.cents,
      end: true,
      nowrap: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', value: (r) => r.chip?.label, card: 'line' },
  ];
  protected readonly rowId = (r: OverviewRow): string => r.id;
  protected readonly actionsLabel = (r: OverviewRow): string => `Ações de ${r.owner.fullName}`;
  protected readonly menuHeader = (r: OverviewRow): DataListMenuHeader => ({
    heading: r.owner.fullName,
    subtitle: carCountLabel(r.owner.vehicleCount),
  });

  /** A lista de "Repasses a fazer" acompanha cada releitura da página. */
  protected readonly version = signal(0);
  protected readonly deleting = signal<Owner | null>(null);
  protected readonly deletingBusy = signal(false);

  private readonly destroyRef = inject(DestroyRef);
  /** As leituras em curso: a seguinte as cancela, para a velha não chegar por último. */
  private listing = Subscription.EMPTY;
  private pages = Subscription.EMPTY;

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.listing.unsubscribe();
      this.pages.unsubscribe();
    });
    this.readUrl();
    this.save();
    this.load();
  }

  private readUrl(): void {
    this.query.set(this.url.text('busca'));
    this.tab.set(this.url.oneOf('status', OWNERS_TABS.map((t) => t.value), ''));
    const rhythm = this.url.oneOf('ritmo', RHYTHM_OPTIONS.map((o) => o.value), '');
    this.rhythm.set(rhythm);
    const key = this.url.text('periodo');
    const frequency = rhythm || 'MONTHLY';
    const asked = PERIOD_KEY.test(key) ? periodFromKey(frequency, key) : null;
    this.period.set(
      asked && asked.start <= this.today ? asked : periodContaining(frequency, this.today),
    );
  }

  private save(): void {
    this.url.save({
      busca: this.query().trim(),
      status: this.tab(),
      ritmo: this.rhythm(),
      periodo: this.isCurrent() ? '' : this.period().key,
      // Endereço da aba antiga, de antes da página única.
      aba: '',
    });
  }

  /** `soft`: recarrega sem voltar ao esqueleto (depois de marcar ou excluir). */
  protected load(soft = false): void {
    if (soft) this.version.update((n) => n + 1);
    else this.owners.set(null);
    this.pages.unsubscribe();
    this.listing.unsubscribe();
    this.listing = this.ownersService.list().subscribe({
      next: (owners) => {
        this.owners.set(owners);
        this.loadPage(owners, soft);
      },
      error: (err: unknown) => this.fail(err, 'Não foi possível carregar os proprietários.'),
    });
    this.error.set(null);
  }

  private loadPage(owners: readonly Owner[], soft = false): void {
    const period = this.period();
    const rhythm = this.rhythm();
    if (!soft) {
      this.page.set(null);
      this.before.set(null);
    }
    this.error.set(null);
    this.pages.unsubscribe();
    // As duas leituras juntas, nenhuma dentro da outra: a que termina não cancela a que falta.
    this.pages = new Subscription();
    this.pages.add(
      this.ask(period, rhythm, owners).subscribe({
        next: (page) => this.page.set(page),
        error: (err: unknown) => this.fail(err, 'Não foi possível carregar os repasses.'),
      }),
    );
    if (!this.isCurrent()) return;
    this.pages.add(
      this.ask(shiftPeriod(period, -1), rhythm, owners).subscribe({
        next: (page) => this.before.set(page),
        // O período de hoje segue na tela; o anterior ainda se abre pelas setas.
        error: (err: unknown) => this.apiErrors.claim(err),
      }),
    );
  }

  private ask(
    period: PayoutPeriodRef,
    rhythm: OwnersRhythm,
    owners: readonly Owner[],
  ): Observable<OwnersPage> {
    return rhythm
      ? this.periods.summary(rhythm, period.key).pipe(map((s) => periodPage(s, this.today)))
      : this.periods.month(period.key).pipe(map((s) => monthPage(s, owners, this.today)));
  }

  private fail(err: unknown, message: string): void {
    this.apiErrors.claim(err);
    this.error.set(this.apiErrors.messageFor(err, message));
  }

  protected step(delta: number): void {
    if (delta > 0 && !this.canNext()) return;
    this.show(shiftPeriod(this.period(), delta));
  }

  protected jump(key: string): void {
    this.show(periodFromKey(this.period().frequency, key));
  }

  private show(period: PayoutPeriodRef): void {
    this.direction.set(period.start > this.period().start ? 1 : -1);
    this.period.set(period);
    this.save();
    this.reloadPage();
  }

  protected onRhythm(value: string): void {
    const rhythm = RHYTHM_OPTIONS.find((o) => o.value === value)?.value ?? '';
    this.rhythm.set(rhythm);
    this.direction.set(0);
    this.period.set(periodContaining(rhythm || 'MONTHLY', this.today));
    this.save();
    this.reloadPage();
  }

  /** Outro período ou outro ritmo: a folha que estava abrindo era de uma linha que saiu da tela. */
  private reloadPage(): void {
    this.flow().cancelOpening();
    const owners = this.owners();
    if (owners) this.loadPage(owners);
  }

  protected onQuery(text: string): void {
    this.query.set(text);
    this.save();
  }

  protected onTab(tab: OwnersTab): void {
    this.tab.set(tab);
    this.save();
  }

  protected clearFilters(): void {
    this.query.set('');
    this.tab.set('');
    if (this.rhythm()) this.onRhythm('');
    else this.save();
  }

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRow(row: unknown): OverviewRow {
    return row as OverviewRow;
  }

  protected openDetail(r: OverviewRow): void {
    void this.router.navigate(['/proprietarios', r.owner.id]);
  }

  protected mark(r: OverviewRow): void {
    if (r.ready) this.flow().open(payoutOf(r.owner, r.ready));
  }

  protected isOpening(r: OverviewRow): boolean {
    const open = this.flow().opening();
    return open !== null && open.ownerId === r.owner.id && open.period.key === r.ready?.period.key;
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
        this.load(true);
      },
      error: (err: unknown) => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.notifications.error(
          this.apiErrors.messageFor(err, 'Não foi possível excluir o proprietário.'),
        );
      },
    });
  }

  protected cancelDelete(): void {
    if (!this.deletingBusy()) this.deleting.set(null);
  }
}

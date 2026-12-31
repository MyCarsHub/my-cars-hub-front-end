import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Button } from '../../../components/core/button/button';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { Icon } from '../../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { StickyActionBar } from '../../../components/core/sticky-action-bar/sticky-action-bar';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import { ddmmyyyy } from '../../driver-finance/driver-finance.calc';
import { DRIVER_FINANCE_TODAY } from '../../driver-finance/driver-finance.source';
import { DRIVER_PLAN } from '../../landing/landing-plans';
import { PlanAddress } from './plan-address';
import { PlanAddressSheet } from './plan-address-sheet';
import { PlanCharges } from './plan-charges';
import { PlanDesk } from './plan-desk';
import { type PlanAct, cardText, dayOf, planView } from './plan-view';

/** The medium fine of the traffic code, and the 20% off of who pays by the due date. */
const MEDIUM_FINE = { full: 13_016, discounted: 10_413 };

const FREE = [
  'Ganhos, custos e metas',
  'Seu carro e as contas dele',
  'Multas lançadas à mão',
  `Histórico deste mês e dos ${DRIVER_PLAN.freeHistoryMonths} anteriores`,
];

const PAYING = [
  'Cartão de crédito, na página segura do Stripe',
  'Cancele quando quiser, sem taxa',
];

/**
 * "Plano" (drawing `MdoPlano`) of the driver with his own car. Price, trial, places and the cost of a
 * lookup come from the server; the card is only typed in the page of Stripe. The drawing also lists
 * the monthly PDF and the due-date reminders: they do not exist yet (FEAT-0862), so they are not sold.
 */
@Component({
  selector: 'app-plan-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BrlPipe,
    Button,
    ConfirmDialog,
    DefaultPageLayout,
    Icon,
    ListChevron,
    ListGroup,
    ListRow,
    LoadFailed,
    PageCard,
    PaintedCard,
    PlanAddress,
    PlanAddressSheet,
    PlanCharges,
    StatusChip,
    StickyActionBar,
  ],
  providers: [PlanDesk],
  host: { class: 'block', '(window:pageshow)': 'cameBack($event)' },
  templateUrl: './plan-page.html',
})
export class PlanPage {
  protected readonly desk = inject(PlanDesk);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly today = inject(DRIVER_FINANCE_TODAY);

  protected readonly free = FREE;
  protected readonly paying = PAYING;
  protected readonly fine = MEDIUM_FINE;
  protected readonly asking = signal(false);

  /** Without the answer the page says nothing about the lookup: no made-up price. */
  protected readonly lookup = toSignal(
    inject(DriverFinesService)
      .lookupStatus()
      .pipe(
        catchError((err: unknown) => {
          this.apiErrors.claim(err);
          return of(null);
        }),
      ),
    { initialValue: null },
  );
  protected readonly freePerMonth = computed(() => this.lookup()?.freePerMonth ?? 0);
  protected readonly benefits = computed(() => {
    const free = this.freePerMonth();
    return [
      ...(free
        ? [
            `${free} ${free === 1 ? 'busca de multas grátis' : 'buscas de multas grátis'} por mês, no país, no estado e nos radares`,
          ]
        : []),
      'Histórico completo, sem limite de meses',
    ];
  });

  protected readonly view = computed(() => {
    const plan = this.desk.plan();
    return plan
      ? planView(plan, this.today())
      : { chip: null, text: '', main: null, other: null, bar: '', trial: false };
  });
  protected readonly working = computed(() => {
    const step = this.desk.step();
    return step !== null && step === this.view().main?.act;
  });
  protected readonly barLabel = computed(() => {
    const main = this.view().main;
    if (!main || this.desk.confirming()) return null;
    return main.short ?? main.label;
  });
  protected readonly card = computed(() => {
    const plan = this.desk.plan();
    return plan && cardText(plan);
  });
  protected readonly canChangeCard = computed(() => {
    const status = this.desk.plan()?.status;
    return status === 'ACTIVE' || status === 'PAYMENT_FAILED';
  });
  protected readonly canCancel = computed(
    () => this.canChangeCard() && !this.desk.plan()?.cancelAtPeriodEnd,
  );
  protected readonly cancelText = computed(() => {
    const plan = this.desk.plan();
    const end = plan?.status === 'ACTIVE' ? dayOf(plan.currentPeriodEnd) : null;
    return (
      (end ? `O plano vale até ${ddmmyyyy(end)} e não renova. ` : 'O plano não renova. ') +
      'Depois você volta para o grátis, e nada do que você lançou é apagado.'
    );
  });

  constructor() {
    this.desk.load();
    const query = this.route.snapshot.queryParamMap;
    if (query.get('pagamento') === 'enviado') this.desk.waitForPayment();
    if (query.get('cartao') === 'atualizado') this.desk.cardChanged();
    // Read once: a saved or typed address never says again that he paid.
    if (query.has('pagamento') || query.has('cartao')) this.cleanAddress();
  }

  protected act(act: PlanAct): void {
    switch (act) {
      case 'trial':
        return this.desk.startTrial();
      case 'subscribe':
        return this.desk.subscribe();
      case 'reactivate':
        return this.desk.reactivate();
      case 'pay':
        return this.desk.payOpenInvoice();
      case 'card':
        return this.desk.changeCard();
    }
  }

  protected actMain(): void {
    const main = this.view().main;
    if (main) this.act(main.act);
  }

  protected leave(): void {
    void this.router.navigateByUrl('/meu-painel');
  }

  /** The browser's back from the payment brings this page as it was, still busy. */
  protected cameBack(event: PageTransitionEvent): void {
    if (event.persisted) this.desk.readAgain();
  }

  private cleanAddress(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }
}

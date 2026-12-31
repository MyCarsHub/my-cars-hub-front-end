import {
  DRIVER_REGISTRATION_INCOMPLETE_COPY,
  isDriverRegistrationIncomplete,
} from '../../services/driver-invite-outcome';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  EMPTY,
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  skip,
  startWith,
  switchMap,
} from 'rxjs';
import {
  chargesNotCreatedMessage,
  isOpenChargeStatus,
  overdueUnpaidGatewayCharges,
  shouldWarnAboutGatewayCharges,
} from '../../utils/rental-charges';
import { ChargeRemovalList } from './components/charge-removal-list/charge-removal-list';
import { SupportRentalActions } from './components/support-rental-actions/support-rental-actions';
import { RentalPeriodCard } from './components/rental-period-card/rental-period-card';
import { LinkedFinesCard } from '../../components/fines/linked-fines-card';
import { NotesPanel } from '../../components/notes/notes-panel';
import { ImpersonationService } from '../../services/impersonation.service';
import { isToastedBySupportEditInterceptor } from '../../services/support-edit-errors';
import { BackLink } from '../../components/core/back-link/back-link';
import { listReturn } from '../../components/lists/list-return';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { MarkPaidDialog } from '../../components/core/mark-paid-dialog/mark-paid-dialog';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../services/api-error.service';
import { ExternalNavigationService } from '../../services/external-navigation.service';
import { NotificationService } from '../../services/notification.service';
import { RentalProgressChecklist } from './documents/rental-progress-checklist';
import { RentalService } from './rental.service';
import { RentalVisit } from '../../services/rental-visit';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { AsaasIntegrationService } from '../company-settings/integrations/asaas-integration.service';
import { RentalAsaasAccount } from '../company-settings/integrations/asaas-integration.types';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { SessionService } from '../../services/session.service';
import {
  OverdueFeeSummary,
  formatLocalDateTime,
  graceHoursLabel,
  overdueFeeFormula,
  overdueRuleLabel,
} from '../../types/overdue.types';
import {
  CancelRentalPayload,
  CompleteRentalPayload,
  RENTAL_CHARGE_SYNC_STATE_KEY,
  ChargeCancelOutcome,
  ChargeCancelResponse,
  RentalChargeDto,
  RentalChargeRemovalDto,
  RentalSupportCancelResponse,
  RentalSupportDeleteResponse,
  RentalChargeReconcileDto,
  RentalChargeRetryDto,
  RentalChargeSyncDto,
  RentalResponseDto,
  RentalStatusHistoryDto,
  chargeStatusInfo,
  effectiveChargeStatus,
  rentalStatusInfo,
} from '../../types/rental.types';
import {
  EndRentalDialog,
  EndRentalDialogPayload,
  vehicleOutcomeFields,
} from './components/end-rental-dialog/end-rental-dialog';
import { todayInBusinessTz } from '../../utils/business-clock';
import { copyWithTextarea } from '../../utils/copy-with-textarea';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { UiNext } from '../../services/ui-next.service';
import { Button } from '../../components/core/button/button';
import { ChargeReconcileNote, ReconcileNote } from './components/charge-failure-note/charge-reconcile-note';
import { ChargeFailureNote } from './components/charge-failure-note/charge-failure-note';
import {
  ChargeInvoiceItem,
  injectChargeInvoiceLabel,
} from './components/charge-invoice-item/charge-invoice-item';
import { Icon } from '../../components/core/icon/icon';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { RentalIdentityCard } from './components/rental-identity-card/rental-identity-card';
import { RentalValuesCard } from './components/rental-values-card/rental-values-card';
import { RentalKpiCards } from './components/rental-kpi-cards/rental-kpi-cards';
import { RentalHistoryCard } from './components/rental-history-card/rental-history-card';
import { isChargeSync, openAsked, revealCharges } from './open-asked';
import { rentalRights } from './rental-rights';
import { rentalUsedSuffix } from './last-period';
import { RentalHeadActions } from './components/rental-head-actions/rental-head-actions';
import { isAnswerLost } from '../../services/record-write';
import type { ChargeResolutionOnClose } from '../../types/charge-resolution.types';
import { RESOLUTION_ERROR_MESSAGES, RESOLUTION_STALE_CODES } from './charge-resolution/charge-resolution';
import { EndRentalLateCharges } from './components/end-rental-dialog/end-rental-late-charges';
import { ChargeResolutions } from './charge-resolution/charge-resolutions';
import { ChargeResolutionItems, ChargeResolutionNote } from './charge-resolution/charge-resolution-row';
import { DepositPlan, RentalChargesCard } from './components/rental-charges-card/rental-charges-card';
import { chargeBadge, progressUnits } from './components/rental-charges-card/rental-charge-rows';
import { formatCurrency, formatDate, formatPaidAt } from './rental-format';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { ChargesFlexService } from './charges-flex/charges-flex.service';
import { RenegotiateSheet, RenegotiableOption } from './charges-flex/renegotiate-sheet';
import { ReceivedOutsideSheet } from './charges-flex/received-outside-sheet';
import { AgreementSheet } from './charges-flex/agreement-sheet';
import {
  agreementName,
  businessDayOf,
  brDate,
  brDayMonth,
  isReceivableOutsideCharge,
  isRenegotiableCharge,
  renegotiatedTotalCents,
  rentalCreatedDay,
  shortChargeName,
} from './charges-flex/charges-flex';
import { apiErrorCode, flexErrorMessage } from './charges-flex/flex-errors';
import { RenewSheet, RenewedResult } from './renewal/renew-sheet';
import { RentalNotice, endingNotice, renewedNotice } from './renewal/renewal';
import {
  AgreementDto,
  RECEIVED_OUTSIDE_ERROR_MESSAGES,
  RECEIVED_OUTSIDE_REASON_OPTIONS,
  ReceivedOutsideRequestDto,
} from '../../types/agreement.types';
import { OnboardingNextStep } from '../../components/onboarding-path/onboarding-next-step';

/** Recebida por fora não se desfaz (mesma frase do backend, sem depender de ele chegar até aqui). */
const UNMARK_RECEIVED_OUTSIDE_COPY =
  'Cobrança registrada como recebida por fora não pode ser desmarcada.';

const CLOSING_LOST =
  'Não recebemos a confirmação. O aluguel pode ter sido encerrado: veja a situação dele antes de tentar de novo.';

@Component({
  selector: 'app-rental-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OnboardingNextStep,
    PersonNamePipe,
    BackLink,
    LoadFailed,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    MarkPaidDialog,
    DetailActions,
    RentalProgressChecklist,
    EndRentalDialog,
    EndRentalLateCharges,
    SupportRentalActions,
    ChargeRemovalList,
    AlertBanner,
    NgTemplateOutlet,
    ActionsMenu,
    RenegotiateSheet,
    ReceivedOutsideSheet,
    AgreementSheet,
    RenewSheet,
    RentalPeriodCard,
    RentalIdentityCard,
    RentalValuesCard,
    RentalKpiCards,
    RentalHistoryCard,
    RentalChargesCard,
    RentalHeadActions,
    LinkedFinesCard,
    NotesPanel,
    DataListMenuItem,
    Icon,
    StatusChip,
    Button,
    ChargeFailureNote,
    ChargeInvoiceItem,
    ChargeReconcileNote,
    ChargeResolutions,
    ChargeResolutionItems,
    ChargeResolutionNote,
  ],
  templateUrl: './rental-detail.html',
})
export class RentalDetail implements OnInit {
  private readonly rentalService = inject(RentalService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly session = inject(SessionService);
  private readonly notifications = inject(NotificationService);
  private readonly apiErrors = inject(ApiErrorService);

  private readonly externalNav = inject(ExternalNavigationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly invoiceLabel = injectChargeInvoiceLabel();
  protected readonly rental = signal<RentalResponseDto | null>(null);
  protected readonly loading = signal(false);
  /** O aluguel não existe (404) — banner com CTA de volta pra lista. */
  protected readonly error = signal<string | null>(null);
  /** A leitura falhou por outro motivo: dá para tentar de novo. */
  protected readonly loadFailed = signal<string | null>(null);
  /**
   * Falha de uma OPERACAO da tela (cancelar, concluir, ativar, excluir, caucao,
   * cobrancas, retry). Banner inline, nunca toast: o interceptor nao toasta 4xx e
   * `messageFor()` reivindica o erro, desarmando o safety net.
   */
  protected readonly actionError = signal<string | null>(null);

  private readonly actionErrorBanner = viewChild<ElementRef<HTMLElement>>('actionErrorBanner');
  private readonly document = inject(DOCUMENT);

  /**
   * Armado SOMENTE por `activate()` antes de publicar o erro no banner.
   *
   * `actionError` é compartilhado por 9 operações da tela (cancelar, concluir,
   * excluir, caução marcar/desmarcar, cobrança marcar/desmarcar, regerar,
   * ativar). Reagir a qualquer uma delas sequestrava o usuário: um 409 ao
   * marcar uma cobrança como paga no fim da timeline rolava a página pro topo e
   * tirava o foco da lista. Só a ativação tem o problema que justificou o
   * scroll (ver `revealActivationError`), então só ela arma a flag.
   */
  private activationErrorPendingReveal = false;

  private readonly visit = new RentalVisit();

  constructor() {
    // Todo sinal que é do aluguel aberto entra aqui, com o valor de "nada aberto".
    this.visit.startsOver(
      this.rental, this.loading, this.error, this.loadFailed, this.actionError,
      this.chargeSyncNotice, this.vehicle, this.vehiclePlate, this.vehicleLabel, this.driverNameSig,
      this.history, this.historyLoading, this.historyFailed, this.agreements, this.asaasAccount,
      this.cancelOpen, this.cancelBusy, this.completeOpen, this.completeBusy, this.activateBusy, this.closingAnswers,
      this.overduePreview, this.overduePreviewLoading, this.overduePreviewError,
      this.deleteOpen, this.deleting, this.deleteRemoveOverdue, this.supportDeleteRemovals,
      this.markCaucaoOpen, this.unmarkCaucaoOpen, this.caucaoBusy, this.generatingCaucao,
      this.settleRefundMethod, this.settleRefundBusy,
      this.markPaidTarget, this.markPaidBusy, this.unmarkPaidTarget, this.unmarkPaidBusy,
      this.retrying, this.reconciling, this.reconcileNote,
      this.cancelChargeTarget, this.cancelChargeNote, this.cancelChargeBusy,
      this.cancelChargeMarkReceived, this.cancelChargeResult,
      this.renewOpen, this.renewedNoticeSig, this.renegotiateFor, this.agreementSheetId,
      this.receivedOutsideTarget, this.receivedOutsideSheetOpen, this.receivedOutsideDraft,
      this.receivedOutsideConfirmOpen, this.receivedOutsideBusy,
      this.receivedOutsideDateError, this.receivedOutsideServerError,
    );
    // Logo após criar o aluguel, o formulário entrega o resultado da emissão no
    // `state` da navegação. Só vale na entrada: lido aqui, enquanto a navegação
    // ainda está em curso, e nunca de `history.state` — numa recarga o aviso
    // seria repetido sobre cobranças que talvez já tenham sido regeradas.
    const syncState: unknown = this.router.currentNavigation()?.extras.state?.[
      RENTAL_CHARGE_SYNC_STATE_KEY
    ];
    if (isChargeSync(syncState) && syncState.failed > 0) this.chargeSyncNotice.set(syncState);
    openAsked(this.rental, {
      charges: () => revealCharges(this.document),
      renew: () => this.openRenew(),
      complete: () => this.canComplete() && this.askComplete(),
      note: () => this.can.note() && this.notesPanel()?.startCreate(),
    });

    /**
     * Traz o banner de erro pro campo de visão — apenas no fluxo de ativação.
     *
     * O banner mora no TOPO; "Marcar como ativo" fica várias telas abaixo no mobile. Sem rolar até
     * ele, uma recusa do backend (400, 402, 403, 404) não muda nada perto do botão, que parecia
     * morto. Rolar e focar resolve; o `role="alert"` do banner já cobria o leitor de tela.
     *
     * A flag é campo simples, de propósito NÃO rastreado: quem manda é a origem da ação.
     */
    effect(() => {
      const message = this.actionError();
      if (!message) {
        // Toda operação limpa o banner antes de disparar; desarma junto pra
        // nunca revelar um erro de outro fluxo com uma flag velha.
        this.activationErrorPendingReveal = false;
        return;
      }
      if (!this.activationErrorPendingReveal) return;
      const el = this.actionErrorBanner()?.nativeElement;
      if (!el) return;
      this.activationErrorPendingReveal = false;
      this.revealActivationError(el);
    });

    // Pipeline da prévia da multa. `debounceTime` porque o `<input type="time">`
    // emite a cada dígito; `switchMap` porque a última escolha é a única que
    // vale. Erro NÃO derruba o stream — o operador continua podendo ajustar a
    // hora depois de uma falha de rede.
    //
    // SEM `distinctUntilChanged`, de propósito. Quem liga `overduePreviewLoading`
    // é `onOverdueReturnAtChanged`, e quem desliga é a resposta; um valor
    // repetido engolido pelo operador deixava o loading ligado para sempre e o
    // botão de concluir travado — o que acontecia ao reabrir o popup no mesmo
    // minuto e ao apertar "Tentar de novo". O `debounceTime` já colapsa a
    // rajada de digitação, e o GET é idempotente: repetir custa uma consulta.
    this.overdueReturnAt
      .pipe(
        debounceTime(250),
        switchMap(({ id, returnedAt }) => {
          if (id !== this.rental()?.id) return EMPTY;
          return this.rentalService.overduePreview(id, returnedAt).pipe(
            this.visit.whileOpen(),
            catchError((err: HttpErrorResponse) => {
              this.overduePreviewLoading.set(false);
              this.overduePreview.set(null);
              this.overduePreviewError.set(
                this.apiErrors.messageFor(err, 'Não foi possível calcular a multa por atraso.'),
              );
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((summary) => {
        this.overduePreviewLoading.set(false);
        this.overduePreviewError.set(null);
        this.overduePreview.set(summary);
      });
  }

  /**
   * Rola + foca o banner, mas SÓ quando ele está fora do viewport.
   *
   * O botão de ativar do checklist fica a menos de uma tela do banner: com os
   * dois visíveis o scroll mexia a página à toa e roubava o foco do botão que
   * o usuário quer clicar de novo. `scrollIntoView` sem `behavior` explícito
   * herda o `scroll-behavior` do CSS — que `styles.css` reseta para `auto`
   * sob `prefers-reduced-motion: reduce`.
   */
  private revealActivationError(el: HTMLElement): void {
    if (this.isInViewport(el)) return;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
  }

  /** Interseção vertical do elemento com o viewport (uma borda dentro já conta). */
  private isInViewport(el: HTMLElement): boolean {
    const rect = el.getBoundingClientRect();
    const viewportHeight = this.document.documentElement.clientHeight;
    return rect.bottom > 0 && rect.top < viewportHeight;
  }

  /**
   * Resultado da emissão no gateway logo depois de criar, quando parte das
   * cobranças NÃO foi criada no Asaas (`failed > 0`). Sem isto o dono veria um
   * aluguel "criado" com menos cobranças do que pediu, sem nada que explicasse.
   */
  protected readonly chargeSyncNotice = signal<RentalChargeSyncDto | null>(null);

  protected readonly chargeSyncMessage = computed<string>(() =>
    chargesNotCreatedMessage(this.chargeSyncNotice()?.failed ?? 0, this.rental()?.charges ?? []),
  );

  protected dismissChargeSyncNotice(): void {
    this.chargeSyncNotice.set(null);
  }

  protected readonly vehiclePlate = signal<string>('—');
  protected readonly vehicleLabel = signal<string>('');
  protected readonly driverNameSig = signal<string>('—');
  /** O retrato do carro: a foto que o dono subiu ou o carro desenhado do modelo e da cor. */
  protected readonly vehicle = signal<VehicleThumbSource>({});

  // ------------------------------------------------------------------ visual novo
  protected readonly next = inject(UiNext).on;
  /** "ABC1D23, Fiat Argo"; vazio enquanto o carro não chegou. */
  protected readonly vehicleLine = computed(() => {
    const plate = this.vehiclePlate();
    return this.vehicleLabel() && plate !== '—' ? `${plate}, ${this.vehicleLabel()}` : '';
  });
  /** O título é a pessoa; antes de ela chegar (e no visual de hoje), o nome da tela. */
  protected readonly pageTitle = computed(() => {
    const name = this.driverNameSig();
    return this.next() && name !== '—' ? formatPersonName(name) : 'Detalhes do aluguel';
  });
  protected readonly pageLine = computed(() =>
    this.next() ? this.vehicleLine() || '\u00a0' : this.pageDescription,
  );
  /** Os passos e as anotações da página, para o menu de 3 pontos abrir os dois. */
  protected readonly checklist = viewChild(RentalProgressChecklist);
  protected readonly notesPanel = viewChild(NotesPanel);
  /** O nome e o valor cheio de uma cobrança, para o cartão que desenha a lista. */
  protected readonly chargeName = (charge: RentalChargeDto): string => this.shortChargeName(charge);
  protected readonly chargeOriginal = (charge: RentalChargeDto): number | null =>
    this.originalAmount(charge);

  protected readonly formatCurrency = formatCurrency;
  protected readonly formatDate = formatDate;
  protected readonly formatPaidAt = formatPaidAt;

  protected readonly history = signal<RentalStatusHistoryDto[]>([]);
  protected readonly historyLoading = signal(false);
  protected readonly historyFailed = signal(false);
  /** N20 — o aluguel já passou por ATIVO (o checklist não volta a "não iniciado" ao cancelar). */
  protected readonly wasActivated = computed(() => !!this.rental()?.activatedAt);

  protected readonly cancelOpen = signal(false);
  protected readonly cancelBusy = signal(false);

  protected readonly completeOpen = signal(false);
  protected readonly completeBusy = signal(false);

  // ------------------------------------------------------------------
  // Prévia da multa por atraso (V53).
  //
  // O dialog é burro: ele emite a data-e-hora escolhida e esta tela busca a
  // conta. `switchMap` porque cada mudança invalida a resposta anterior —
  // sem ele, uma resposta lenta de um horário antigo poderia sobrescrever a
  // do horário atual e o usuário confirmaria um valor que não é o dele.
  // ------------------------------------------------------------------
  protected readonly overduePreview = signal<OverdueFeeSummary | null>(null);
  protected readonly overduePreviewLoading = signal(false);
  protected readonly overduePreviewError = signal<string | null>(null);
  private readonly overdueReturnAt = new Subject<{ id: string; returnedAt: string }>();

  /**
   * A multa efetivamente lançada neste aluguel. Filtra o caso "sem atraso": o
   * backend nunca lança multa de zero centavo, e mostrar um zero aqui só
   * ensinaria a ignorar o bloco quando ele importa.
   */
  protected readonly overdueFee = computed<OverdueFeeSummary | null>(() => {
    const fee = this.rental()?.overdueFee ?? null;
    return fee && fee.overdue && fee.amount > 0 ? fee : null;
  });

  /** A conta por extenso — é o que o motorista confere ao contestar. */
  protected readonly overdueFeeFormula = computed<string>(() => {
    const fee = this.overdueFee();
    return fee ? overdueFeeFormula(fee) : '';
  });

  protected readonly overdueFeeDueAtLabel = computed<string>(() =>
    formatLocalDateTime(this.overdueFee()?.dueAt),
  );

  protected readonly overdueFeeReturnedAtLabel = computed<string>(() =>
    formatLocalDateTime(this.overdueFee()?.returnedAt),
  );

  protected readonly overdueFeeGraceLabel = computed<string>(() =>
    graceHoursLabel(this.overdueFee()?.graceHours ?? 0),
  );

  protected readonly overdueFeeRuleLabel = computed<string>(() => {
    const fee = this.overdueFee();
    return fee ? overdueRuleLabel(fee.multiplierBps, fee.graceHours) : '';
  });

  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);
  /** Opt-in do dialog de exclusão. Reaberto sempre desmarcado em `askDelete()`. */
  /**
   * MESMOS criterios do dialogo de encerrar (`utils/rental-charges.ts`). O aviso
   * indevido do Asaas foi relatado nos DOIS caminhos; ter um criterio so e o que
   * impede alguem consertar um e o defeito continuar vivo no outro.
   */
  protected readonly hasOverdueUnpaidCharges = computed<boolean>(() => {
    const r = this.rental();
    return !!r && overdueUnpaidGatewayCharges(r.charges, this.today()).length > 0;
  });

  /**
   * A mensagem so fala do Asaas quando ha cobranca NO GATEWAY que a exclusao vai
   * tocar. Aluguel quitado, ou criado sem cobranca automatica, le so a frase que
   * importa: a acao nao pode ser desfeita.
   */
  protected readonly deleteMessage = computed<string>(() => {
    const r = this.rental();
    const base = 'Tem certeza que deseja excluir este aluguel?';
    const fim = 'Esta ação não pode ser desfeita.';
    if (!r || !shouldWarnAboutGatewayCharges(r.charges, this.today())) {
      return `${base} ${fim}`;
    }
    const vencidas = !this.hasOverdueUnpaidCharges()
      ? ''
      : this.supportSession()
        ? ' As vencidas e não pagas permanecem cobráveis.'
        : ' As vencidas e não pagas permanecem cobráveis, salvo se você marcar a opção abaixo.';
    return `${base} As cobranças em aberto que ainda não venceram serão apagadas no Asaas; as já pagas permanecem e não são estornadas.${vencidas} ${fim}`;
  });

  protected readonly deleteRemoveOverdue = signal(false);
  /** O opt-in do excluir só aparece com vencida no gateway e fora da sessão de suporte. */
  protected readonly offerRemoveOverdue = computed(
    () => this.hasOverdueUnpaidCharges() && !this.supportSession() && this.can.forgive(),
  );

  protected readonly statusInfo = computed(() => {
    const r = this.rental();
    return r ? rentalStatusInfo(r.status) : null;
  });

  /**
   * FEAT-0347 — sessão de EDIÇÃO do admin. Nela cancelar/excluir passam pelo
   * `app-support-rental-actions` (desfecho por cobrança, aviso de histórico pago); o botão
   * do dono não aparece em dobro. `?.` porque dublês de spec antigos não conhecem `editMode`.
   */
  private readonly impersonation = inject(ImpersonationService);
  protected readonly editSession = computed(() => this.impersonation.editMode?.() === true);
  /**
   * Sessão de suporte ("Ver como", leitura OU edição). Vem do estado da impersonação, nunca do
   * papel: o token de impersonação não tem claim `role` e o papel derivado dele é
   * `IMPERSONATED_ROLE` (OWNER), então um teste por papel trataria o suporte como dono. Nela a
   * cobrança vencida é prova da dívida (409 `OVERDUE_CHARGE_IS_PROOF`): o opt-in "apagar também
   * as vencidas" some de cancelar, concluir e excluir e o pedido sai sempre com `false`.
   */
  protected readonly supportSession = computed(() => this.impersonation.active?.() === true);
  protected readonly supportDeleteRemovals = signal<readonly RentalChargeRemovalDto[] | null>(null);
  /** O que a pessoa pode aqui: o servidor recusa o resto com 403, então o botão nem existe. */
  protected readonly can = rentalRights();
  protected readonly seesMoney = computed(() => this.isDriver || this.can.seesMoney());
  protected readonly canCancel = computed(
    () => this.rental()?.status === 'RESERVED' && !this.editSession() && this.can.cancel(),
  );
  protected readonly canComplete = computed(
    () => this.rental()?.status === 'ACTIVE' && this.can.change(),
  );
  /**
   * Ativação é oferecida para TODO aluguel RESERVED — cobrança automática
   * inclusive. Com automática a ativação normalmente chega sozinha pelo webhook
   * do Asaas; o botão continua disponível porque marcar como ativo à mão é uma
   * ação legítima do dono, não um contorno. O backend não impõe mais nenhuma
   * pré-condição de pagamento (recusa só por status, papel, tenant ou
   * assinatura), e essa recusa aparece no banner via `apiErrors.messageFor`.
   */
  protected readonly canActivate = computed(
    () => this.rental()?.status === 'RESERVED' && this.can.change(),
  );
  protected readonly activateBusy = signal(false);
  protected readonly activateLabel = computed(() =>
    this.activateBusy() ? 'Ativando…' : 'Marcar como ativo',
  );

  // ------------------------------------------------------------------
  // Cronograma de cobrança (RENTAL_PERIOD + RENTAL_TOTAL, apenas).
  // CAUCAO fica em card dedicado ACIMA — não conta nos KPIs do cronograma.
  // ------------------------------------------------------------------

  /**
   * Cobranças ordenadas por `periodIndex` ascendente. Sem index cai por
   * dueDate quando disponível. CAUCAO é excluída — vive no card próprio.
   */
  protected readonly scheduleCharges = computed<RentalChargeDto[]>(() => {
    const r = this.rental();
    if (!r) return [];
    const sorted = r.charges
      .filter((c) => c.kind !== 'CAUCAO' && c.kind !== 'AGREEMENT')
      .slice()
      .sort((a, b) => {
        const ai = a.periodIndex ?? Number.MAX_SAFE_INTEGER;
        const bi = b.periodIndex ?? Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
        // FEAT-0573 — parcelas do mesmo período em ordem (1, 2, 3).
        const ii = (a.instalmentIndex ?? 1) - (b.instalmentIndex ?? 1);
        if (ii !== 0) return ii;
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        return 0;
      });
    // FEAT-0573 — parcelas de acordo entram na lista pela data, entre os períodos (canvas D6).
    // Sem acordo, a lista é exatamente a de antes.
    const agreements = r.charges
      .filter((c) => c.kind === 'AGREEMENT')
      .slice()
      .sort(
        (a, b) =>
          (a.dueDate ?? '').localeCompare(b.dueDate ?? '') ||
          (a.agreementSeq ?? 0) - (b.agreementSeq ?? 0) ||
          (a.instalmentIndex ?? 1) - (b.instalmentIndex ?? 1),
      );
    if (agreements.length === 0) return sorted;
    const out: RentalChargeDto[] = [];
    let k = 0;
    for (const c of sorted) {
      while (k < agreements.length && c.dueDate && (agreements[k].dueDate ?? '') < c.dueDate) {
        out.push(agreements[k++]);
      }
      out.push(c);
    }
    while (k < agreements.length) out.push(agreements[k++]);
    return out;
  });

  /**
   * Charge da caução exibida no card dedicado.
   *
   * Regra:
   *  1. Se existir alguma CAUCAO em status "vivo" (PENDING/PAID/PAST_DUE/FAILED),
   *     retorna a mais recente delas — é o ciclo em andamento e deve dominar
   *     a UI (mostra status + ações).
   *  2. Senão, se existir alguma CAUCAO terminal (CANCELED/REFUNDED/RELEASED),
   *     retorna a mais recente para preservar histórico visível.
   *  3. Senão, `null` — o template mostra CTA ou empty state.
   *
   * Backend ordena `charges` por `createdAt asc`, então "mais recente" = último
   * elemento da lista filtrada.
   */
  protected readonly caucaoCharge = computed<RentalChargeDto | null>(() => {
    const r = this.rental();
    if (!r) return null;
    const all = r.charges.filter((c) => c.kind === 'CAUCAO');
    if (all.length === 0) return null;
    const open = all.filter((c) => this.OPEN_CAUCAO_STATUSES.includes(c.status));
    if (open.length > 0) return open[open.length - 1];
    return all[all.length - 1];
  });

  /** Caução combinada e ainda sem cobrança: a linha só com o valor e a situação. */
  protected readonly depositPlan = computed<DepositPlan | null>(() => {
    const amount = this.rental()?.caucaoAmount ?? 0;
    if (this.caucaoCharge() || amount <= 0) return null;
    return { amount, label: this.caucaoPlaceholderLabel() };
  });

  /**
   * FEAT-0573 — as linhas do cartão Caução. Caução dividida (parte i de N) mostra TODAS as
   * partes do mesmo parcelamento; inteira (1 de 1) mostra só `caucaoCharge`, como sempre.
   */
  protected readonly caucaoRows = computed<RentalChargeDto[]>(() => {
    const cc = this.caucaoCharge();
    if (!cc) return [];
    const all = (this.rental()?.charges ?? []).filter((c) => c.kind === 'CAUCAO');
    const count = cc.instalmentCount ?? 1;
    // N11 — a caução cancelada continua na lista, com o chip "Cancelada", como as outras
    // cobranças canceladas (antes sumia sem rastro).
    if (count <= 1) {
      const canceled = all.filter((c) => c !== cc && c.status === 'CANCELED' && (c.instalmentCount ?? 1) <= 1);
      return [...canceled, cc];
    }
    const parts = all.filter((c) => (c.instalmentCount ?? 1) === count);
    const byIndex = new Map<number, RentalChargeDto>();
    for (const p of parts) {
      const idx = p.instalmentIndex ?? 1;
      // A mais recente vence, mas uma cancelada não esconde a que a substituiu.
      if (p.status === 'CANCELED' && byIndex.has(idx) && byIndex.get(idx)!.status !== 'CANCELED') continue;
      byIndex.set(idx, p);
    }
    return [...byIndex.values()].sort((a, b) => (a.instalmentIndex ?? 1) - (b.instalmentIndex ?? 1));
  });

  /**
   * FEAT-0573 — UMA regra para todo mundo: a parcela de acordo conta pelo valor inteiro, em
   * "recebido" e em "restante", exatamente como o Total do aluguel (que o backend recalcula
   * com o acordo inteiro). A parte da caução dentro de um acordo (G2, provisória) só dá para
   * separar com o dado do backend na própria cobrança; o cliente a estimava pela lista de
   * acordos, que só quem tem a chave lê, e por isso "recebido" mudava de quem olhava.
   */
  /** SUM(amount) — status='PAID' em RENTAL_PERIOD + RENTAL_TOTAL (sem CAUCAO). */
  protected readonly paidCents = computed<number>(() =>
    this.scheduleCharges()
      .filter((c) => c.status === 'PAID')
      .reduce((acc, c) => acc + c.amount, 0),
  );

  /** SUM(amount) das cobrancas EM ABERTO em RENTAL_PERIOD + RENTAL_TOTAL. */
  protected readonly remainingCents = computed<number>(() =>
    this.scheduleCharges()
      .filter((c) => isOpenChargeStatus(c.status))
      .reduce((acc, c) => acc + c.amount, 0),
  );

  /** O progresso conta períodos, não linhas (a regra mora em `progressUnits`). */
  private readonly progressUnits = computed(() => progressUnits(this.scheduleCharges()));

  protected readonly paidCount = computed<number>(
    () => this.progressUnits().filter((u) => u.every((c) => c.status === 'PAID')).length,
  );

  protected readonly totalCount = computed<number>(() => this.progressUnits().length);

  /**
   * Data de referência do atraso, congelada na montagem da tela.
   *
   * Um sinal (e não `todayInBusinessTz()` solto dentro do `computed`) pra que
   * o chip e o contador leiam exatamente o MESMO "hoje": se cada leitura
   * chamasse o relógio por conta própria, uma virada de meia-noite entre duas
   * delas deixaria o badge "N atrasada(s)" discordando dos chips renderizados.
   */
  private readonly today = signal<string>(todayInBusinessTz());

  /**
   * Conta exatamente as cobranças que renderizam o chip "Atrasada" — inclui as
   * derivadas por `dueDate`, não só as que o webhook do Asaas marcou.
   */
  protected readonly overdueCount = computed<number>(
    () =>
      this.scheduleCharges().filter(
        (c) => effectiveChargeStatus(c, this.today()) === 'PAST_DUE',
      ).length,
  );

  /**
   * Progresso baseado em contagem de períodos pagos vs. total — mesmo
   * modelo do financing-detail.
   */
  protected readonly progressPct = computed<number>(() => {
    const total = this.totalCount();
    if (total <= 0) return 0;
    return Math.min(100, Math.round((this.paidCount() / total) * 100));
  });

  /**
   * Próxima cobrança EM ABERTO, pela menor `dueDate`. Fallback: primeira não
   * paga em ordem de período.
   *
   * Lê o mesmo `isOpenChargeStatus` do resto: antes esta lista ignorava FAILED
   * enquanto `remainingCents`, dez linhas acima, já o somava. O mesmo arquivo
   * discordava de si — e o efeito era apontar como "próxima" uma cobrança mais
   * nova, escondendo uma vencida e ainda cobrável.
   */
  protected readonly nextCharge = computed<RentalChargeDto | null>(() => {
    const open = this.scheduleCharges().filter((c) => isOpenChargeStatus(c.status));
    if (open.length === 0) return null;
    const withDate = open.filter((c) => !!c.dueDate);
    if (withDate.length > 0) {
      return withDate.slice().sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0];
    }
    return open[0];
  });

  protected readonly hasSchedule = computed<boolean>(() => this.scheduleCharges().length > 0);

  ngOnInit(): void {
    const first = this.route.snapshot.paramMap.get('id');
    if (first) this.load(first);
    // O endereço muda para outro aluguel sem a tela ser recriada (voltar do navegador).
    this.route.paramMap
      ?.pipe(
        map((params) => params.get('id')),
        startWith(first),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        this.visit.leave();
        if (id) this.load(id);
      });
  }

  private readonly destroyRef = inject(DestroyRef);

  protected load(id = this.route.snapshot.paramMap.get('id') ?? ''): void {
    this.loading.set(true);
    this.error.set(null);
    this.loadFailed.set(null);
    this.rentalService.getById(id).pipe(this.visit.whileOpen()).subscribe({
      next: (r) => {
        this.rental.set(r);
        this.loading.set(false);
        if (this.isDriver) {
          // `/v1/vehicles/{id}` e `/v1/drivers/{id}` sao 403 para o motorista: chamar
          // so produzia dois erros e "—" nos campos. Placa, modelo e nome vem da linha
          // da lista (que agora os carrega), quando ele chegou por ela.
          this.applyIdentityFromList(r.id);
        } else {
          this.loadVehicle(r.vehicleId);
          this.loadDriver(r.driverId);
        }
        this.loadHistory(r.id);
        this.loadAgreements(r);
        this.loadAsaasAccount(r.id);
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 404) {
          this.error.set(this.apiErrors.messageFor(err, 'Aluguel não encontrado.'));
        } else {
          this.loadFailed.set(this.apiErrors.messageFor(err, 'Não foi possível abrir o aluguel.'));
        }
        this.loading.set(false);
      },
    });
  }

  // ----------------------------------------------- conta Asaas do aluguel (V170)
  private readonly asaasIntegration = inject(AsaasIntegrationService);
  private readonly asaasAccount = signal<RentalAsaasAccount | null>(null);

  /**
   * Em qual conta Asaas o aluguel cobra. Só aparece quando a empresa tem duas contas
   * (`companyHasTwoAccounts`): com uma só, é sempre a atual e a linha seria ruído. Quem não vê
   * cobranças não pede; falha da leitura só esconde a linha.
   */
  private loadAsaasAccount(rentalId: string): void {
    this.asaasAccount.set(null);
    if (!this.can.seesMoney()) return;
    this.asaasIntegration.rentalAccount(rentalId).pipe(this.visit.whileOpen()).subscribe({
      next: (a) => this.asaasAccount.set(a ?? null),
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  protected readonly asaasAccountRow = computed<{ value: string; note: string | null } | null>(
    () => {
      const a = this.asaasAccount();
      if (a?.companyHasTwoAccounts !== true) return null;
      const which = a.account === 'CURRENT' ? 'Conta atual' : 'Conta anterior';
      const doc = a.accountDocumentMasked?.trim();
      const note =
        a.account === 'PREVIOUS'
          ? 'Fica nela até o fim, com renovação e ajustes.'
          : a.account === 'RETIRED'
            ? 'Essa conta já desligou: todas as cobranças dela foram pagas.'
            : null;
      return { value: doc ? `${which} · ${doc}` : which, note };
    },
  );

  /**
   * O MOTORISTA, lido do TOKEN — a mesma fonte do `roleGuard`. Decide quais chamadas de
   * cadastro a tela NAO faz.
   */
  protected readonly isDriver = this.session.getCompanyRoleFromToken() === 'DRIVER';

  /** Sem nome de provedor para o motorista: ele só vê o que é dele. */
  protected readonly pageDescription = this.isDriver
    ? 'Contrato, pagamentos e histórico do seu aluguel.'
    : 'Contrato, cobranças Asaas e ações do ciclo de vida.';

  /**
   * Placa, modelo e motorista a partir da linha da LISTA, que o servico ainda guarda.
   * Aberto por link direto ou recarga a lista nao esta carregada e os campos ficam em "—":
   * o detalhe do aluguel nao os carrega, e inventar uma chamada ao cadastro que o
   * servidor nega seria trocar um "—" por um erro.
   */
  private applyIdentityFromList(rentalId: string): void {
    const row = this.rentalService.items().find((item) => item.id === rentalId);
    if (!row) return;
    if (row.vehiclePlate) this.vehiclePlate.set(formatPlate(row.vehiclePlate));
    const car = formatVehicleLabel(row.vehicleBrand, row.vehicleModel);
    if (car) this.vehicleLabel.set(car);
    if (row.driverName) this.driverNameSig.set(row.driverName);
  }

  private loadVehicle(id: string): void {
    this.vehiclesService.getOne(id).pipe(this.visit.whileOpen()).subscribe({
      next: (v) => {
        this.vehicle.set({ photoUrl: v.photoUrl, type: v.type, model: v.model, color: v.color });
        this.vehiclePlate.set(formatPlate(v.plate));
        this.vehicleLabel.set(formatVehicleLabel(v.brand, v.model));
      },
      error: () => {
        this.vehiclePlate.set('—');
        this.vehicleLabel.set('');
      },
    });
  }

  private loadDriver(id: string): void {
    this.driverService.getOne(id).pipe(this.visit.whileOpen()).subscribe({
      next: (d) => this.driverNameSig.set(d.name),
      error: () => this.driverNameSig.set('—'),
    });
  }

  protected askCancel(): void {
    this.cancelOpen.set(true);
  }
  protected cancelCancel(): void {
    if (this.cancelBusy()) return;
    this.cancelOpen.set(false);
  }
  protected confirmCancel(event: EndRentalDialogPayload): void {
    const r = this.rental();
    if (!r || this.cancelBusy()) return;
    const payload: CancelRentalPayload = {
      canceledAt: event.date,
      removeOverdueCharges: event.removeOverdueCharges,
    };
    if (event.endReason) payload.endReason = event.endReason;
    if (event.caucaoRefund) payload.caucaoRefund = event.caucaoRefund;
    Object.assign(payload, vehicleOutcomeFields(event), this.closingFields());
    this.actionError.set(null);
    this.cancelBusy.set(true);
    this.rentalService.cancel(r.id, payload).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.rental.set(updated);
        this.cancelBusy.set(false);
        this.cancelOpen.set(false);
        this.notifications.push('success', 'Aluguel cancelado.');
        this.refreshHistoryAfterTransition();
        // N15 — as cobranças abertas saem DEPOIS do commit: relê para a lista mostrar como ficou.
        this.reloadRentalAndAgreements(updated.id);
      },
      error: (err: HttpErrorResponse) => {
        this.cancelBusy.set(false);
        this.cancelOpen.set(false);
        this.closingFailed(err, r.id, 'Não foi possível cancelar o aluguel.');
      },
    });
  }

  protected askComplete(): void {
    // Estado limpo: nunca reabrir mostrando a conta de outra devolução.
    this.overduePreview.set(null);
    this.overduePreviewError.set(null);
    this.overduePreviewLoading.set(false);
    this.completeOpen.set(true);
  }
  protected cancelComplete(): void {
    if (this.completeBusy()) return;
    this.completeOpen.set(false);
  }

  /** Data-e-hora escolhida no dialog mudou — recalcula a prévia. */
  protected onOverdueReturnAtChanged(returnedAt: string): void {
    const r = this.rental();
    if (!r) return;
    this.overduePreviewLoading.set(true);
    this.overduePreviewError.set(null);
    this.overdueReturnAt.next({ id: r.id, returnedAt });
  }

  protected confirmComplete(event: EndRentalDialogPayload): void {
    const r = this.rental();
    if (!r || this.completeBusy()) return;
    const payload: CompleteRentalPayload = {
      completedAt: event.date,
      removeOverdueCharges: event.removeOverdueCharges,
    };
    if (event.actualReturnAt) payload.actualReturnAt = event.actualReturnAt;
    if (event.endReason) payload.endReason = event.endReason;
    if (event.caucaoRefund) payload.caucaoRefund = event.caucaoRefund;
    Object.assign(payload, vehicleOutcomeFields(event), this.closingFields());
    this.actionError.set(null);
    this.completeBusy.set(true);
    this.rentalService.complete(r.id, payload).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.rental.set(updated);
        this.completeBusy.set(false);
        this.completeOpen.set(false);
        // N15 — o desfecho real: encerrar antes do fim é "cancelado".
        this.notifications.push(
          'success',
          updated.status === 'CANCELED' ? 'Aluguel encerrado como cancelado.' : 'Aluguel concluído.',
        );
        this.refreshHistoryAfterTransition();
        // N15 — as cobranças abertas saem DEPOIS do commit: relê para a lista mostrar como ficou.
        this.reloadRentalAndAgreements(updated.id);
      },
      error: (err: HttpErrorResponse) => {
        this.completeBusy.set(false);
        this.completeOpen.set(false);
        this.closingFailed(err, r.id, 'Não foi possível concluir o aluguel.');
      },
    });
  }

  /** "Resolver parcela" dentro do encerramento: as respostas saem no mesmo corpo. */
  protected readonly closingAnswers = signal<readonly ChargeResolutionOnClose[]>([]);
  protected readonly resolutions = viewChild(ChargeResolutions);
  protected readonly mayAgree = (charge: RentalChargeDto): boolean => this.canRenegotiate(charge);

  private closingFields(): { chargeResolutions?: readonly ChargeResolutionOnClose[] } {
    return this.closingAnswers().length > 0 ? { chargeResolutions: this.closingAnswers() } : {};
  }

  /** "Fazer um acordo" no lugar de resolver: o encerramento fecha e o acordo abre com a parcela. */
  protected agreeInstead(charge: RentalChargeDto): void {
    this.cancelOpen.set(false);
    this.completeOpen.set(false);
    this.askRenegotiate(charge);
  }

  /** Sem resposta, o encerramento pode ter sido feito: relê e diz para conferir. */
  private closingFailed(err: HttpErrorResponse, id: string, fallback: string): void {
    const text = this.apiErrors.messageFor(err, fallback);
    const code = apiErrorCode(err) ?? '';
    this.actionError.set(isAnswerLost(err) ? CLOSING_LOST : (RESOLUTION_ERROR_MESSAGES[code] ?? text));
    if (isAnswerLost(err) || RESOLUTION_STALE_CODES.has(code)) this.reloadRentalAndAgreements(id);
  }

  protected activate(): void {
    const r = this.rental();
    if (!r || this.activateBusy()) return;
    this.actionError.set(null);
    this.activateBusy.set(true);
    this.rentalService.activate(r.id).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.rental.set(updated);
        this.activateBusy.set(false);
        this.notifications.push('success', 'Aluguel marcado como ativo.');
        this.refreshHistoryAfterTransition();
      },
      error: (err: HttpErrorResponse) => {
        this.activateBusy.set(false);
        // Único ponto que arma o scroll+foco — ver `activationErrorPendingReveal`.
        this.activationErrorPendingReveal = true;
        // messageFor also claims the error (no safety-net toast), so it runs in both cases.
        const message = this.apiErrors.messageFor(err, 'Não foi possível ativar o aluguel.');
        this.actionError.set(
          isDriverRegistrationIncomplete(err) ? DRIVER_REGISTRATION_INCOMPLETE_COPY : message,
        );
      },
    });
  }

  protected onSupportCanceled(res: RentalSupportCancelResponse): void {
    // O aluguel vem com os campos no topo; `chargeRemovals` extra é inócuo aqui.
    this.rental.set(res);
    // Os status das cobranças mudaram no servidor (removidas/recusadas): recarrega.
    this.reloadRental(res.id);
    this.refreshHistoryAfterTransition();
  }

  protected onSupportDeleted(res: RentalSupportDeleteResponse): void {
    this.supportDeleteRemovals.set(res.chargeRemovals);
    this.rental.set(null);
  }

  protected askDelete(): void {
    this.deleteRemoveOverdue.set(false);
    this.deleteOpen.set(true);
  }
  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }
  protected onDeleteRemoveOverdueChange(checked: boolean): void {
    this.deleteRemoveOverdue.set(checked);
  }
  protected confirmDelete(): void {
    const r = this.rental();
    // N3 — com muitas cobranças a exclusão leva segundos: um segundo toque não manda outra.
    if (!r || this.deleting()) return;
    this.actionError.set(null);
    this.deleting.set(true);
    const removeOverdue = this.offerRemoveOverdue() && this.deleteRemoveOverdue();
    this.rentalService.remove(r.id, removeOverdue).pipe(this.visit.ifStillOpen()).subscribe({
      next: () => {
        this.notifications.push('success', 'Aluguel excluído.');
        this.router.navigate(['/alugueis']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível excluir o aluguel.'),
        );
      },
    });
  }

  protected payCharge(charge: RentalChargeDto): void {
    if (!charge.checkoutUrl) return;
    this.externalNav.openExternal(charge.checkoutUrl);
  }

  /**
   * "Conferir no Asaas" e "Pagar (abrir cobrança)" abrem o MESMO `checkoutUrl`
   * (o DTO só expõe um link por cobrança); o dono pediu as duas entradas, então
   * ficam as duas, com rótulos que dizem a intenção. Link só em cobrança ABERTA
   * (PENDING/PAST_DUE) ou PAID (comprovante): FAILED/CANCELED/REFUNDED/etc.
   * podem apontar para fatura morta.
   */
  protected canViewChargeAtGateway(charge: RentalChargeDto): boolean {
    return (
      !this.isDriver &&
      !!charge.checkoutUrl &&
      (this.PAYABLE_STATUSES.includes(charge.status) || charge.status === 'PAID')
    );
  }

  protected viewChargeAtGateway(charge: RentalChargeDto): void {
    if (!charge.checkoutUrl) return;
    this.externalNav.openExternal(charge.checkoutUrl);
  }

  /** Copiar o link só faz sentido enquanto a cobrança ainda pode ser paga por ele. */
  protected canShareCharge(charge: RentalChargeDto): boolean {
    return !!charge.checkoutUrl && this.PAYABLE_STATUSES.includes(charge.status);
  }

  protected async shareCharge(charge: RentalChargeDto): Promise<void> {
    const url = charge.checkoutUrl;
    if (!url) return;
    const nav = this.document.defaultView?.navigator;
    try {
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(url);
      } else {
        copyWithTextarea(this.document, url);
      }
      this.notifications.success('Link da cobrança copiado.');
    } catch {
      try {
        copyWithTextarea(this.document, url);
        this.notifications.success('Link da cobrança copiado.');
      } catch {
        this.notifications.push('error', 'Não foi possível copiar o link. Tente novamente.');
      }
    }
  }

  /** "Marcar como paga" no menu: a caução recebida por fora não oferece baixa. */
  protected canMarkPaidFromMenu(charge: RentalChargeDto): boolean {
    if (charge.kind === 'CAUCAO' && this.caucaoReceivedOutside()) return false;
    return this.canMarkAsPaid(charge);
  }

  /** Há ao menos um item? Sem item, o menu nem aparece (PAID/CANCELED do gateway). */
  protected hasChargeActions(charge: RentalChargeDto): boolean {
    return (
      this.canRenegotiate(charge) ||
      this.canReceiveOutside(charge) ||
      this.canViewAgreement(charge) ||
      this.canPayCharge(charge) ||
      this.canViewChargeAtGateway(charge) ||
      this.canShareCharge(charge) ||
      this.canReconcileCharge(charge) ||
      this.canRetryCharge(charge) ||
      this.canMarkPaidFromMenu(charge) ||
      this.canUnmarkAsPaid(charge) ||
      this.canCancelCaucaoCharge(charge) ||
      this.canSettleCaucaoRefund(charge) ||
      this.canAnswer(charge) ||
      this.invoiceLabel(charge) !== null
    );
  }

  /** "Resolver parcela", ou desfazer a resposta. No suporte o servidor recusa: a vencida é prova. */
  protected canAnswer(charge: RentalChargeDto): boolean {
    return !this.supportSession() && (!!charge.canResolve || !!charge.resolution?.canUndo);
  }

  /**
   * FIX-0473 — frase de EXIBIÇÃO para a linha sem "Pagar": a contestada (sem
   * ação nenhuma) e a aberta no Asaas sem link. Só lê o que o DTO já traz; não
   * cria ação nem chamada. O motorista não vê o cronograma desta tela.
   */
  protected chargeNoActionNote(charge: RentalChargeDto): string | null {
    if (this.isDriver) return null;
    if (charge.kind === 'CAUCAO' && this.caucaoReceivedOutside()) return null;
    // Sem "Sincronizar", a frase não manda usar o que a pessoa não tem.
    const sync = this.can.retry() ? ' Use “Sincronizar com o Asaas” para conferir a situação.' : '';
    if (charge.status === 'DISPUTED') {
      return 'Pagamento contestado no Asaas. Enquanto a contestação estiver aberta, esta cobrança não tem ação por aqui.';
    }
    if (this.PAYABLE_STATUSES.includes(charge.status) && !!charge.externalId && !charge.checkoutUrl) {
      return `Esta cobrança está no Asaas sem link de pagamento, por isso não há “Pagar”.${sync}`;
    }
    return null;
  }

  /**
   * Rótulo da linha do cronograma (tabela do computador e cartões do celular). Período inteiro
   * e período parcelado falam igual: "Semana 2" e "Semana 2, parcela 1 de 2" ("Dia N" / "Mês N"
   * pela frequência; "Semana 3, 1 dia de 7" se cobrada por dias). O resto é o nome das folhas.
   */
  protected rowKindLabel(charge: RentalChargeDto): string {
    return this.shortChargeName(charge);
  }

  /** O número do período na linha do cronograma, ou a letra do que não é período. */
  protected readonly rowBadge = chargeBadge;

  protected trackCharge(_: number, c: RentalChargeDto): string {
    return c.id;
  }

  /**
   * Ponte do template. Recebe a cobrança INTEIRA (e não só o status) porque o
   * atraso é derivado de `dueDate` na leitura — ver `isChargeOverdue`.
   */
  protected chargeStatusInfo(charge: RentalChargeDto): { label: string; chip: string } {
    return chargeStatusInfo(charge, this.today());
  }

  /**
   * Caução recebida por fora (`rental.caucaoPaid`) sem cobrança PAGA no Asaas:
   * a verdade é "recebida", mesmo que reste uma cobrança aberta/cancelada criada
   * antes da correção no backend. Uma cobrança PAID continua sendo exibida como
   * sempre.
   */
  protected readonly caucaoReceivedOutside = computed<boolean>(() => {
    const r = this.rental();
    if (!r?.caucaoPaid) return false;
    const cc = this.caucaoCharge();
    return cc === null || cc.status === 'CANCELED' || this.MARK_PAID_STATUSES.includes(cc.status);
  });

  /** Cobrança de caução ainda aberta no Asaas apesar de `caucaoPaid` — o dono precisa salvar o aluguel para reconciliar. */
  protected readonly caucaoStaleOpenCharge = computed<boolean>(() => {
    const cc = this.caucaoCharge();
    return this.caucaoReceivedOutside() && cc !== null && this.MARK_PAID_STATUSES.includes(cc.status);
  });

  /** Chip da linha de caução: "Recebida por fora" quando aplicável, senão o status da cobrança. */
  protected caucaoChipInfo(charge: RentalChargeDto): { label: string; chip: string } {
    if (this.caucaoReceivedOutside()) {
      return { label: 'Recebida por fora', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' };
    }
    return this.chargeStatusInfo(charge);
  }

  /**
   * Status que ainda podem ser pagos pelo link do provedor.
   *
   * `PAST_DUE` NÃO é terminal — o `checkoutUrl` do Asaas segue válido depois do
   * vencimento, e é justamente a cobrança atrasada que mais precisa do botão.
   * Gatear só em `PENDING` fazia "Pagar" sumir no instante em que vencia.
   *
   * QUEM ISTO RESGATA, concretamente: cobrança EMITIDA NO GATEWAY — ou seja, que
   * TEM `checkoutUrl` — e que o backend passou a expor como `PAST_DUE`, seja
   * porque o webhook `PAYMENT_OVERDUE` gravou, seja porque a derivação de
   * leitura (`RentalService.toChargeDto`) carimba na resposta. Inclui a parcela
   * de aluguel MANUAL (`automaticCharge=false`) que chegou ao gateway: sem
   * webhook, ela ficava `PENDING` para sempre por mais vencida que estivesse.
   *
   * QUEM ISTO NÃO RESGATA, e nunca resgatou: a linha `provider='INTERNAL'` (a
   * multa por atraso) nasce com `checkoutUrl` nulo e não tem link para abrir —
   * o conjunto `!!charge.checkoutUrl` a exclui antes e depois desta mudança.
   * Essa se acerta por "Marcar como paga". Não procure por ela aqui.
   *
   * Os DOIS `PAST_DUE` são indistinguíveis daqui, de propósito, e por isso o
   * teste é no status CRU e não no efetivo: `effectiveChargeStatus` só mapeia
   * `PENDING → PAST_DUE` e é identidade no resto, então com as DUAS pontas
   * dentro do conjunto o predicado é invariante sob a derivação — sem precisar
   * abrir um segundo relógio aqui dentro.
   */
  private readonly PAYABLE_STATUSES: ReadonlyArray<RentalChargeDto['status']> = [
    'PENDING',
    'PAST_DUE',
  ];

  protected canPayCharge(charge: RentalChargeDto): boolean {
    return this.PAYABLE_STATUSES.includes(charge.status) && !!charge.checkoutUrl;
  }

  protected canRetryCharge(charge: RentalChargeDto): boolean {
    // Ajuste (V141) nunca é gerado de novo: o backend responde 409 e o dono não quer o botão.
    if (charge.kind === 'ADJUSTMENT') return false;
    if (charge.status !== 'FAILED' || !this.can.retry()) return false;
    // Revisão 23/11 (L1) — aluguel encerrado não gera de novo (o servidor recusa), salvo a parcela
    // de acordo de aluguel concluído, que segue cobrável.
    const st = this.rental()?.status;
    const inCourse = st === 'ACTIVE' || st === 'RESERVED' || (charge.kind === 'AGREEMENT' && st === 'COMPLETED');
    if (!inCourse) return false;
    // F8 (23/11) — vencida (vencimento antes de hoje em Brasília) não é gerada de novo: ela
    // permanece em atraso, e o backend responde 409. Mesma regra, mesmo relógio.
    return !charge.dueDate || charge.dueDate >= this.today();
  }

  protected readonly retrying = signal<string | null>(null);

  // ------- Caução: marcar/desmarcar como paga (placeholder, sem charge) -------
  //
  // Quando o rental é manual (`automaticCharge=false`), tem `caucaoAmount>0`
  // e ainda NÃO existe charge CAUCAO, o operador pode marcar a caução como
  // paga direto — o backend cria a charge inline com status PAID e flipa
  // `rental.caucaoPaid=true`. Se já existe uma CAUCAO charge, o fluxo padrão
  // (`canMarkAsPaid` / `askMarkPaid`) é usado.
  protected readonly markCaucaoOpen = signal(false);
  protected readonly unmarkCaucaoOpen = signal(false);
  protected readonly caucaoBusy = signal(false);

  /**
   * Guard do botão "Marcar como paga" no branch placeholder (rental manual
   * com caução configurada e ainda sem charge CAUCAO). O backend cria a
   * charge inline com status PAID e flipa `rental.caucaoPaid=true`.
   */
  protected readonly canMarkCaucaoAsPaidPlaceholder = computed<boolean>(() => {
    const r = this.rental();
    if (!r || !this.can.charge()) return false;
    if (r.automaticCharge !== false) return false;
    if (r.caucaoAmount <= 0) return false;
    if (this.caucaoCharge()) return false;
    return !r.caucaoPaid;
  });

  /**
   * Guard do botão "Desmarcar" no branch placeholder. Só quando o rental
   * tá com `caucaoPaid=true` mas sem charge CAUCAO ativa.
   */
  protected readonly canUnmarkCaucaoPlaceholder = computed<boolean>(() => {
    const r = this.rental();
    if (!r || !this.can.charge()) return false;
    // N15 — aluguel encerrado: a caução já teve o seu desfecho (devolvida/retida); nada a desfazer.
    if (r.status !== 'ACTIVE' && r.status !== 'RESERVED') return false;
    if (r.automaticCharge !== false) return false;
    if (r.caucaoAmount <= 0) return false;
    if (this.caucaoCharge()) return false;
    return r.caucaoPaid;
  });

  /**
   * N21 — situação da caução sem linha de cobrança. No manual nada é "gerado":
   * ela está pendente até o dono marcar. "Não gerada" fica para o automático.
   */
  protected readonly caucaoPlaceholderLabel = computed<string>(() => {
    if (this.caucaoReceivedOutside()) return 'Recebida por fora';
    return this.rental()?.automaticCharge === false ? 'Pendente' : 'Não gerada';
  });

  /** Valor da caução para o dialog (em centavos). */
  protected readonly caucaoAmountCents = computed<number>(() => this.rental()?.caucaoAmount ?? 0);

  protected askMarkCaucaoAsPaid(): void {
    const r = this.rental();
    if (!r || r.automaticCharge !== false || r.caucaoAmount <= 0 || this.caucaoCharge()) return;
    this.markCaucaoOpen.set(true);
  }

  protected cancelMarkCaucaoAsPaid(): void {
    if (this.caucaoBusy()) return;
    this.markCaucaoOpen.set(false);
  }

  protected confirmMarkCaucaoAsPaid(paidAt: string): void {
    const r = this.rental();
    if (!r || this.caucaoBusy()) return;
    this.actionError.set(null);
    this.caucaoBusy.set(true);
    this.rentalService.markCaucaoAsPaid(r.id, paidAt).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.rental.set(updated);
        this.caucaoBusy.set(false);
        this.markCaucaoOpen.set(false);
        this.notifications.push('success', 'Caução marcada como paga.');
      },
      error: (err: HttpErrorResponse) => {
        this.caucaoBusy.set(false);
        this.markCaucaoOpen.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível marcar a caução como paga.'));
      },
    });
  }

  protected askUnmarkCaucaoAsPaid(): void {
    const r = this.rental();
    if (!r || r.automaticCharge !== false || !r.caucaoPaid || this.caucaoCharge()) return;
    this.unmarkCaucaoOpen.set(true);
  }

  protected cancelUnmarkCaucaoAsPaid(): void {
    if (this.caucaoBusy()) return;
    this.unmarkCaucaoOpen.set(false);
  }

  protected confirmUnmarkCaucaoAsPaid(): void {
    const r = this.rental();
    if (!r || this.caucaoBusy()) return;
    this.actionError.set(null);
    this.caucaoBusy.set(true);
    this.rentalService.unmarkCaucaoAsPaid(r.id).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.rental.set(updated);
        this.caucaoBusy.set(false);
        this.unmarkCaucaoOpen.set(false);
        this.notifications.push('success', 'Pagamento da caução desmarcado.');
      },
      error: (err: HttpErrorResponse) => {
        this.caucaoBusy.set(false);
        this.unmarkCaucaoOpen.set(false);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível desmarcar o pagamento da caução.'));
      },
    });
  }

  // ------- F5 (23/11): estorno automático da caução não confirmado pelo Asaas -------
  //
  // Mesma regra do backend (`RentalService.isCaucaoRefundPending`): aluguel encerrado, método
  // AUTOMATIC e a caução ainda paga. O dinheiro segue com a locadora até o estorno entrar.
  protected readonly caucaoRefundPending = computed<boolean>(() => {
    const r = this.rental();
    if (!r || this.isDriver) return false;
    if (r.status !== 'COMPLETED' && r.status !== 'CANCELED') return false;
    if (r.caucaoRefundMethod !== 'AUTOMATIC') return false;
    // Revisão 23/11 (H1) — o sinal da falha é o método AUTOMATIC SEM data de devolução; uma parte
    // paga que a locadora reteve (estorno parcial que deu certo) não é estorno pendente.
    if (r.caucaoRefundedAt) return false;
    return r.charges.some((c) => c.kind === 'CAUCAO' && c.status === 'PAID');
  });

  /** Itens "Tentar estorno de novo" / "Registrar devolução por fora" no menu da caução paga. */
  protected canSettleCaucaoRefund(charge: RentalChargeDto): boolean {
    return (
      this.caucaoRefundPending() &&
      this.can.charge() &&
      !this.readOnlySession() &&
      // Revisão 23/11 (L7) — a rota não está liberada na sessão de suporte em modo edição (403).
      !this.editSession() &&
      charge.kind === 'CAUCAO' &&
      charge.status === 'PAID'
    );
  }

  protected readonly settleRefundMethod = signal<'AUTOMATIC' | 'MANUAL' | null>(null);
  protected readonly settleRefundBusy = signal(false);

  protected readonly settleRefundDialogTitle = computed(() =>
    this.settleRefundMethod() === 'MANUAL'
      ? 'Registrar devolução da caução por fora?'
      : 'Tentar o estorno da caução de novo?',
  );

  protected readonly settleRefundDialogMessage = computed(() =>
    this.settleRefundMethod() === 'MANUAL'
      ? 'Confira no Asaas se o estorno não entrou antes de devolver por fora. Nós também conferimos: se o Asaas já devolveu, o registro é recusado.'
      : 'Antes, conferimos no Asaas se o estorno já entrou. Se não entrou, pedimos o estorno de novo.',
  );

  protected askSettleCaucaoRefund(method: 'AUTOMATIC' | 'MANUAL'): void {
    if (!this.caucaoRefundPending() || this.readOnlySession() || this.settleRefundBusy()) return;
    this.settleRefundMethod.set(method);
  }

  protected cancelSettleCaucaoRefund(): void {
    if (this.settleRefundBusy()) return;
    this.settleRefundMethod.set(null);
  }

  protected confirmSettleCaucaoRefund(): void {
    const r = this.rental();
    const method = this.settleRefundMethod();
    if (!r || !method || this.settleRefundBusy()) return;
    this.actionError.set(null);
    this.settleRefundBusy.set(true);
    this.rentalService.settlePendingCaucaoRefund(r.id, method).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.rental.set(updated);
        this.settleRefundBusy.set(false);
        this.settleRefundMethod.set(null);
        this.notifications.push(
          'success',
          method === 'MANUAL' ? 'Devolução da caução registrada.' : 'Estorno da caução feito no Asaas.',
        );
      },
      error: (err: HttpErrorResponse) => {
        this.settleRefundBusy.set(false);
        this.settleRefundMethod.set(null);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível resolver o estorno da caução.'),
        );
      },
    });
  }

  // ------- Marcar como paga (manual, apenas quando automaticCharge=false) -------
  protected readonly markPaidTarget = signal<RentalChargeDto | null>(null);
  protected readonly markPaidBusy = signal(false);

  private readonly MARK_PAID_STATUSES: ReadonlyArray<RentalChargeDto['status']> = [
    'PENDING',
    'PAST_DUE',
    'FAILED',
  ];

  /**
   * A baixa manual é recusada pelo backend só para cobrança QUE O GATEWAY GERENCIA
   * (tem `externalId`) num aluguel de cobrança automática — essa quem quita é o
   * webhook. Cobrança sem `externalId` nunca foi ao gateway e nunca terá webhook:
   * a multa por atraso (dívida local) e as parcelas já vencidas que o aluguel
   * registra só aqui. Para elas a baixa manual é o ÚNICO caminho, também em
   * aluguel automático. `automaticCharge` ausente é tratado como automático.
   */
  private isManuallySettleable(charge: RentalChargeDto): boolean {
    if (!this.rental() || !this.can.charge()) return false;
    // FIX-0727: cobrança com `externalId` ou link vivo é do gateway, em qualquer modo.
    return !charge.externalId && !charge.checkoutUrl;
  }

  /** Show "Marcar como paga" unless the gateway owns the charge's payment (see above). */
  protected canMarkAsPaid(charge: RentalChargeDto): boolean {
    if (!this.isManuallySettleable(charge)) return false;
    if (!this.MARK_PAID_STATUSES.includes(charge.status) && charge.status !== 'LOSS') return false;
    return (
      charge.kind === 'RENTAL_TOTAL' ||
      charge.kind === 'RENTAL_PERIOD' ||
      charge.kind === 'CAUCAO' ||
      charge.kind === 'OVERDUE_FEE' ||
      // FEAT-0573 (H3) — parcela de acordo em aluguel manual: fica só registrada e é baixada aqui.
      charge.kind === 'AGREEMENT'
    );
  }

  /** Show "Desmarcar" for PAID charges the gateway does not own (see above). */
  protected canUnmarkAsPaid(charge: RentalChargeDto): boolean {
    // FEAT-0573: recebida por fora não se desfaz (o dinheiro entrou fora do sistema e o Pix foi
    // cancelado). O item nem aparece; a recusa abaixo cobre uma tela desatualizada.
    if (charge.receivedOutside === true) return false;
    if (!this.isManuallySettleable(charge)) return false;
    // Revisão 23/11 (M3) — com o aluguel encerrado a caução já teve o seu desfecho (o servidor dá 409).
    const st = this.rental()?.status;
    if (charge.kind === 'CAUCAO' && st !== 'ACTIVE' && st !== 'RESERVED') return false;
    return charge.status === 'PAID';
  }

  protected askMarkPaid(charge: RentalChargeDto): void {
    this.markPaidTarget.set(charge);
  }

  protected cancelMarkPaid(): void {
    if (this.markPaidBusy()) return;
    this.markPaidTarget.set(null);
  }

  protected readonly markPaidEntityLabel = computed<string>(() => {
    const c = this.markPaidTarget();
    if (!c) return '';
    // N14 — o mesmo nome da tabela ("Semana 1", "Acordo 1, parcela 1 de 2"), nunca "Período 1".
    return this.shortChargeName(c);
  });

  protected readonly markPaidMinDate = computed<string | undefined>(
    () => this.rental()?.startDate,
  );

  protected readonly markPaidMaxDate = computed<string>(() => this.today());
  protected readonly markPaidDefaultDate = computed<string>(() => this.today());

  protected confirmMarkPaid(paidAt: string): void {
    const r = this.rental();
    const target = this.markPaidTarget();
    if (!r || !target || this.markPaidBusy()) return;
    this.actionError.set(null);
    this.markPaidBusy.set(true);
    this.rentalService.markChargeAsPaid(r.id, target.id, paidAt).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.markPaidBusy.set(false);
        this.markPaidTarget.set(null);
        this.replaceCharge(updated);
        this.notifications.push('success', 'Cobrança marcada como paga.');
      },
      error: (err: HttpErrorResponse) => {
        this.markPaidBusy.set(false);
        this.markPaidTarget.set(null);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível marcar a cobrança como paga.'));
        // Revisão 23/11 (M2) — "já tinha sido paga pelo link": o servidor baixou com a data real;
        // relê para a linha sair de FAILED (senão uma 2ª tentativa dá "status inelegível").
        if (['MARK_PAID_ALREADY_PAID', 'CHARGE_CHANGED'].includes(apiErrorCode(err) ?? '')) this.reloadRentalAndAgreements(r.id);
      },
    });
  }

  /** By id, in place, to keep the order of the list. */
  protected replaceCharge(updated: RentalChargeDto): void {
    this.rental.update(
      (r) => r && { ...r, charges: r.charges.map((c) => (c.id === updated.id ? updated : c)) },
    );
  }

  // ------- Desmarcar pagamento (manual, apenas quando automaticCharge=false) -------
  protected readonly unmarkPaidTarget = signal<RentalChargeDto | null>(null);
  protected readonly unmarkPaidBusy = signal(false);

  protected askUnmarkPaid(charge: RentalChargeDto): void {
    this.unmarkPaidTarget.set(charge);
  }

  protected cancelUnmarkPaid(): void {
    if (this.unmarkPaidBusy()) return;
    this.unmarkPaidTarget.set(null);
  }

  protected readonly unmarkPaidMessage = computed<string>(() => {
    const c = this.unmarkPaidTarget();
    if (!c) return '';
    // N14 — o nome da tabela: "Semana 1", "Caução".
    const period = `a cobrança ${this.shortChargeName(c)}`;
    if (c.resolution?.outcome === 'LOSS') return `Desmarcar ${period} como paga? Ela volta a ser perda.`;
    // "em aberto" e não "pendente": a cobrança volta pro estado não-pago, mas se
    // já passou do vencimento ela re-renderiza como "Atrasada", não "Pendente".
    return `Desmarcar ${period} como paga? O status voltará para em aberto e a data de pagamento será limpa.`;
  });

  protected confirmUnmarkPaid(): void {
    const r = this.rental();
    const target = this.unmarkPaidTarget();
    if (!r || !target || this.unmarkPaidBusy()) return;
    this.actionError.set(null);
    this.unmarkPaidBusy.set(true);
    this.rentalService.unmarkChargeAsPaid(r.id, target.id).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.unmarkPaidBusy.set(false);
        this.unmarkPaidTarget.set(null);
        this.replaceCharge(updated);
        this.notifications.push('success', 'Pagamento desmarcado.');
      },
      error: (err: HttpErrorResponse) => {
        this.unmarkPaidBusy.set(false);
        this.unmarkPaidTarget.set(null);
        // O backend não manda código próprio nesta recusa (contrato B6: "sem desfazer"), então a
        // frase dedicada vem do que a tela sabe: a cobrança foi registrada como recebida por fora.
        const generic = this.apiErrors.messageFor(err, 'Não foi possível desmarcar o pagamento.');
        this.actionError.set(target.receivedOutside ? UNMARK_RECEIVED_OUTSIDE_COPY : generic);
      },
    });
  }

  /**
   * "Aberta" = qualquer status que ainda represente um ciclo de cobrança vivo.
   * CANCELED/REFUNDED/RELEASED (todos terminais no backend) NÃO bloqueiam nova geração.
   */
  private readonly OPEN_CAUCAO_STATUSES: ReadonlyArray<RentalChargeDto['status']> = [
    'PENDING',
    'PAID',
    'PAST_DUE',
    'FAILED',
  ];

  // ------- Conferir no Asaas (reconciliação de UMA cobrança) -------
  //
  // O webhook é o único escritor de PAID para cobrança do gateway; webhook perdido
  // = dinheiro recebido que o sistema não registra. Este botão pergunta ao Asaas e
  // COPIA o veredito — não é baixa manual.

  /** Cobrança em consulta; só uma por vez, o backend ainda segura 30 s por cobrança. */
  protected readonly reconciling = signal<string | null>(null);

  /**
   * Resultado da última consulta, mostrado NA LINHA da cobrança: a tela é longa e
   * o banner de erro mora no topo, então uma recusa ("aguarde alguns segundos")
   * ficaria fora de vista justamente onde o usuário clicou.
   */
  protected readonly reconcileNote = signal<ReconcileNote | null>(null);

  /** Só faz sentido para cobrança que EXISTE no gateway e ainda está em aberto. */
  protected canReconcileCharge(charge: RentalChargeDto): boolean {
    return this.can.retry() && !!charge.externalId && isOpenChargeStatus(charge.status);
  }

  protected reconcileCharge(charge: RentalChargeDto): void {
    const r = this.rental();
    if (!r || this.reconciling()) return;
    this.actionError.set(null);
    this.reconcileNote.set(null);
    this.reconciling.set(charge.id);
    this.rentalService.reconcileCharge(r.id, charge.id).pipe(this.visit.ifStillOpen()).subscribe({
      next: (res) => {
        this.reconciling.set(null);
        this.reconcileNote.set({
          chargeId: charge.id,
          tone: res.outcome === 'SYNCED' ? 'success' : 'info',
          message: this.reconcileMessage(res),
        });
        this.reloadRental(r.id);
      },
      error: (err: HttpErrorResponse) => {
        this.reconciling.set(null);
        // O servidor manda a mensagem pronta (janela entre consultas, cobrança
        // sem gateway, papel); só se ela não vier cai no texto local.
        const waitFallback =
          err.status === 409 || err.status === 429
            ? 'Esta cobrança acabou de ser conferida. Aguarde alguns segundos e tente de novo.'
            : 'Não foi possível conferir a cobrança no Asaas. Tente novamente.';
        this.reconcileNote.set({
          chargeId: charge.id,
          tone: 'error',
          message: this.apiErrors.messageFor(err, waitFallback),
        });
      },
    });
  }

  private reconcileMessage(res: RentalChargeReconcileDto): string {
    if (res.outcome === 'SYNCED') {
      const label = chargeStatusInfo({ status: res.status, dueDate: null }, this.today()).label;
      return `Atualizada a partir do Asaas: a cobrança agora consta como ${label.toLowerCase()}.`;
    }
    if (res.remoteStatus === 'UNKNOWN') {
      return 'O Asaas não deu uma resposta conclusiva. Nada foi alterado.';
    }
    if (res.remoteStatus === 'PENDING') {
      return 'Conferido: o Asaas ainda mostra esta cobrança como pendente. Nada mudou.';
    }
    return 'Conferido no Asaas. Nada mudou.';
  }

  // ------- Cancelar cobrança de caução (UMA cobrança, com confirmação) -------
  //
  // Elegibilidade espelha o backend: só a CAUÇÃO, só em aberto (PENDING /
  // PAST_DUE / FAILED — `isOpenChargeStatus`, a fonte única) e não contestada
  // (DISPUTED não é "aberta"). O DTO não traz `disputedAt`: uma cobrança
  // contestada que ainda conste como PENDING é recusada pelo servidor (409).

  /** Sessão "Ver como empresa" (leitura): cancelar/gerar ficam fora, com explicação. */
  protected readonly readOnlySession = this.impersonation.readOnly;
  protected readonly cancelChargeTarget = signal<RentalChargeDto | null>(null);
  protected readonly cancelChargeNote = signal('');
  protected readonly cancelChargeBusy = signal(false);
  /** Hotfix 27/10: o mesmo diálogo serve a "cancelar" e a "cancelar e marcar recebida por fora". */
  protected readonly cancelChargeMarkReceived = signal(false);
  protected readonly cancelChargeResult = signal<{
    tone: 'success' | 'warning' | 'info' | 'error';
    message: string;
    hint: string | null;
  } | null>(null);
  protected readonly generatingCaucao = signal(false);

  // FIX-0736: o backend só cancela CAUÇÃO. Para liberar parcelas, quando ele
  // suportar, basta trocar a condição `charge.kind === 'CAUCAO'` abaixo.
  protected canCancelCaucaoCharge(charge: RentalChargeDto): boolean {
    return (
      this.can.forgive() &&
      !this.readOnlySession() &&
      charge.kind === 'CAUCAO' &&
      isOpenChargeStatus(charge.status)
    );
  }

  /**
   * Depois de cancelar, o card oferece gerar outra: caução configurada, não
   * recebida, linha da caução terminal-cancelada, aluguel ainda em curso.
   */
  protected readonly canGenerateCaucaoCharge = computed<boolean>(() => {
    const r = this.rental();
    const cc = this.caucaoCharge();
    if (!r || !cc || !this.can.charge() || this.readOnlySession()) return false;
    // F7 (23/11) — aluguel manual não vai ao Asaas, nem a caução (o backend recusa).
    if (r.automaticCharge === false) return false;
    if (cc.status !== 'CANCELED') return false;
    if (r.caucaoAmount <= 0 || r.caucaoPaid) return false;
    return r.status === 'RESERVED' || r.status === 'ACTIVE';
  });

  protected askCancelCharge(charge: RentalChargeDto, markReceived = false): void {
    if (!this.canCancelCaucaoCharge(charge) || this.cancelChargeBusy()) return;
    this.cancelChargeNote.set('');
    this.cancelChargeMarkReceived.set(markReceived);
    this.cancelChargeTarget.set(charge);
  }

  protected readonly cancelChargeDialogTitle = computed(() =>
    this.cancelChargeMarkReceived()
      ? 'Cancelar no Asaas e marcar como recebida por fora?'
      : 'Cancelar cobrança da caução?',
  );

  protected readonly cancelChargeDialogMessage = computed(() =>
    this.cancelChargeMarkReceived()
      ? 'A cobrança da caução será removida do Asaas e o link deixa de funcionar. A caução só fica como recebida por fora depois que o Asaas confirmar o cancelamento. Se o motorista já pagou pelo link, nada é cancelado. As cobranças do aluguel não mudam.'
      : 'A cobrança será removida do Asaas; se o motorista já pagou, nada é cancelado.',
  );

  protected closeCancelCharge(): void {
    if (this.cancelChargeBusy()) return;
    this.cancelChargeTarget.set(null);
  }

  protected onCancelChargeNote(event: Event): void {
    this.cancelChargeNote.set((event.target as HTMLTextAreaElement).value);
  }

  protected confirmCancelCharge(): void {
    const r = this.rental();
    const charge = this.cancelChargeTarget();
    if (!r || !charge || this.cancelChargeBusy()) return;
    this.actionError.set(null);
    this.cancelChargeResult.set(null);
    this.cancelChargeBusy.set(true);
    const markReceived = this.cancelChargeMarkReceived();
    this.rentalService
      .cancelCharge(r.id, charge.id, this.cancelChargeNote(), markReceived)
      .pipe(this.visit.ifStillOpen())
      .subscribe({
        next: (res) => {
          this.cancelChargeBusy.set(false);
          this.cancelChargeTarget.set(null);
          this.cancelChargeResult.set(this.cancelChargeOutcome(res, markReceived));
          this.reloadRental(r.id);
        },
        error: (err: HttpErrorResponse) => {
          this.cancelChargeBusy.set(false);
          this.cancelChargeTarget.set(null);
          if (isToastedBySupportEditInterceptor(err)) return;
          // O motivo REAL do servidor, no próprio card da caução (antes ia só para o
          // topo da página e, no celular, ficava fora da tela de quem tocou no botão).
          this.cancelChargeResult.set({
            tone: 'error',
            message: this.apiErrors.messageFor(
              err,
              'Não foi possível cancelar a cobrança. Tente novamente.',
            ),
            hint: markReceived ? 'A caução não foi marcada como recebida por fora.' : null,
          });
        },
      });
  }

  /** Uma frase por desfecho + o `hint` do servidor, quando houver. */
  private cancelChargeOutcome(
    res: ChargeCancelResponse,
    markReceivedRequested = false,
  ): {
    tone: 'success' | 'warning' | 'info' | 'error';
    message: string;
    hint: string | null;
  } {
    if (markReceivedRequested) {
      if (res.caucaoMarkedReceived) {
        return {
          tone: 'success',
          message:
            res.outcome === 'REMOVED_AT_GATEWAY'
              ? 'Cobrança da caução cancelada no Asaas e caução marcada como recebida por fora.'
              : 'Cobrança da caução cancelada (não havia link ativo no Asaas) e caução marcada como recebida por fora.',
          hint: res.hint?.trim() || null,
        };
      }
      const why: Partial<Record<ChargeCancelOutcome, string>> = {
        REMOVAL_PENDING_SWEEP:
          'A cobrança foi cancelada aqui, mas o Asaas ainda não confirmou a remoção do link. A caução NÃO foi marcada como recebida por fora; o sistema tenta remover de novo sozinho.',
        ALREADY_PAID:
          'O motorista já pagou esta caução pelo Asaas, então nada foi cancelado nem marcado.',
        ALREADY_CLOSED:
          'Esta cobrança já estava encerrada, então a caução NÃO foi marcada por aqui. Para registrá-la como recebida por fora, use Editar no aluguel.',
      };
      return {
        tone: res.outcome === 'ALREADY_PAID' ? 'info' : 'warning',
        message:
          why[res.outcome] ??
          'O cancelamento não foi confirmado pelo Asaas, então a caução NÃO foi marcada como recebida por fora.',
        hint: res.hint?.trim() || null,
      };
    }
    const messages: Record<
      ChargeCancelOutcome,
      { tone: 'success' | 'warning' | 'info'; text: string }
    > = {
      REMOVED_AT_GATEWAY: {
        tone: 'success',
        text: 'Cobrança da caução cancelada e removida do Asaas.',
      },
      NO_GATEWAY_LINK: {
        tone: 'success',
        text: 'Cobrança da caução cancelada. Ela não tinha vínculo com o Asaas, então nada foi removido lá.',
      },
      REMOVAL_PENDING_SWEEP: {
        tone: 'warning',
        text: 'Cobrança da caução cancelada aqui, mas a remoção no Asaas ainda está pendente. O sistema tenta de novo sozinho.',
      },
      ALREADY_CLOSED: {
        tone: 'info',
        text: 'Esta cobrança já estava encerrada. Nada foi alterado.',
      },
      ALREADY_PAID: {
        tone: 'info',
        text: 'O motorista já pagou esta cobrança, então nada foi cancelado.',
      },
    };
    const entry = messages[res.outcome] ?? {
      tone: 'info' as const,
      text: 'Pedido de cancelamento processado. Confira a situação da cobrança.',
    };
    return { tone: entry.tone, message: entry.text, hint: res.hint?.trim() || null };
  }

  protected generateCaucaoCharge(): void {
    const r = this.rental();
    if (!r || this.generatingCaucao() || !this.canGenerateCaucaoCharge()) return;
    this.actionError.set(null);
    this.cancelChargeResult.set(null);
    this.generatingCaucao.set(true);
    this.rentalService.createCaucaoCharge(r.id).pipe(this.visit.ifStillOpen()).subscribe({
      next: () => {
        this.generatingCaucao.set(false);
        this.notifications.push('success', 'Nova cobrança da caução gerada.');
        this.reloadRental(r.id);
      },
      error: (err: HttpErrorResponse) => {
        this.generatingCaucao.set(false);
        if (isToastedBySupportEditInterceptor(err)) return;
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível gerar a cobrança da caução.'),
        );
      },
    });
  }

  /** Recarrega o aluguel (cobranças inclusive) sem mexer no resto da tela. */
  private reloadRental(id: string): void {
    this.rentalService.getById(id).pipe(this.visit.whileOpen()).subscribe({
      next: (fresh: RentalResponseDto) => {
        this.rental.set(fresh);
        // Aviso de "não foi criada" só enquanto restar linha pra regerar.
        if (!fresh.charges.some((c) => c.status === 'FAILED')) this.chargeSyncNotice.set(null);
      },
    });
  }

  protected retryCharge(charge: RentalChargeDto): void {
    const r = this.rental();
    if (!r || this.retrying()) return;
    this.actionError.set(null);
    this.retrying.set(charge.id);
    this.rentalService.retryCharge(r.id, charge.id).pipe(this.visit.ifStillOpen()).subscribe({
      next: (res) => {
        this.retrying.set(null);
        this.notifications.push('success', this.retryMessage(res.outcome));
        this.reloadRental(r.id);
      },
      error: (err: HttpErrorResponse) => {
        this.retrying.set(null);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível gerar a cobrança de novo. Tente novamente.'));
      },
    });
  }

  /** Uma frase por desfecho: cada um diz algo diferente sobre o que mudou. */
  private retryMessage(outcome: RentalChargeRetryDto['outcome']): string {
    switch (outcome) {
      case 'RETRIED':
        return 'Cobrança gerada de novo. A anterior foi cancelada no Asaas e o motorista recebe o link novo.';
      case 'ALREADY_PAID':
        return 'Cobrança já estava paga no provedor — status sincronizado.';
      case 'ALREADY_REFUNDED':
        return 'Cobrança já estava reembolsada no provedor — status sincronizado.';
      case 'CANCELED':
        return 'Nada foi gerado: o aluguel não está mais em andamento ou a caução já foi recebida por fora. A cobrança foi cancelada.';
      case 'SKIPPED':
        return 'A cobrança mudou de situação enquanto era regerada, então nada foi alterado. Confira o status.';
    }
  }

  protected loadHistory(id: string): void {
    this.historyLoading.set(true);
    this.historyFailed.set(false);
    this.rentalService.history(id).pipe(this.visit.whileOpen()).subscribe({
      next: (list) => {
        this.history.set(list);
        this.historyLoading.set(false);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.historyFailed.set(true);
        this.historyLoading.set(false);
      },
    });
  }

  /**
   * Refresh history após qualquer transição de status. Chamado depois de
   * activate/cancel/complete pra manter a timeline sincronizada com o rental.
   */
  private refreshHistoryAfterTransition(): void {
    const r = this.rental();
    if (r) this.loadHistory(r.id);
  }

  protected readonly list = listReturn('/alugueis');

  // ==================================================================
  // FEAT-0573 — Cobranças flexíveis (renegociar, recebida por fora, acordo)
  //
  // Ações só com `CHARGES_FLEX` liberado para a conta (o backend recusa sem ele). Exibir o
  // que já veio nos dados (Renegociada, parcela i de N, valor riscado) não depende da chave:
  // sem plano nem acordo esses dados nem existem e a tela fica exatamente como hoje.
  // ==================================================================

  private readonly featureFlags = inject(FeatureFlagsService);
  private readonly chargesFlexApi = inject(ChargesFlexService);
  protected readonly chargesFlex = this.featureFlags.chargesFlex;

  // ------------------------------------------------------------------ V151 — renovação
  // (pranchas RenR1–R6 / RenD1). Só com `CHARGES_FLEX` (a mesma chave do `rental-new.ts`),
  // aluguel ATIVO e quem mexe em aluguéis (o backend recusa os outros e o suporte com 403).
  protected readonly canRenew = computed(
    () => this.chargesFlex() && this.can.change() && !this.editSession() && this.rental()?.status === 'ACTIVE',
  );
  protected readonly renewOpen = signal(false);
  /** A trava fechou (relido como encerrado, troca de chave): a folha não fica "aberta" por baixo. */
  private readonly renewGateWatch = effect(() => {
    if (!this.canRenew() && untracked(() => this.renewOpen())) this.renewOpen.set(false);
  });
  /** RenR6: o aviso verde depois de renovar (no lugar do "Termina em N dias"). */
  protected readonly renewedNoticeSig = signal<RentalNotice | null>(null);
  /** RenR1: "Termina em N dias, em DD/MM", ou que o fim passou e ele continua ativo. */
  protected readonly rentalNotice = computed<RentalNotice | null>(() => {
    if (!this.canRenew()) return null;
    return this.renewedNoticeSig() ?? endingNotice(this.rental()?.endDate, this.today());
  });

  protected openRenew(): void {
    if (this.canRenew()) this.renewOpen.set(true);
  }

  protected onRenewed(result: RenewedResult): void {
    const r = result.rental;
    this.rental.set(r);
    // O aviso sai do `chargeSync` da resposta: com falha ele já diz quantas a gente tenta de
    // novo (laranja), sem somar o aviso de sincronização da criação.
    this.renewedNoticeSig.set(renewedNotice(r.endDate, r.chargeSync, result.gatewayCount));
    this.loadHistory(r.id);
  }

  /** 409 de fim/estado desatualizado: relê o aluguel; a folha recalcula com o fim novo. */
  protected onRenewStale(): void {
    const id = this.rental()?.id;
    if (!id) return;
    this.rentalService.getById(id).pipe(this.visit.whileOpen()).subscribe({
      next: (r) => this.rental.set(r),
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  /** O mesmo "hoje" (fuso de negócio) dos chips, para as folhas. */
  protected readonly flexToday = computed(() => this.today());

  /** Acordos do aluguel (`GET .../agreements`), só carregados com a chave ligada. */
  protected readonly agreements = signal<AgreementDto[]>([]);

  private loadAgreements(r: RentalResponseDto): void {
    if (!this.chargesFlex() || !this.can.seesMoney()) return;
    const hasAny = r.charges.some(
      (c) => c.kind === 'AGREEMENT' || c.status === 'RENEGOTIATED' || !!c.renegotiatedInAgreementId,
    );
    if (!hasAny) {
      this.agreements.set([]);
      return;
    }
    this.chargesFlexApi.listAgreements(r.id).pipe(this.visit.whileOpen()).subscribe({
      next: (list) => this.agreements.set(list ?? []),
      // Só enfeita o rótulo do vínculo ("Acordo de 02/12"); sem a lista, o vínculo diz "Ver acordo".
      error: (err: unknown) => this.apiErrors.claim(err),
    });
  }

  private flexActionsAllowed(): boolean {
    const r = this.rental();
    return this.chargesFlex() && !!r && !this.readOnlySession() && r.status !== 'CANCELED';
  }

  /**
   * "Renegociar": aberta e de tipo aceito (caução, período, total, parcela de acordo). Manual também.
   * F14 (dono, 23/11: "Bloquear") — só aluguel em curso (reservado ou ativo); concluído e cancelado não.
   */
  protected canRenegotiate(charge: RentalChargeDto): boolean {
    const status = this.rental()?.status;
    if (status !== 'ACTIVE' && status !== 'RESERVED') return false;
    return this.can.forgive() && this.flexActionsAllowed() && isRenegotiableCharge(charge);
  }

  /**
   * "Recebida por fora": só aluguel com cobrança automática (no manual tudo já é recebido
   * por fora, e lá a ação é "Marcar como paga"). A caução já recebida por fora não oferece.
   */
  protected canReceiveOutside(charge: RentalChargeDto): boolean {
    const r = this.rental();
    if (!this.can.charge() || !this.flexActionsAllowed()) return false;
    if (!r || r.automaticCharge === false) return false;
    if (charge.kind === 'CAUCAO' && this.caucaoReceivedOutside()) return false;
    return isReceivableOutsideCharge(charge);
  }

  /** "Ver acordo": a cobrança entrou num acordo ou nasceu de um. */
  protected canViewAgreement(charge: RentalChargeDto): boolean {
    return this.chargesFlex() && !this.isDriver && !!this.agreementIdOf(charge);
  }

  private agreementIdOf(charge: RentalChargeDto): string | null {
    return charge.renegotiatedInAgreementId ?? charge.agreementId ?? null;
  }

  /** Texto do vínculo na linha: "Acordo de 02/12" (ou "Ver acordo" sem a lista). */
  protected agreementLinkLabel(charge: RentalChargeDto): string {
    const id = this.agreementIdOf(charge);
    const a = id ? this.agreements().find((x) => x.id === id) : null;
    const seq = a?.seq ?? charge.renegotiatedInAgreementSeq ?? charge.agreementSeq ?? null;
    // O dia em Brasília: o `slice` do texto UTC adianta o dia de quem fechou o acordo à noite.
    const day = businessDayOf(a?.createdAt);
    if (day) return `${agreementName(seq)} de ${brDayMonth(day)}`;
    return seq && seq > 1 ? `Ver ${agreementName(seq).toLowerCase()}` : 'Ver acordo';
  }

  /** O valor cheio riscado ao lado do valor com desconto. */
  protected originalAmount(charge: RentalChargeDto): number | null {
    const before = charge.resolution?.originalAmountCents ?? 0;
    if (before > charge.amount) return before;
    // O valor cheio é do PERÍODO inteiro. Numa parcela (N > 1) o backend põe o desconto todo
    // na 1ª, e riscar "R$ 316,66" nela mostraria um preço que nunca existiu.
    if ((charge.instalmentCount ?? 1) > 1) return null;
    const o = charge.originalAmountCents;
    return typeof o === 'number' && o > charge.amount ? o : null;
  }

  /** "Recebida por fora" ao lado do chip Pago (cobrança registrada pela locadora). */
  protected receivedOutsideTag(charge: RentalChargeDto): boolean {
    return charge.status === 'PAID' && charge.receivedOutside === true;
  }

  /** Quem registrou o pagamento — só com a chave ligada (sem ela, a linha fica como hoje). */
  protected settledByLine(charge: RentalChargeDto): string | null {
    if (!this.chargesFlex() || charge.status !== 'PAID' || !charge.settledBy?.name) return null;
    // A perda paga depois diz os dois juntos, em `app-charge-resolution-note`.
    if (charge.resolution?.outcome === 'LOSS') return null;
    return charge.receivedOutside
      ? `Registrada por ${charge.settledBy.name}`
      : `Marcada como paga por ${charge.settledBy.name}`;
  }

  /** Cartão "Renegociado": soma do que saiu de cobrança por acordo (caução inclusive). */
  protected readonly renegotiatedCents = computed<number>(() =>
    renegotiatedTotalCents(this.rental()?.charges ?? []),
  );

  /**
   * N15 — o desfecho da caução no aluguel encerrado, no card Caução: "Devolvida por fora ·
   * R$ 800,00 · 23/11", "Devolvida pelo Asaas · …" ou "Retida pelo locador". O estorno automático
   * não confirmado tem o aviso próprio (F5).
   */
  protected readonly caucaoRefundState = computed<string | null>(() => {
    const r = this.rental();
    if (!r || (r.status !== 'COMPLETED' && r.status !== 'CANCELED')) return null;
    if ((r.caucaoAmount ?? 0) <= 0 || this.caucaoRefundPending()) return null;
    if (r.caucaoRefundMethod === 'NONE') return 'Retida pelo locador';
    if (r.caucaoRefundMethod !== 'MANUAL' && r.caucaoRefundMethod !== 'AUTOMATIC') return null;
    const how = r.caucaoRefundMethod === 'MANUAL' ? 'Devolvida por fora' : 'Devolvida pelo Asaas';
    const parts = [how];
    if (r.caucaoRefundedAmount != null && r.caucaoRefundedAmount > 0) parts.push(this.formatCurrency(r.caucaoRefundedAmount));
    if (r.caucaoRefundedAt) parts.push(brDate(r.caucaoRefundedAt.slice(0, 10)).slice(0, 5));
    return parts.join(this.next() ? ', ' : ' · ');
  });

  /** N10 — quanto da caução entrou num acordo (as linhas CAUCAO renegociadas). */
  protected readonly caucaoInAgreementCents = computed<number>(() =>
    (this.rental()?.charges ?? [])
      .filter((c) => c.kind === 'CAUCAO' && c.status === 'RENEGOTIATED')
      .reduce((a, c) => a + (c.amount ?? 0), 0),
  );

  protected readonly renegotiatedCaption = computed<string>(() => {
    const n = (this.rental()?.charges ?? []).filter((c) => c.status === 'RENEGOTIATED').length;
    return n === 1 ? '1 cobrança virou acordo' : `${n} cobranças viraram acordo`;
  });

  /** Nome curto da cobrança para as folhas ("Semana 2", "Caução", "Acordo, parcela 1 de 4"). */
  protected shortChargeName(charge: RentalChargeDto): string {
    return shortChargeName(charge, this.rental()?.billingFrequency, rentalUsedSuffix(this.rental(), charge));
  }

  private dueSentence(charge: RentalChargeDto): string {
    if (!charge.dueDate) return 'Sem vencimento';
    return charge.dueDate < this.today()
      ? `Venceu em ${brDate(charge.dueDate)}`
      : `Vence em ${brDate(charge.dueDate)}`;
  }

  protected readonly flexSheetSubtitle = computed(() => {
    const name = this.driverNameSig();
    const plate = this.vehiclePlate();
    return [name !== '—' ? name : '', plate !== '—' ? plate : ''].filter(Boolean).join(' · ') || null;
  });

  // ------- Renegociar (jornada D / H3) -------
  protected readonly renegotiateFor = signal<string | null>(null);

  protected readonly renegotiateOptions = computed<RenegotiableOption[]>(() => {
    const r = this.rental();
    if (!r) return [];
    const caucao = r.charges.filter((c) => c.kind === 'CAUCAO');
    return [...caucao, ...this.scheduleCharges()]
      .filter((c) => isRenegotiableCharge(c))
      .map((c) => ({
        charge: c,
        label: this.shortChargeName(c),
        dueLabel: this.dueSentence(c),
        chip: this.chargeStatusInfo(c),
      }));
  });

  protected askRenegotiate(charge: RentalChargeDto): void {
    if (!this.canRenegotiate(charge)) return;
    this.renegotiateFor.set(charge.id);
  }

  protected onRenegotiateClosed(): void {
    this.renegotiateFor.set(null);
  }

  protected onAgreementCreated(agreement: AgreementDto): void {
    const r = this.rental();
    const n = agreement.instalments?.length ?? 0;
    const manual = r?.automaticCharge === false;
    this.notifications.push(
      'success',
      manual || n === 0
        ? 'Acordo criado.'
        : n === 1
          ? 'Acordo criado. A parcela já está com o motorista.'
          : `Acordo criado. As ${n} parcelas já estão com o motorista.`,
    );
    if (agreement.chargeSync && agreement.chargeSync.failed > 0) {
      this.chargeSyncNotice.set(agreement.chargeSync);
    }
    if (r) this.reloadRentalAndAgreements(r.id);
  }

  protected onFlexStale(): void {
    const r = this.rental();
    if (r) this.reloadRentalAndAgreements(r.id);
  }

  private reloadRentalAndAgreements(id: string): void {
    this.rentalService.getById(id).pipe(this.visit.whileOpen()).subscribe({
      next: (fresh: RentalResponseDto) => {
        this.rental.set(fresh);
        this.loadAgreements(fresh);
      },
    });
  }

  // ------- Ver acordo (jornada D7) -------
  protected readonly agreementSheetId = signal<string | null>(null);
  /** Lista de um item: o `@for` recria a folha quando a cadeia troca de acordo. */
  protected readonly agreementSheetKeys = computed(() => {
    const id = this.agreementSheetId();
    return id ? [id] : [];
  });

  protected openAgreementFor(charge: RentalChargeDto): void {
    const id = this.agreementIdOf(charge);
    if (id && this.chargesFlex()) this.agreementSheetId.set(id);
  }

  protected openAgreement(id: string): void {
    this.agreementSheetId.set(id);
  }

  protected onAgreementSheetClosed(id: string): void {
    if (this.agreementSheetId() === id) this.agreementSheetId.set(null);
  }

  // ------- Recebida por fora (jornada E) -------
  protected readonly receivedOutsideTarget = signal<RentalChargeDto | null>(null);
  protected readonly receivedOutsideSheetOpen = signal(false);
  protected readonly receivedOutsideDraft = signal<ReceivedOutsideRequestDto | null>(null);
  protected readonly receivedOutsideConfirmOpen = signal(false);
  protected readonly receivedOutsideBusy = signal(false);
  /**
   * A data foi recusada pelo servidor (`RECEIVED_OUTSIDE_DATE`): a folha reabre com o que já
   * estava preenchido e a mensagem mapeada aparece no próprio campo. A regra de qual data vale
   * é do servidor; a tela só barra a data futura.
   */
  protected readonly receivedOutsideDateError = signal<string | null>(null);

  /** N7 — recusa do servidor que não é da data: aparece dentro da folha, que reabre com o rascunho. */
  protected readonly receivedOutsideServerError = signal<string | null>(null);

  protected readonly receivedOutsideMinDate = computed(() => rentalCreatedDay(this.rental()));

  protected readonly receivedOutsideSubtitle = computed(() => {
    const c = this.receivedOutsideTarget();
    return c ? `${this.shortChargeName(c)} · ${this.dueSentence(c).toLowerCase()}` : null;
  });

  protected readonly receivedOutsideMessage = computed(() => {
    const c = this.receivedOutsideTarget();
    const d = this.receivedOutsideDraft();
    if (!c || !d) return '';
    const reason = RECEIVED_OUTSIDE_REASON_OPTIONS.find((o) => o.value === d.reason)?.label ?? '';
    return (
      `${this.shortChargeName(c)} · ${this.formatCurrency(c.amount)} · recebida em ` +
      `${brDate(d.receivedOn)} · ${reason}. Não dá para desfazer.`
    );
  });

  protected askReceivedOutside(charge: RentalChargeDto): void {
    if (!this.canReceiveOutside(charge)) return;
    this.receivedOutsideDraft.set(null);
    this.receivedOutsideDateError.set(null);
    this.receivedOutsideServerError.set(null);
    this.receivedOutsideTarget.set(charge);
    this.receivedOutsideSheetOpen.set(true);
  }

  protected onReceivedOutsideSubmitted(draft: ReceivedOutsideRequestDto): void {
    this.receivedOutsideServerError.set(null);
    this.receivedOutsideDraft.set(draft);
    this.receivedOutsideConfirmOpen.set(true);
  }

  protected onReceivedOutsideSheetClosed(): void {
    this.receivedOutsideSheetOpen.set(false);
    if (!this.receivedOutsideConfirmOpen()) this.receivedOutsideTarget.set(null);
  }

  /** "Voltar" no diálogo: reabre a folha com o que já foi preenchido. */
  protected backToReceivedOutsideSheet(): void {
    if (this.receivedOutsideBusy()) return;
    this.receivedOutsideConfirmOpen.set(false);
    this.receivedOutsideSheetOpen.set(true);
  }

  protected confirmReceivedOutside(): void {
    const r = this.rental();
    const c = this.receivedOutsideTarget();
    const d = this.receivedOutsideDraft();
    if (!r || !c || !d || this.receivedOutsideBusy()) return;
    this.actionError.set(null);
    this.receivedOutsideBusy.set(true);
    this.chargesFlexApi.receivedOutside(r.id, c.id, d).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.receivedOutsideBusy.set(false);
        this.receivedOutsideConfirmOpen.set(false);
        this.receivedOutsideTarget.set(null);
        this.receivedOutsideDraft.set(null);
        this.replaceCharge(updated);
        this.notifications.push('success', `${this.shortChargeName(c)} registrada como recebida por fora.`);
      },
      error: (err: HttpErrorResponse) => {
        this.receivedOutsideBusy.set(false);
        this.receivedOutsideConfirmOpen.set(false);
        const code = apiErrorCode(err);
        // N7 — a recusa volta para DENTRO da folha, com o que foi digitado (o rascunho fica):
        // a da data no próprio campo; as outras num aviso na folha. Só "já paga pelo Pix"
        // fecha e atualiza a lista, porque não há mais o que registrar.
        if (code === 'RECEIVED_OUTSIDE_DATE' || code === 'RECEIVED_OUTSIDE_BEFORE_CREATED') {
          this.apiErrors.claim(err);
          this.receivedOutsideDateError.set(RECEIVED_OUTSIDE_ERROR_MESSAGES[code]);
          this.receivedOutsideServerError.set(null);
          this.receivedOutsideSheetOpen.set(true);
          return;
        }
        if (code !== 'RECEIVED_OUTSIDE_ALREADY_PAID') {
          this.apiErrors.claim(err);
          const server = this.apiErrors.messageFor(err, 'Não foi possível registrar o recebimento.');
          this.receivedOutsideDateError.set(null);
          this.receivedOutsideServerError.set(flexErrorMessage(err, RECEIVED_OUTSIDE_ERROR_MESSAGES, server));
          this.receivedOutsideSheetOpen.set(true);
          return;
        }
        this.receivedOutsideTarget.set(null);
        const server = this.apiErrors.messageFor(err, 'Não foi possível registrar o recebimento.');
        this.actionError.set(flexErrorMessage(err, RECEIVED_OUTSIDE_ERROR_MESSAGES, server));
        this.reloadRentalAndAgreements(r.id);
      },
    });
  }
}

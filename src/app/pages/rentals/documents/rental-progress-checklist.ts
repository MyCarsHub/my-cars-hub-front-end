import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { EaseHeight } from '../../../components/core/ease-height/ease-height';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { VehicleThumbSource } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { UiNext } from '../../../services/ui-next.service';
import { RentalContractSource, RentalResponseDto, RentalStatus } from '../../../types/rental.types';
import { businessDayOf } from '../charges-flex/charges-flex';
import { RentalService } from '../rental.service';
import { RentalContractCard } from './rental-contract-card';
import { RentalInspectionCard } from './rental-inspection-card';
import { RentalInventoryCheck } from './inventory/rental-inventory-check';
import { RentalPhotoRouteService, routeProgress } from './rental-photo-route';
import { ProgressFacts, Step, StepBadge, StepKey, StepState, openByDefault } from './rental-progress';
import { RentalProgressNext } from './rental-progress-next';

const STEP_TO_QUERY: Record<StepKey, string> = {
  RESERVED: 'reserved',
  CONTRACT: 'contract',
  CHECKIN: 'checkin',
  ACTIVATE: 'activate',
  CHECKOUT: 'checkout',
};

/**
 * Checklist "onboarding-style" com 5 etapas do rental — agora em accordion.
 * Cada linha expande inline pra revelar o card correspondente (contrato,
 * check-in, check-out). Deep-link via {@code ?step=} controla qual linha
 * está expandida (não faz scroll).
 *
 * Fonte dos dados: {@link RentalService.rentalState} — snapshot cacheado
 * por rentalId, compartilhado com os cards internos.
 */
@Component({
  selector: 'app-rental-progress-checklist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LoadFailed,
    NgTemplateOutlet,
    PageCard,
    RentalContractCard,
    RentalInspectionCard,
    RentalInventoryCheck,
    RentalProgressNext,
  ],
  host: { class: 'block' },
  hostDirectives: [EaseHeight],
  template: `
    <!-- The panel of a step, one for both looks. The new one asks for a half at a time (view). -->
    <ng-template #panelTpl let-step let-view="view">
      @switch (step.panel) {
        @case ('contract') {
          <app-rental-contract-card
            [rentalId]="rentalId()"
            [contractSource]="contractSource()"
            [justLoaded]="openedAlone()"
          />
        }
        @case ('checkin') {
          @if (view !== 'items') { <app-rental-inspection-card [rentalId]="rentalId()" [vehicleId]="vehicleId()" kind="CHECKIN" [justLoaded]="openedAlone()" /> }
          @if (view !== 'photos' && vehicleId(); as vid) { <app-rental-inventory-check [rentalId]="rentalId()" [vehicleId]="vid" [status]="status()" kind="CHECKIN" /> }
        }
        @case ('checkout') {
          @if (view !== 'items') { <app-rental-inspection-card [rentalId]="rentalId()" [vehicleId]="vehicleId()" kind="CHECKOUT" [justLoaded]="openedAlone()" /> }
          @if (view !== 'photos' && vehicleId(); as vid) { <app-rental-inventory-check [rentalId]="rentalId()" [vehicleId]="vid" [status]="status()" kind="CHECKOUT" /> }
        }
      }
    </ng-template>
    @if (failed()) {
      <app-load-failed
        class="mb-4" [canGoBack]="false" data-testid="progress-failed"
        message="Não foi possível carregar o contrato e as vistorias." (retry)="retry()"
      />
    }
    @if (failed() && loading()) {
      <!-- Nothing was read: a step drawn now would ask for a contract that may be signed. -->
    } @else if (next()) {
      <app-rental-progress-next
        [loading]="loading()" [status]="status()" [steps]="steps()" [facts]="facts()" [open]="openSteps()" [asked]="asked()"
        [vehicle]="vehicle()" [checkin]="photoCounts().checkin" [checkout]="photoCounts().checkout"
        [panel]="panelTpl" (toggled)="toggleNext($event)"
      />
    } @else {
    <app-page-card title="Progresso do aluguel">
      <ol class="p-4 sm:p-6 space-y-3">
        @for (step of steps(); track step.key) {
          @if (step.visible) {
            <li
              class="rounded-xl border transition-colors overflow-hidden"
              [class.border-emerald-200]="step.state === 'done'" [class.dark:border-emerald-500/30]="step.state === 'done'"
              [class.bg-emerald-50]="step.state === 'done'" [class.dark:bg-emerald-500/10]="step.state === 'done'"
              [class.border-edge]="step.state !== 'done'"
              [class.bg-surface]="step.state !== 'done'"
            >
              <div class="flex flex-col sm:flex-row sm:items-center gap-3 p-3">
                <button
                  type="button"
                  (click)="toggle(step)"
                  [disabled]="step.panel === null || step.state === 'blocked'"
                  [attr.aria-expanded]="step.panel !== null ? (isExpanded(step) ? 'true' : 'false') : null"
                  [attr.aria-controls]="step.panel !== null ? 'panel-' + step.key : null"
                  [attr.id]="'header-' + step.key"
                  class="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[44px] rounded-lg disabled:cursor-default"
                >
                  <span
                    class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                    [class.bg-emerald-500]="step.state === 'done'"
                    [class.bg-amber-500]="step.state === 'progress'"
                    [class.!bg-surface-strong]="step.state === 'pending' || step.state === 'blocked'"
                    [class.!text-fg-subtle]="step.state === 'pending' || step.state === 'blocked'"
                  >
                    @if (step.state === 'done') {
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="3"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    } @else {
                      <span class="text-xs font-semibold" aria-hidden="true">{{ stepNumber(step.key) }}</span>
                    }
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <p
                        class="text-sm font-semibold"
                        [class.text-emerald-900]="step.state === 'done'" [class.dark:text-emerald-200]="step.state === 'done'"
                        [class.text-fg]="step.state !== 'done'"
                      >
                        {{ step.title }}
                      </p>
                      @if (step.badge; as badge) {
                        <span
                          class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold"
                          [class.bg-chip-neutral]="badge.tone === 'neutral'"
                          [class.text-fg-soft]="badge.tone === 'neutral'"
                          [class.bg-amber-100]="badge.tone === 'amber'" [class.dark:bg-amber-500/15]="badge.tone === 'amber'"
                          [class.text-amber-800]="badge.tone === 'amber'" [class.dark:text-amber-200]="badge.tone === 'amber'"
                          [class.bg-emerald-100]="badge.tone === 'emerald'" [class.dark:bg-emerald-500/15]="badge.tone === 'emerald'"
                          [class.text-emerald-800]="badge.tone === 'emerald'" [class.dark:text-emerald-200]="badge.tone === 'emerald'"
                          [class.bg-rose-100]="badge.tone === 'red'" [class.dark:bg-rose-500/15]="badge.tone === 'red'"
                          [class.text-rose-800]="badge.tone === 'red'" [class.dark:text-rose-200]="badge.tone === 'red'"
                        >
                          {{ sentence(badge.label) }}
                        </span>
                      }
                    </div>
                    <p
                      [attr.id]="'desc-' + step.key"
                      class="text-xs mt-0.5"
                      [class.text-emerald-700]="step.state === 'done'" [class.dark:text-emerald-300]="step.state === 'done'"
                      [class.text-amber-700]="step.state === 'progress'" [class.dark:text-amber-300]="step.state === 'progress'"
                      [class.text-fg-subtle]="step.state === 'pending' || step.state === 'blocked'"
                    >
                      {{ step.description }}
                    </p>
                  </div>
                  @if (step.panel !== null) {
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                      class="shrink-0 text-fg-faint transition-transform duration-200"
                      [style.transform]="isExpanded(step) ? 'rotate(180deg)' : 'rotate(0deg)'"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  }
                </button>
                @if (step.showActionButton && step.state !== 'done' && step.actionKind === 'activate') {
                  <!--
                    Ativar aluguel é AZUL em todos os caminhos — token
                    --color-rental-action-*, exclusivo deste fluxo (styles.css).
                  -->
                  <button
                    type="button"
                    (click)="handleAction(step)"
                    class="w-full sm:w-auto shrink-0 inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[44px] bg-rental-action-600 hover:bg-rental-action-700 text-white"
                  >
                    {{ step.actionLabel }}
                  </button>
                }
              </div>
              @if (isExpanded(step) && step.panel !== null) {
                <div
                  [attr.id]="'panel-' + step.key"
                  [attr.aria-labelledby]="'header-' + step.key"
                  role="region"
                  class="bg-surface p-3 sm:p-4"
                >
                  <ng-container [ngTemplateOutlet]="panelTpl" [ngTemplateOutletContext]="{ $implicit: step, view: null }" />
                </div>
              }
            </li>
          }
        }
      </ol>
    </app-page-card>
    }
  `,
})
export class RentalProgressChecklist implements OnInit {
  /** Rótulo do chip em caixa normal: só a primeira letra maiúscula. */
  protected sentence(label: string): string {
    return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
  }

  private readonly rentalService = inject(RentalService);
  private readonly photoRoutes = inject(RentalPhotoRouteService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  readonly rentalId = input.required<string>();
  /** O veículo do aluguel: o card de vistoria pede por ele o roteiro de fotos (carro ou moto). */
  readonly vehicleId = input<string | null>(null);
  readonly status = input.required<RentalStatus>();
  readonly automaticCharge = input<boolean | undefined>(false);
  /** Repassado ao card de contrato — habilita o botão "Já Assinado" só em MANUAL. */
  readonly contractSource = input<RentalContractSource | null>(null);
  /** O motorista acompanha o checklist, mas não ativa o aluguel: o backend recusa. */
  readonly canActivateAction = input(true);
  /**
   * N20 — o aluguel passou por ATIVO (histórico de status). Um CANCELADO que foi
   * ativado e encerrado antes do fim teve a locação iniciada; sem isso o passo
   * voltava a "não iniciado".
   */
  readonly wasActivated = input(false);

  /** What the new look tells besides the steps: who has the car, since when, and its picture. */
  readonly rental = input<RentalResponseDto | null>(null);
  readonly driverName = input('');
  readonly vehicle = input<VehicleThumbSource>({});
  readonly today = input('');

  readonly activateRequested = output<void>();

  protected readonly next = inject(UiNext).on;

  /** Accordion: apenas uma linha expandida por vez. */
  protected readonly expandedStep = signal<StepKey | null>(null);
  /** The step the address asked for (`?step=`). */
  protected readonly asked = signal<StepKey | null>(null);
  /** New look: what the person opened and closed; before that, the steps still in hand are open. */
  protected readonly chosen = linkedSignal<string, ReadonlySet<StepKey> | null>({
    source: () => this.rentalId(),
    computation: () => null,
  });
  /**
   * Settled by the first read and never again in the same visit: starting the rental or getting the
   * contract would otherwise close a card in use, with its photos on their way.
   */
  private readonly firstOpen = computed<ReadonlySet<StepKey>>(() => {
    this.rentalId();
    if (this.loading()) return new Set();
    return untracked(() => openByDefault(this.steps(), this.status()));
  });
  /** A card that opened without a tap uses the read the checklist just made, not a second one. */
  protected readonly openedAlone = computed(() => this.next() && this.chosen() === null);
  protected readonly openSteps = computed<ReadonlySet<StepKey>>(() => {
    const asked = this.asked();
    return this.chosen() ?? (asked ? new Set([asked]) : this.firstOpen());
  });

  /** Snapshot compartilhado (docs + fotos + assinatura) mantido pelo service. */
  private readonly snapshot = computed(() => this.rentalService.rentalState(this.rentalId())());
  protected readonly loading = computed(() => this.snapshot() === null);
  protected readonly failed = computed(() => this.rentalService.rentalStateFailed(this.rentalId())());

  protected readonly photoCounts = computed(() => {
    const snap = this.snapshot();
    const route = this.photoRoutes.route(this.vehicleId())();
    return {
      checkin: routeProgress(route, snap?.checkinPhotos ?? []),
      checkout: routeProgress(route, snap?.checkoutPhotos ?? []),
    };
  });

  protected readonly facts = computed<ProgressFacts>(() => {
    const snap = this.snapshot();
    const rental = this.rental();
    return {
      status: this.status(),
      driverName: this.driverName(),
      createdAt: rental?.createdDate ?? null,
      pickup: rental?.pickupDate ?? rental?.startDate ?? null,
      since: businessDayOf(rental?.activatedAt) ?? rental?.startDate ?? null,
      today: this.today(),
      automaticCharge: this.automaticCharge() === true,
      operator: this.canActivateAction(),
      contract: snap?.documents.find((d) => d.kind === 'CONTRACT') ?? null,
      signature: snap?.contractSignature ?? null,
      photos: this.photoCounts().checkin,
    };
  });

  constructor() {
    // Garante que o snapshot seja carregado sempre que o rentalId mudar.
    effect(() => {
      const id = this.rentalId();
      if (id) this.rentalService.loadRentalState(id);
    });
    // O roteiro de fotos do veículo (carro 18; moto 12 + 2 opcionais) — a mesma leitura que
    // os cards de vistoria usam. Sem resposta, o checklist fica no de carro, como sempre.
    effect(() => this.photoRoutes.load(this.vehicleId()));
  }

  protected readonly steps = computed<Step[]>(() => {
    const snap = this.snapshot();
    const docs = snap?.documents ?? [];
    const status = this.status();
    /** Who only follows reads what is missing, not an order to do it. */
    const operator = this.canActivateAction();
    const contractDoc = docs.find((d) => d.kind === 'CONTRACT');
    const signature = snap?.contractSignature ?? null;
    const contractSigned = !!contractDoc && signature?.status === 'SIGNED';
    const contractAwaitingSignature =
      !!contractDoc &&
      (signature?.status === 'PENDING' ||
        signature?.status === 'REFUSED' ||
        signature?.status === 'EXPIRED');
    const checkinPdfDone = docs.some((d) => d.kind === 'CHECKIN');
    // CARRO: todas as fotos sobre o roteiro do lado (routeProgress). MOTO: só as obrigatórias sobre as do
    // roteiro — uma opcional (banco, baú) nunca conta nem falta.
    const { checkin, checkout } = this.photoCounts();
    const checkinPhotoCount = checkin.done;
    const checkoutPdfDone = docs.some((d) => d.kind === 'CHECKOUT');
    const checkoutPhotoCount = checkout.done;
    const startedThenCanceled = status === 'CANCELED' && this.wasActivated();
    const isActive = status === 'ACTIVE' || status === 'COMPLETED' || startedThenCanceled;
    const isCompleted = status === 'COMPLETED' || startedThenCanceled;
    const canActivateManually = status === 'RESERVED' && this.automaticCharge() === false;
    /**
     * RESERVED + cobrança automática: a ativação chega pelo webhook do Asaas.
     * Não é punição — é espera. Mesmo vocabulário do badge da listagem
     * (`rentals-list.html` → "Aguardando pagamento").
     */
    const awaitingPayment = status === 'RESERVED' && this.automaticCharge() === true;
    /**
     * Todo aluguel RESERVED pode ser marcado como ativo — mesma regra do CTA da
     * página (`rental-detail.canActivate`). Não há pré-condição de pagamento:
     * com cobrança automática o webhook normalmente ativa sozinho, mas ativar à
     * mão continua sendo uma ação legítima do dono.
     */
    const canActivate = status === 'RESERVED';

    const contractState: StepState = contractSigned
      ? 'done'
      : contractDoc
        ? 'progress'
        : 'pending';
    const contractDescription = contractSigned
      ? 'Contrato assinado por todos os signatários.'
      : contractAwaitingSignature
        ? signature?.status === 'REFUSED'
          ? 'Assinatura recusada — reenvie para os signatários.'
          : signature?.status === 'EXPIRED'
            ? 'Link de assinatura expirou — reenvie para os signatários.'
            : 'Aguardando assinatura dos signatários…'
        : contractDoc
          ? operator
            ? 'PDF enviado. Solicite a assinatura eletrônica.'
            : 'PDF enviado. Falta a assinatura.'
          : operator
            ? 'Anexe o PDF assinado do contrato de locação.'
            : 'Nenhum contrato enviado ainda.';

    const contractBadge: StepBadge | null = !contractDoc
      ? null
      : contractSigned
        ? { label: 'assinado', tone: 'emerald' }
        : { label: 'aguardando assinatura', tone: 'amber' };

    const checkinState: StepState = checkinPdfDone
      ? 'done'
      : checkinPhotoCount > 0
        ? 'progress'
        : 'pending';
    const checkinBadge: StepBadge | null =
      checkinPhotoCount === 0
        ? { label: 'aguardando fotos', tone: 'amber' }
        : checkinPdfDone
          ? { label: 'PDF gerado', tone: 'emerald' }
          : checkinPhotoCount >= checkin.total
            ? { label: `${checkin.total}/${checkin.total} fotos`, tone: 'emerald' }
            : { label: `${checkinPhotoCount}/${checkin.total} fotos`, tone: 'amber' };

    const checkoutState: StepState = checkoutPdfDone
      ? 'done'
      : checkoutPhotoCount > 0
        ? 'progress'
        : 'pending';
    const checkoutBadge: StepBadge | null =
      checkoutPhotoCount === 0
        ? { label: 'aguardando fotos', tone: 'amber' }
        : checkoutPdfDone
          ? { label: 'PDF gerado', tone: 'emerald' }
          : checkoutPhotoCount >= checkout.total
            ? { label: `${checkout.total}/${checkout.total} fotos`, tone: 'emerald' }
            : { label: `${checkoutPhotoCount}/${checkout.total} fotos`, tone: 'amber' };

    const activateState: StepState = isActive ? 'done' : canActivate ? 'pending' : 'blocked';
    const activateBadge: StepBadge | null = startedThenCanceled
      ? { label: 'iniciado', tone: 'emerald' }
      : isActive
      ? { label: 'ativo', tone: 'emerald' }
      : canActivateManually
        ? { label: 'pronto', tone: 'amber' }
        : awaitingPayment
          ? { label: 'aguardando pagamento', tone: 'amber' }
          : { label: 'não iniciado', tone: 'neutral' };

    return [
      {
        key: 'RESERVED',
        title: 'Reserva criada',
        description: 'Aluguel registrado como RESERVADO.',
        state: 'done',
        visible: true,
        panel: null,
        badge: null,
        showActionButton: false,
        actionLabel: '',
        actionKind: 'activate',
      },
      {
        key: 'CONTRACT',
        title: 'Contrato',
        description: contractDescription,
        state: contractState,
        visible: true,
        panel: 'contract',
        badge: contractBadge,
        showActionButton: false,
        actionLabel: '',
        actionKind: 'activate',
      },
      {
        key: 'CHECKIN',
        title: 'Vistoria de retirada',
        description: checkinPdfDone
          ? 'Laudo em PDF gerado.'
          : checkinPhotoCount > 0
            ? `${checkinPhotoCount} de ${checkin.total} fotos enviadas.${operator ? ' Gere o PDF quando terminar.' : ''}`
            : operator
              ? `Fotografe os ${checkin.total} ângulos do veículo e gere o laudo.`
              : 'Nenhuma foto enviada ainda.',
        state: checkinState,
        visible: true,
        panel: 'checkin',
        badge: checkinBadge,
        showActionButton: false,
        actionLabel: '',
        actionKind: 'activate',
      },
      {
        key: 'ACTIVATE',
        title: 'Iniciar locação',
        description: startedThenCanceled
          ? 'Locação iniciada e encerrada antes do fim.'
          : isActive
          ? 'Aluguel ativado — cobranças em andamento.'
          : awaitingPayment
            ? this.canActivateAction()
              ? 'Ativa sozinho quando o pagamento for confirmado no Asaas — ou marque como ativo agora.'
              : // O motorista não ativa nada e não precisa do nome do provedor.
                'Ativa sozinho quando o pagamento for confirmado.'
            : canActivate
              ? 'Cobrança da caução (se houver) é disparada aqui.'
              : 'Locação não foi iniciada.',
        state: activateState,
        visible: true,
        panel: null,
        badge: activateBadge,
        showActionButton: canActivate && this.canActivateAction(),
        actionLabel: 'Marcar como ativo',
        actionKind: 'activate',
      },
      {
        key: 'CHECKOUT',
        title: 'Vistoria de devolução',
        description: checkoutPdfDone
          ? 'Laudo em PDF gerado.'
          : checkoutPhotoCount > 0
            ? `${checkoutPhotoCount} de ${checkout.total} fotos enviadas.`
            : operator
              ? 'Após a devolução do veículo, fotografe e gere o laudo de devolução.'
              : 'Fica para quando o veículo for devolvido.',
        state: checkoutState,
        visible: isActive,
        panel: 'checkout',
        badge: isCompleted && !checkoutPdfDone ? null : checkoutBadge,
        showActionButton: false,
        actionLabel: '',
        actionKind: 'activate',
      },
    ];
  });

  ngOnInit(): void {
    this.applyDeepLink();
  }

  protected stepNumber(key: StepKey): number {
    return { RESERVED: 1, CONTRACT: 2, CHECKIN: 3, ACTIVATE: 4, CHECKOUT: 5 }[key];
  }

  protected isExpanded(step: Step): boolean {
    return this.expandedStep() === step.key;
  }

  protected toggle(step: Step): void {
    if (step.panel === null) return;
    const next = this.expandedStep() === step.key ? null : step.key;
    this.expandedStep.set(next);
    this.writeDeepLink(next);
  }

  /** New look: each step opens and closes on its own; the address keeps the last one opened. */
  protected toggleNext(step: Step): void {
    const open = new Set(this.openSteps());
    const closing = open.delete(step.key);
    if (!closing) open.add(step.key);
    this.chosen.set(open);
    this.writeDeepLink(closing ? null : step.key);
  }

  protected retry(): void {
    this.rentalService.refreshRentalState(this.rentalId());
  }

  protected handleAction(step: Step): void {
    if (step.actionKind === 'activate') {
      this.activateRequested.emit();
    }
  }

  private applyDeepLink(): void {
    const raw = this.route.snapshot.queryParamMap.get('step');
    if (!raw) return;
    const target = (Object.keys(STEP_TO_QUERY) as StepKey[]).find((k) => STEP_TO_QUERY[k] === raw);
    if (!target) return;
    this.expandedStep.set(target);
    this.asked.set(target);
  }

  /** From the page menu ("Ver contrato", "Fazer a vistoria"): opens the step and goes to it. */
  openStep(key: StepKey): void {
    this.asked.set(key);
    this.chosen.set(new Set([...this.openSteps(), key]));
    this.writeDeepLink(key);
    setTimeout(() => {
      const head = this.document.getElementById(`header-${key}`);
      head?.focus({ preventScroll: true });
      head?.scrollIntoView({ block: 'center' });
    });
  }

  private writeDeepLink(key: StepKey | null): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { step: key === null ? null : STEP_TO_QUERY[key] },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

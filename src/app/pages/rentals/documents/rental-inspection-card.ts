import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Subscription, forkJoin, of, switchMap } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PageCard } from '../../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../../services/api-error.service';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { LoggerService } from '../../../services/logger.service';
import { NotificationService } from '../../../services/notification.service';
import { recordRights } from '../../../services/record-rights';
import { RentalInspectionGallery } from './rental-inspection-gallery';
import { DriverService } from '../../../services/driver.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { OPTIONAL_LABEL_SUFFIX } from '../../inspections/angle-label';
import {
  RentalPhotoRouteService,
  RouteAngle,
  anglesOutsideRoute,
  routeForPhotos,
} from './rental-photo-route';
import {
  RentalDocumentDto,
  RentalPhotoAngle,
  RentalPhotoDto,
  RentalPhotoKind,
} from '../../../types/rental.types';
import { ImageCompressionService } from '../../../services/image-compression.service';
import { SessionService } from '../../../services/session.service';
import { LiveCameraSheet } from './live-camera-sheet';
import { InspectionPdfService } from '../inspection-pdf.service';
import { RentalService } from '../rental.service';

/** Espelha `RentalInspectionService.MAX_PHOTO_BYTES` no backend. */
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

/**
 * Janela de agrupamento das confirmacoes de foto. Enviar os 14 angulos disparava
 * 14 toasts empilhados; agora cada sucesso reinicia a janela e o lote inteiro sai
 * como UMA mensagem ("N fotos enviadas."). Curta o bastante pra nao parecer travada.
 */
const PHOTO_BATCH_WINDOW_MS = 1200;

/** Sufixo de uma foto cujo ângulo não está no roteiro da moto (foto de antes da troca de tipo). */
const OUTSIDE_ROUTE_SUFFIX = ' (fora do roteiro)';

interface Slot {
  angle: RentalPhotoAngle;
  label: string;
  /** O nome do ângulo sem marca nenhuma — é o que o laudo em PDF imprime. */
  name: string;
  /** Foto OPCIONAL (moto: banco, baú): marcada no rótulo e fora do "N/total". */
  optional: boolean;
  /**
   * Foto cujo ângulo está FORA do roteiro (moto com foto de carro de antes da troca de tipo).
   * Aparece no fim, só para ver: o servidor recusa trocar um ângulo que o veículo não pede.
   */
  outside: boolean;
  photo: RentalPhotoDto | null;
  uploading: boolean;
  /** 0-100 durante o upload; nulo quando browser não expõe total. */
  progress: number | null;
  /** object URL local do arquivo selecionado — visível durante o upload. */
  previewUrl: string | null;
}

/**
 * Card de vistoria (check-in ou check-out). Grid 2 col mobile, 3 col em sm, 4
 * col em lg — cobre o roteiro do veículo (`RentalPhotoRouteService`: carro = os
 * ângulos de `RENTAL_PHOTO_ANGLES`; moto = as obrigatórias + opcionais do servidor). Clicar
 * em qualquer slot abre o picker; upload substitui a foto anterior do mesmo
 * ângulo. Botão "Gerar PDF" fica destacado assim que existe pelo menos 1 foto
 * — o backend valida se o kind é permitido pro status atual.
 *
 * Carro: um lado fotografado antes das 4 diagonais (V186) continua nos 14 de
 * antes, sem quadro vazio para elas (`routeForPhotos`).
 */
@Component({
  selector: 'app-rental-inspection-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard, ConfirmDialog, AlertBanner, LiveCameraSheet, RentalInspectionGallery],
  template: `
    <!-- Enquanto a folha está aberta ela é a única região alcançável: 'inert'
         tira o card inteiro do tab order e do cursor virtual do leitor de tela. -->
    <app-page-card [title]="title()" [attr.inert]="sourceSheetOpen() ? '' : null">
      <div class="p-4 sm:p-6 space-y-4">
        @if (error(); as cardError) {
          <app-alert-banner variant="error" [message]="cardError" />
        }
        @if (generatedDoc(); as doc) {
          <div
            class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-edge bg-surface p-3"
          >
            <div class="min-w-0 flex items-center gap-3">
              <span
                class="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 shrink-0"
                aria-hidden="true"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
              </span>
              <div class="min-w-0">
                <p class="text-sm font-semibold text-fg truncate">{{ pdfFileName() }}</p>
                <p class="text-xs text-fg-subtle tabular-nums">
                  {{ formatSize(doc.sizeBytes) }} · Enviado {{ formatDate(doc.createdDate) }}
                </p>
              </div>
            </div>
            <div class="flex flex-col sm:flex-row flex-wrap gap-2 shrink-0">
              <button type="button" (click)="downloadPdf()" [disabled]="downloading()"
                class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold shadow-sm transition-colors min-h-[44px] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                @if (downloading()) { Baixando… } @else { {{ downloadLabel() }} }
              </button>
              <button type="button" (click)="openPdf(doc.id)"
                class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold shadow-sm transition-colors min-h-[44px] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Abrir PDF
              </button>
              @if (removes()) {
              <button type="button" (click)="askDelete()"
                class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-edge hover:bg-surface-muted text-fg-soft text-sm font-medium transition-colors min-h-[44px]"
              >
                Remover
              </button>
              }
            </div>
          </div>
        }

        @if (!shoots()) {
          <app-rental-inspection-gallery [shots]="slots()" />
        } @else {
        <p class="text-sm text-fg-muted">
          Tire uma foto de cada ângulo do veículo. O laudo em PDF é gerado a partir dessas fotos.
        </p>

        @if (routeFailed()) {
          <div data-route-error class="flex flex-col gap-2">
            <app-alert-banner
              variant="error"
              message="Não conseguimos confirmar quais fotos este veículo pede. Se ele for moto, tente novamente antes de fotografar."
            />
            <button
              type="button"
              (click)="retryRoute()"
              class="self-start min-h-11 px-4 rounded-xl border border-edge bg-surface text-sm
                     font-semibold text-fg-soft hover:bg-surface-muted focus:outline-none
                     focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              Tentar novamente
            </button>
          </div>
        }

        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          @for (slot of slots(); track slot.angle) {
            <button
              type="button"
              (click)="openPicker(slot.angle, $event)"
              [disabled]="slot.uploading || slot.outside"
              class="group relative aspect-square rounded-xl border-2 border-dashed border-edge-strong
                     hover:border-primary-400 bg-surface-muted overflow-hidden text-left
                     transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              [attr.aria-label]="'Enviar foto: ' + slot.label"
            >
              @if (slot.previewUrl || slot.photo?.signedUrl; as url) {
                <img
                  [src]="url"
                  [alt]="slot.label"
                  class="absolute inset-0 w-full h-full object-cover"
                />
                <span
                  class="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[11px] font-medium px-2 py-1 truncate"
                >
                  {{ slot.label }}
                </span>
              } @else {
                <div class="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2 text-center">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class="text-fg-faint group-hover:text-primary-700 dark:group-hover:text-primary-400 transition-colors"
                    aria-hidden="true"
                  >
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                  <span class="text-[11px] font-medium text-fg-subtle group-hover:text-primary-700 dark:group-hover:text-primary-400 transition-colors">
                    {{ slot.label }}
                  </span>
                </div>
              }
              @if (slot.uploading) {
                <div class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface/85 p-2">
                  <p class="text-xs font-medium text-fg-body">
                    {{ slot.progress ?? 0 }}%
                  </p>
                  <div class="w-3/4 h-1 rounded-full bg-surface-strong dark:bg-placeholder-fill overflow-hidden">
                    <div class="h-full bg-primary-500 transition-all"
                         [style.width.%]="slot.progress ?? 0"></div>
                  </div>
                  <button type="button" (click)="cancelUpload(slot.angle); $event.stopPropagation()"
                    class="text-[10px] text-rose-600 dark:text-rose-300 hover:text-rose-700 dark:hover:text-rose-300 font-semibold">
                    Cancelar
                  </button>
                </div>
              }
            </button>
          }
        </div>

        @if (reports()) { <div class="pt-2">
          @if (generatedDoc()) {
            <button
              type="button"
              (click)="generate()"
              [disabled]="generating() || completedCount() === 0"
              class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5
                     rounded-xl border-2 border-dashed border-edge-strong hover:border-primary-400
                     text-sm font-medium text-fg-muted hover:text-primary-700 dark:hover:text-primary-400 transition-colors
                     min-h-[48px] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              @if (generating()) {
                {{ pdfProgress().message || 'Gerando PDF…' }}
              } @else {
                Gerar novamente ({{ completedCount() }}/{{ requiredTotal() }})
              }
            </button>
          } @else {
            <button
              type="button"
              (click)="generate()"
              [disabled]="generating() || completedCount() === 0"
              class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5
                     rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold
                     shadow-sm transition-colors min-h-[48px] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              @if (generating()) {
                {{ pdfProgress().message || 'Gerando PDF…' }}
              } @else {
                Gerar PDF do laudo ({{ completedCount() }}/{{ requiredTotal() }})
              }
            </button>
          }
        </div> }
        }
      </div>
    </app-page-card>

    <!-- Dois inputs: 'capture' força a câmera traseira; sem 'capture' o
         browser abre a galeria/arquivos. Um só input não cobre os dois.
         Ficam FORA do card porque ele vira 'inert' com a folha aberta, e
         pickFromCamera/Gallery precisam clicá-los nesse exato instante.
         NÃO existem no DOM do MOTORISTA (só câmera ao vivo) nem no de quem só acompanha. -->
    @if (!isDriver() && shoots()) {
      <input
        #cameraPicker
        type="file"
        accept="image/*,image/heic,image/heif"
        capture="environment"
        hidden
        (change)="onFileSelected($event)"
      />
      <input
        #galleryPicker
        type="file"
        accept="image/*,image/heic,image/heif"
        hidden
        (change)="onFileSelected($event)"
      />
    }

    <!--
      MOTORISTA: camera ao vivo, sem seletor. Fica FORA do card pelo mesmo
      motivo dos inputs — o card vira "inert" e a folha precisa receber foco.
    -->
    @if (liveCameraLabel(); as angleLabel) {
      <app-live-camera-sheet
        [label]="angleLabel"
        (captured)="onCameraCapture($event)"
        (cancelled)="closeLiveCamera()"
      />
    }

    @if (sourceSheetOpen()) {
      <div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
        <div class="absolute inset-0 bg-black/50" (click)="closeSourceSheet()" aria-hidden="true"></div>
        <div
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="sourceSheetLabel()"
          tabindex="-1"
          (keydown.escape)="closeSourceSheet()"
          class="relative w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl bg-surface p-4 shadow-xl space-y-2"
        >
          <p class="text-sm font-semibold text-fg pb-1">{{ sourceSheetLabel() }}</p>
          <button
            #sourceSheetFirst
            type="button"
            (click)="pickFromCamera()"
            (keydown.shift.tab)="focusSheetLast($event)"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition-colors min-h-[48px]"
          >
            Tirar foto
          </button>
          <button
            type="button"
            (click)="pickFromGallery()"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-edge hover:bg-surface-muted text-fg-body text-sm font-semibold transition-colors min-h-[48px]"
          >
            Escolher da galeria
          </button>
          <button
            #sourceSheetLast
            type="button"
            (click)="closeSourceSheet()"
            (keydown.tab)="focusSheetFirst($event)"
            class="w-full inline-flex items-center justify-center px-4 py-3 rounded-xl text-fg-subtle hover:text-fg-soft text-sm font-medium transition-colors min-h-[48px]"
          >
            Cancelar
          </button>
        </div>
      </div>
    }

    <app-confirm-dialog
      [open]="deleteOpen()"
      [title]="deleteDialogTitle()"
      message="O PDF do laudo será apagado e não poderá ser recuperado. Tem certeza?"
      confirmLabel="Remover"
      variant="danger"
      (confirmed)="confirmDelete()"
      (cancelled)="closeDelete()"
    />
  `,
})
export class RentalInspectionCard implements OnInit, OnDestroy {
  private readonly rentalService = inject(RentalService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly photoRoutes = inject(RentalPhotoRouteService);
  private readonly driverService = inject(DriverService);
  private readonly inspectionPdfService = inject(InspectionPdfService);
  private readonly notifications = inject(NotificationService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly logger = inject(LoggerService);
  private readonly preview = inject(DocumentPreviewService);
  private readonly imageCompression = inject(ImageCompressionService);
  private readonly session = inject(SessionService);
  private readonly platformId = inject(PLATFORM_ID);
  /** Live progress from the client-side PDF pipeline — bound to the UX label. */
  protected readonly pdfProgress = this.inspectionPdfService.progress;

  readonly rentalId = input.required<string>();
  readonly kind = input.required<RentalPhotoKind>();
  /** Quem abriu o card acabou de ler o snapshot: não lê de novo. */
  readonly justLoaded = input(false);
  /** É por ele que o card pergunta o roteiro de fotos. Ausente = o roteiro de carro. */
  readonly vehicleId = input<string | null>(null);
  readonly changed = output<void>();

  protected pending: RentalPhotoAngle | null = null;

  private readonly cameraPicker = viewChild<ElementRef<HTMLInputElement>>('cameraPicker');
  private readonly galleryPicker = viewChild<ElementRef<HTMLInputElement>>('galleryPicker');
  private readonly sourceSheetFirst = viewChild<ElementRef<HTMLButtonElement>>('sourceSheetFirst');
  private readonly sourceSheetLast = viewChild<ElementRef<HTMLButtonElement>>('sourceSheetLast');
  /** Slot que abriu a folha — recebe o foco de volta ao fechar (WCAG 2.4.3). */
  private sheetTrigger: HTMLElement | null = null;

  protected readonly sourceSheetOpen = signal(false);
  protected readonly sourceSheetLabel = signal('Enviar foto');

  /** Snapshot compartilhado — fotos e PDF do laudo vêm daqui, sem fetch próprio. */
  private readonly snapshot = computed(() => this.rentalService.rentalState(this.rentalId())());
  protected readonly photos = computed<RentalPhotoDto[]>(() => {
    const snap = this.snapshot();
    if (!snap) return [];
    return this.kind() === 'CHECKIN' ? snap.checkinPhotos : snap.checkoutPhotos;
  });
  protected readonly generatedDoc = computed<RentalDocumentDto | null>(
    () => this.snapshot()?.documents.find((d) => d.kind === this.kind()) ?? null,
  );

  protected readonly slotStatus = signal<Partial<Record<RentalPhotoAngle, boolean>>>({});
  protected readonly slotProgress = signal<Partial<Record<RentalPhotoAngle, number | null>>>({});
  protected readonly slotPreview = signal<Partial<Record<RentalPhotoAngle, string | null>>>({});
  private readonly uploadSubs = new Map<RentalPhotoAngle, Subscription>();
  /** Fotos confirmadas aguardando o fechamento do lote (ver `PHOTO_BATCH_WINDOW_MS`). */
  private photoBatchCount = 0;
  private photoBatchTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Token de tentativa por ângulo. Incrementa a cada seleção de arquivo e a
   * cada `finishSlot()`, então uma promise de compressão que resolve tarde
   * (usuário cancelou e re-selecionou o mesmo slot) enxerga um token diferente
   * do seu e aborta — sem isso ela dispararia um segundo `startUpload()` cuja
   * subscription sobrescreveria a viva em `uploadSubs`.
   */
  private readonly slotAttempt = new Map<RentalPhotoAngle, number>();
  /**
   * Falha da operacao (upload, geracao do PDF, abrir, baixar, remover). Banner
   * inline no card, nunca toast: o interceptor nao toasta 4xx e `messageFor()`
   * reivindica o erro, desarmando o safety net.
   */
  protected readonly error = signal<string | null>(null);
  protected readonly generating = signal(false);
  protected readonly downloading = signal(false);
  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);

  protected readonly title = computed(() =>
    this.kind() === 'CHECKIN' ? 'Vistoria de retirada' : 'Vistoria de devolução',
  );

  protected readonly downloadLabel = computed(() =>
    this.kind() === 'CHECKIN' ? 'Baixar PDF de retirada' : 'Baixar PDF de devolução',
  );

  protected readonly pdfFileName = computed(() =>
    this.kind() === 'CHECKIN' ? 'vistoria-retirada.pdf' : 'vistoria-devolucao.pdf',
  );

  protected readonly deleteDialogTitle = computed(() =>
    this.kind() === 'CHECKIN'
      ? 'Remover PDF da vistoria de retirada?'
      : 'Remover PDF da vistoria de devolução?',
  );

  /**
   * O roteiro do veículo (`RentalPhotoRouteService`, uma leitura para checklist e cards).
   * Começa no de CARRO e só troca quando o servidor diz moto: o carro nunca depende da chamada.
   */
  private readonly route = computed(() =>
    routeForPhotos(this.photoRoutes.route(this.vehicleId())(), this.photos()),
  );
  /** A leitura do roteiro falhou: o card mostra o de carro e oferece "Tentar novamente". */
  protected readonly routeFailed = computed(() => this.photoRoutes.failed(this.vehicleId())());

  protected readonly slots = computed<Slot[]>(() => {
    const route = this.route();
    const photos = this.photos();
    const map = new Map(photos.map((p) => [p.angle, p]));
    const status = this.slotStatus();
    const progress = this.slotProgress();
    const preview = this.slotPreview();
    const toSlot = (a: RouteAngle, optional: boolean, outside = false): Slot => ({
      angle: a.value,
      label: optional
        ? `${a.label}${OPTIONAL_LABEL_SUFFIX}`
        : outside
          ? `${a.label}${OUTSIDE_ROUTE_SUFFIX}`
          : a.label,
      name: a.label,
      optional,
      outside,
      photo: map.get(a.value) ?? null,
      uploading: status[a.value] ?? false,
      progress: progress[a.value] ?? null,
      previewUrl: preview[a.value] ?? null,
    });
    // Moto: foto de ângulo fora do roteiro NÃO some — vai para o fim, como no laudo do servidor.
    // Carro: o roteiro de carro do lado (routeForPhotos), sem quadro "fora do roteiro".
    const outside = route.motorcycle ? anglesOutsideRoute(route, photos) : [];
    return [
      ...route.required.map((a) => toSlot(a, false)),
      ...route.optional.map((a) => toSlot(a, true)),
      ...outside.map((a) => toSlot(a, false, true)),
    ];
  });

  /** Só as OBRIGATÓRIAS contam no "N/total" do botão; opcional não falta. */
  protected readonly completedCount = computed(
    () => this.slots().filter((s) => !s.optional && !s.outside && s.photo).length,
  );
  protected readonly requiredTotal = computed(() => this.route().required.length);

  constructor() {
    // Move o foco pro primeiro botão assim que a folha renderiza.
    effect(() => {
      const first = this.sourceSheetFirst();
      if (this.sourceSheetOpen() && first) first.nativeElement.focus();
    });
  }

  ngOnInit(): void {
    if (!this.justLoaded()) this.rentalService.loadRentalState(this.rentalId());
    // Uma leitura por veículo: o checklist normalmente já pediu, e aí isto não faz nada.
    this.photoRoutes.load(this.vehicleId());
  }

  protected retryRoute(): void {
    this.photoRoutes.load(this.vehicleId(), true);
  }

  /**
   * Em telas de toque abre a folha "Tirar foto / Escolher da galeria"; no
   * desktop não existe câmera útil, então vai direto pro seletor de arquivos.
   */
  /**
   * MOTORISTA nao escolhe arquivo: a foto nasce na camera ao vivo, aqui.
   *
   * O papel vem do TOKEN, a MESMA fonte do `roleGuard`. NAO do espelho
   * `selectedRole` do `sessionStorage`: o espelho e editavel pelo DevTools, e
   * aqui isso derruba o requisito inteiro. Trocar `selectedRole` para OWNER no
   * console fazia `openPicker` sair do ramo do motorista e devolver o seletor
   * de arquivo — ou seja, a foto da galeria. Quem tem motivo para derrubar a
   * trava e exatamente quem esta do outro lado dela, entao a trava nao pode
   * morar num lugar que ele escreve.
   *
   * O rigor e por conflito de interesse — quem dirige o carro e quem teria
   * motivo para mandar uma foto antiga dele; dono e gerente nao tem, e por
   * isso o seletor deles fica intacto.
   *
   * IMPERSONACAO: `getCompanyRoleFromToken()` ramifica no claim de
   * impersonacao ANTES de ler `role`, e devolve `IMPERSONATED_ROLE`, que hoje
   * e `'OWNER'`. Entao "Ver como empresa" cai no ramo de dono e continua com
   * o seletor — que e o certo, porque quem esta olhando nao e o motorista.
   */
  protected readonly isDriver = computed(() => this.session.getCompanyRoleFromToken() === 'DRIVER');
  private readonly can = recordRights('RENTALS');
  private readonly inspections = recordRights('INSPECTIONS');
  protected readonly reports = computed(() => this.isDriver() || this.inspections.change());
  protected readonly shoots = computed(() => this.isDriver() || this.can.change());
  protected readonly removes = computed(() => this.isDriver() || this.can.remove());

  /** Rotulo do angulo com a camera aberta; `null` = folha fechada. */
  protected readonly liveCameraLabel = signal<string | null>(null);

  protected openPicker(angle: RentalPhotoAngle, event: Event): void {
    this.pending = angle;
    if (this.isDriver()) {
      this.sheetTrigger = (event.currentTarget as HTMLElement | null) ?? null;
      const slot = this.slots().find((s) => s.angle === angle);
      this.liveCameraLabel.set(slot?.label ?? 'Foto da vistoria');
      return;
    }
    if (!this.isTouchDevice()) {
      this.galleryPicker()?.nativeElement.click();
      return;
    }
    this.sheetTrigger = (event.currentTarget as HTMLElement | null) ?? null;
    const slot = this.slots().find((s) => s.angle === angle);
    this.sourceSheetLabel.set(slot ? `Enviar foto: ${slot.label}` : 'Enviar foto');
    this.sourceSheetOpen.set(true);
  }

  /** Fechar a folha destrói o botão focado: o foco volta ao slot antes do diálogo nativo (WCAG 2.4.3). */
  /** Frame da camera: entra pelo MESMO caminho do seletor (ver `ingestFile`). */
  protected onCameraCapture(file: File): void {
    const angle = this.pending;
    this.liveCameraLabel.set(null);
    this.sheetTrigger?.focus();
    if (!angle) return;
    this.ingestFile(file, angle);
  }

  protected closeLiveCamera(): void {
    this.liveCameraLabel.set(null);
    this.pending = null;
    this.sheetTrigger?.focus();
  }

  protected pickFromCamera(): void {
    this.sourceSheetOpen.set(false);
    this.sheetTrigger?.focus();
    this.cameraPicker()?.nativeElement.click();
  }

  protected pickFromGallery(): void {
    this.sourceSheetOpen.set(false);
    this.sheetTrigger?.focus();
    this.galleryPicker()?.nativeElement.click();
  }

  /** Fecha o ciclo do Tab dentro da folha (último → primeiro). */
  protected focusSheetFirst(event: Event): void {
    event.preventDefault();
    this.sourceSheetFirst()?.nativeElement.focus();
  }

  /** Fecha o ciclo do Shift+Tab dentro da folha (primeiro → último). */
  protected focusSheetLast(event: Event): void {
    event.preventDefault();
    this.sourceSheetLast()?.nativeElement.focus();
  }

  protected closeSourceSheet(): void {
    this.sourceSheetOpen.set(false);
    this.pending = null;
    this.sheetTrigger?.focus();
    this.sheetTrigger = null;
  }

  private isTouchDevice(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    if (typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const angle = this.pending;
    this.pending = null;
    this.sheetTrigger = null;
    if (!file || !angle) return;
    this.ingestFile(file, angle);
  }

  /**
   * FONTE UNICA do que acontece com uma foto depois que ela existe: validacao
   * de formato, preview, compressao e upload. O seletor de arquivo e a camera
   * ao vivo entram os dois por aqui — duas entradas com saidas diferentes
   * seriam dois bugs, e o arquivo que chega ao backend tem de ser o mesmo.
   */
  private ingestFile(file: File, angle: RentalPhotoAngle): void {
    this.pending = null;
    this.error.set(null);

    // iOS Safari envia HEIC/HEIF em fotos default; Android e desktop mandam JPG/PNG/WebP.
    // Alguns navegadores enviam file.type vazio pra HEIC — deixamos passar e o backend valida.
    const type = file.type.toLowerCase();
    const isAllowed =
      type === '' ||
      /^image\/(jpeg|jpg|png|webp|heic|heif|heic-sequence|heif-sequence)$/i.test(type);
    if (!isAllowed) {
      this.notifications.push('error', 'Formato inválido. Use JPG, PNG, WebP ou HEIC.');
      return;
    }

    // Preview + spinner sobem antes da compressão (pode levar ~1s numa foto de
    // 12MP); o upload só começa depois que o arquivo final está pronto.
    this.setSlotUploading(angle, true);
    this.setSlotProgress(angle, 0);
    this.setSlotPreview(angle, URL.createObjectURL(file));
    const attempt = this.bumpAttempt(angle);
    void this.imageCompression
      .compress(file)
      .then((compressed) => {
        // Tentativa obsoleta (cancelada e/ou substituída por uma nova seleção
        // no mesmo slot) — abortar antes de criar uma subscription órfã.
        if (this.slotAttempt.get(angle) !== attempt) return;
        // Quando a compressão falha ela devolve o original (HEIC não
        // decodificável, canvas indisponível). Aí o cap de 8MB do cliente pode
        // barrar: o backend aplica o mesmo limite, então bloqueamos aqui pra
        // não gastar o upload inteiro antes do 413.
        if (compressed.size > MAX_PHOTO_BYTES) {
          this.finishSlot(angle);
          this.notifications.push('error', 'Imagem excede 8MB.');
          return;
        }
        this.startUpload(angle, compressed);
      })
      .catch(() => {
        if (this.slotAttempt.get(angle) !== attempt) return;
        this.finishSlot(angle);
        this.notifications.push('error', 'Não foi possível preparar a foto. Tente novamente.');
      });
  }

  /** Invalida a tentativa anterior do slot e devolve o token da nova. */
  private bumpAttempt(angle: RentalPhotoAngle): number {
    const next = (this.slotAttempt.get(angle) ?? 0) + 1;
    this.slotAttempt.set(angle, next);
    return next;
  }

  private startUpload(angle: RentalPhotoAngle, file: File): void {
    const sub = this.rentalService
      .uploadPhotoWithProgress(this.rentalId(), this.kind(), angle, file)
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress) {
            const pct = event.total
              ? Math.round((event.loaded / event.total) * 100)
              : null;
            this.setSlotProgress(angle, pct);
          } else if (event.type === HttpEventType.Response && event.body) {
            this.finishSlot(angle);
            this.queuePhotoConfirmation();
            this.rentalService.refreshRentalState(this.rentalId());
            this.changed.emit();
          }
        },
        error: (err: HttpErrorResponse) => {
          this.finishSlot(angle);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível enviar a foto.'));
        },
      });
    this.uploadSubs.set(angle, sub);
  }

  /**
   * Conta mais uma foto no lote corrente e adia a confirmacao. Enquanto chegarem
   * uploads dentro da janela, a mensagem nao sai — o usuario recebe UMA
   * confirmacao no fim do lote em vez de uma por foto.
   */
  private queuePhotoConfirmation(): void {
    this.photoBatchCount += 1;
    if (this.photoBatchTimer !== null) clearTimeout(this.photoBatchTimer);
    this.photoBatchTimer = setTimeout(() => this.flushPhotoConfirmation(), PHOTO_BATCH_WINDOW_MS);
  }

  /** Fecha o lote: uma unica mensagem, pluralizada. */
  private flushPhotoConfirmation(): void {
    this.photoBatchTimer = null;
    const count = this.photoBatchCount;
    this.photoBatchCount = 0;
    if (count === 0) return;
    this.notifications.push(
      'success',
      count === 1 ? 'Foto enviada.' : `${count} fotos enviadas.`,
    );
  }

  protected cancelUpload(angle: RentalPhotoAngle): void {
    // Sem subscription ainda = cancelado durante a compressão; o slot precisa
    // ser limpo do mesmo jeito.
    if (!this.slotStatus()[angle]) return;
    this.uploadSubs.get(angle)?.unsubscribe();
    this.finishSlot(angle);
    this.notifications.push('info', 'Envio cancelado.');
  }

  private finishSlot(angle: RentalPhotoAngle): void {
    // Encerra a tentativa corrente: qualquer compressão ainda em voo pro mesmo
    // ângulo passa a ser obsoleta e não dispara upload.
    this.bumpAttempt(angle);
    this.setSlotUploading(angle, false);
    this.setSlotProgress(angle, null);
    // Libera o objectURL do preview local — evita memory leak.
    const preview = this.slotPreview()[angle];
    if (preview) URL.revokeObjectURL(preview);
    this.setSlotPreview(angle, null);
    this.uploadSubs.delete(angle);
  }

  /**
   * Client-side PDF generation: fetch rental+vehicle+driver metadata, render
   * the PDF locally via `pdf-lib`, then multipart-upload to the backend's
   * new `/upload-pdf` endpoint. Replaces the legacy server-side render that
   * was OOM-crashing the Render heap. Photos come from the shared snapshot
   * (already have inline signedUrl), so no extra list request is needed.
   */
  protected generate(): void {
    if (this.generating() || this.completedCount() === 0) return;
    this.error.set(null);
    this.generating.set(true);
    const rentalId = this.rentalId();
    const kind = this.kind();
    const photos = this.photos();
    // MOTO: a ordem do laudo é a dos quadros (roteiro, opcionais, as de fora no fim).
    // CARRO: sem roteiro explícito, o PDF fica exatamente como era.
    const angles = this.route().motorcycle
      ? this.slots().map((slot) => ({ value: slot.angle, label: slot.name }))
      : undefined;

    forkJoin({
      rental: this.rentalService.getById(rentalId),
    })
      .pipe(
        switchMap(({ rental }) =>
          forkJoin({
            rental: of(rental),
            vehicle: this.vehiclesService
              .getOne(rental.vehicleId)
              .pipe(catchError(() => of(null))),
            driver: this.driverService
              .getOne(rental.driverId)
              .pipe(catchError(() => of(null))),
          }),
        ),
        switchMap(({ rental, vehicle, driver }) =>
          this.inspectionPdfService.generateAndUpload(
            rentalId,
            kind,
            { rental, vehicle, driver, angles },
            photos,
          ),
        ),
      )
      .subscribe({
        next: (res) => {
          this.generating.set(false);
          this.inspectionPdfService.reset();
          // Fotos que o pdf-lib recusou saem do documento, mas o operador
          // precisa saber ANTES de baixar um laudo incompleto.
          const skipped = res.skippedPhotoLabels;
          if (skipped.length > 0) {
            this.notifications.push(
              'warning',
              `PDF gerado, mas ${skipped.length} foto(s) não puderam ser incluídas: ${skipped.join(', ')}.`,
            );
          } else {
            this.notifications.push('success', 'PDF do laudo gerado.');
          }
          this.rentalService.refreshRentalState(this.rentalId());
          this.changed.emit();
        },
        error: (err: HttpErrorResponse | Error) => {
          this.generating.set(false);
          this.inspectionPdfService.reset();
          const fallback =
            'Não foi possível gerar o PDF. Tente novamente ou fale com suporte.';
          this.error.set(
            err instanceof HttpErrorResponse
              ? this.apiErrors.messageFor(err, fallback)
              : err?.message || fallback,
          );
        },
      });
  }

  /**
   * Abre o laudo no visualizador do app (`DocumentPreviewService`, pdf.js) — nunca numa
   * aba nova, que no Android baixava o arquivo e no iOS mostrava só a primeira página.
   */
  protected openPdf(docId: string): void {
    this.error.set(null);
    this.preview.open({
      source: () => this.rentalService.documentSignedUrl(this.rentalId(), docId),
      fileName: this.pdfFileName(),
      title: 'Laudo de vistoria',
      caption: this.pdfFileName(),
      errorMessage: 'Não foi possível abrir o PDF.',
    });
  }

  /**
   * Baixa o PDF do laudo como arquivo local. Segue o mesmo padrão do contrato:
   * fetch da signed URL → blob → anchor download com filename amigável, evitando
   * expor a URL temporária do Supabase na barra de endereços.
   */
  protected downloadPdf(): void {
    const doc = this.generatedDoc();
    if (!doc || this.downloading()) return;
    this.error.set(null);
    this.downloading.set(true);
    this.rentalService.documentSignedUrl(this.rentalId(), doc.id).subscribe({
      next: async (res) => {
        try {
          const resp = await fetch(res.url);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const blob = await resp.blob();
          const prefix = this.kind() === 'CHECKIN' ? 'Vistoria-retirada' : 'Vistoria-devolucao';
          const filename = `${prefix}-${this.rentalId()}.pdf`;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
          this.error.set('Falha ao baixar o PDF do laudo.');
          this.logger.error('inspection download failed', err, {
            rentalId: this.rentalId(),
            kind: this.kind(),
          });
        } finally {
          this.downloading.set(false);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.downloading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível baixar o PDF.'));
      },
    });
  }

  protected askDelete(): void {
    this.deleteOpen.set(true);
  }
  protected closeDelete(): void {
    if (!this.deleting()) this.deleteOpen.set(false);
  }
  protected confirmDelete(): void {
    const doc = this.generatedDoc();
    if (!doc) return;
    this.error.set(null);
    this.deleting.set(true);
    this.rentalService.deleteDocument(this.rentalId(), doc.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.notifications.push('success', 'PDF do laudo removido.');
        this.rentalService.refreshRentalState(this.rentalId());
        this.changed.emit();
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível remover o PDF.'));
      },
    });
  }

  protected formatSize(bytes: number | null): string {
    if (bytes == null) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  protected formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('pt-BR');
  }

  private setSlotUploading(angle: RentalPhotoAngle, value: boolean): void {
    this.slotStatus.update((s) => ({ ...s, [angle]: value }));
  }

  private setSlotProgress(angle: RentalPhotoAngle, value: number | null): void {
    this.slotProgress.update((s) => ({ ...s, [angle]: value }));
  }

  private setSlotPreview(angle: RentalPhotoAngle, value: string | null): void {
    this.slotPreview.update((s) => ({ ...s, [angle]: value }));
  }

  ngOnDestroy(): void {
    if (this.photoBatchTimer !== null) clearTimeout(this.photoBatchTimer);
    this.uploadSubs.forEach((sub) => sub.unsubscribe());
    this.uploadSubs.clear();
    Object.values(this.slotPreview()).forEach((url) => {
      if (url) URL.revokeObjectURL(url);
    });
  }
}

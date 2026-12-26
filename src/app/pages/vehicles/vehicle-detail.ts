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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription, distinctUntilChanged, map, skip, startWith } from 'rxjs';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { BackLink } from '../../components/core/back-link/back-link';
import { listReturn } from '../../components/lists/list-return';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { NgTemplateOutlet } from '@angular/common';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { PaintedCard } from '../../components/core/painted-card/painted-card';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { VehicleActionsMenu } from './components/vehicle-actions-menu/vehicle-actions-menu';
import { NotesPanel } from '../../components/notes/notes-panel';
import { VehicleRentalHero } from './components/vehicle-rental-hero/vehicle-rental-hero';
import { VehicleHeroCard } from './components/vehicle-hero-card/vehicle-hero-card';
import { VehicleMainActionBar } from './components/vehicle-main-action/vehicle-main-action';
import { VehicleAttention } from './components/vehicle-attention/vehicle-attention';
import { VehicleSections } from './components/vehicle-sections/vehicle-sections';
import { SummaryRead } from './components/vehicle-sections/vehicle-sections.model';
import {
  SellVehicleDialog,
  SellVehicleFormValue,
} from './components/sell-vehicle-dialog/sell-vehicle-dialog';
import { AccessService } from '../../services/access.service';
import { ACTION_ACCESS } from '../../services/action-access';
import { ROUTE_ACCESS } from '../../services/route-access';
import { isNoAccess } from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { VehiclesService } from '../../services/vehicles.service';
import { NotificationService } from '../../services/notification.service';
import { UiNext } from '../../services/ui-next.service';
import { Vehicle, VehiclePhotoSource } from '../../types/vehicle.types';
import { GerenciaSummary } from '../../types/gerencia-summary.types';
import { VehiclePendencia } from '../../types/vehicle-pendencia.types';
import { vehicleStatusMeta } from '../../utils/status-maps';
import { RentalVisit } from '../../services/rental-visit';
import { VehicleCurrentRental } from './vehicle-current-rental';
import {
  formatSaleDate,
  saleReleasesSlotNote,
  soldLockReason as soldLockReasonFor,
  todayAsInputDate,
} from './vehicle-sale-copy';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { OnboardingNextStep } from '../../components/onboarding-path/onboarding-next-step';

import { VehicleTitle } from './components/vehicle-title/vehicle-title';
import { VehicleDetailSkeleton } from './components/vehicle-detail-skeleton/vehicle-detail-skeleton';

@Component({
  selector: 'app-vehicle-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PersonNamePipe,
    VehicleLabelPipe,
    RouterLink,
    DefaultPageLayout,
    ConfirmDialog,
    BackLink,
    NgTemplateOutlet,
    AlertBanner,
    LoadFailed,
    PaintedCard,
    StatusChip,
    VehicleActionsMenu,
    VehicleHeroCard,
    VehicleTitle,
    VehicleDetailSkeleton,
    VehicleMainActionBar,
    VehicleAttention,
    VehicleSections,
    NotesPanel,
    VehicleRentalHero,
    SellVehicleDialog,
    OnboardingNextStep,
  ],
  templateUrl: './vehicle-detail.html',
})
export class VehicleDetail implements OnInit {
  private readonly vehiclesService = inject(VehiclesService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  protected readonly list = listReturn('/veiculos');
  private readonly notify = inject(NotificationService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly access = inject(AccessService);
  protected readonly sells = computed(() => this.access.meets(ACTION_ACCESS.vehicleSell));
  protected readonly next = inject(UiNext).on;

  protected readonly transitioning = signal(false);

  protected readonly vehicle = signal<Vehicle | null>(null);
  /** O tempo em que UM carro fica aberto: nada dele age sobre o próximo (nem diálogo, nem resposta). */
  private readonly visit = new RentalVisit();
  /** O aluguel de agora e o cartão pintado que sai dele. */
  protected readonly rental = new VehicleCurrentRental(this.visit, this.vehicle);
  protected readonly loading = signal(false);
  /** O carro não existe (404): banner com a volta para a lista (e, hoje, "Tentar novamente"). */
  protected readonly error = signal<string | null>(null);
  /** O carro existe, mas a leitura falhou: nunca diz "não encontrado". */
  protected readonly loadFailed = signal<string | null>(null);
  /**
   * Falha de uma OPERAÇÃO da tela (excluir, transição de status). Banner inline,
   * nunca toast: o interceptor não toasta 4xx e `messageFor()` reivindica o erro.
   */
  protected readonly actionError = signal<string | null>(null);
  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);

  // Cada leitura carrega sozinha: se uma falha, as outras continuam na tela. A página só
  // LÊ daqui para baixo; quem resolve pendência ou cobrança é a tela de destino.
  protected readonly summary = signal<GerenciaSummary | null>(null);
  protected readonly summaryRead = signal<SummaryRead>('loading');
  protected readonly pendencias = signal<readonly VehiclePendencia[]>([]);
  protected readonly pendenciasLoaded = signal(false);
  protected readonly pendenciasError = signal<string | null>(null);
  protected readonly pendenciasDenied = signal(false);

  /**
   * Hoje, com o carro aberto, o `h1` mora no herói (VdCel) e o cabeçalho só fala enquanto carrega
   * ou falha. No visual novo o nome do carro é o título da página em qualquer largura.
   */
  protected readonly pageTitle = computed(() => {
    const v = this.vehicle();
    if (!v) return 'Veículo';
    return this.next() ? formatVehicleLabel(v.brand, v.model) : '';
  });
  /** "TST-0A10, 2023, branco": embaixo do título e no topo do menu de 3 pontos. */
  protected readonly vehicleLine = computed(() => {
    const v = this.vehicle();
    if (!v) return '';
    return [formatPlate(v.plate), v.yearModel, v.color?.toLowerCase()].filter(Boolean).join(', ');
  });
  protected readonly status = computed(() => {
    const v = this.vehicle();
    return v ? vehicleStatusMeta(v.status) : null;
  });

  /**
   * A foto do cabeçalho, a mesma da lista: quem decide é o backend (o anexo PHOTO,
   * senão a frente da última vistoria aprovada). Signal próprio, e não lido de
   * `vehicle()`, porque venda e status respondem o veículo SEM foto: copiar essa
   * resposta para `vehicle` não pode apagar o quadro.
   */
  protected readonly photo = signal<{ url: string; source: VehiclePhotoSource } | null>(null);
  private readonly photoFailed = signal(false);
  protected readonly showPhoto = computed(() => this.photo() !== null && !this.photoFailed());

  private photoRefresh: Subscription | null = null;

  // ---- Venda (FEAT-0072) ------------------------------------------------

  protected readonly sellOpen = signal(false);
  protected readonly selling = signal(false);
  /** Recusa do servidor no POST: fica DENTRO do diálogo, com o form preservado. */
  protected readonly sellError = signal<string | null>(null);
  protected readonly undoOpen = signal(false);
  protected readonly undoingSale = signal(false);

  /**
   * Teto do seletor de data do diálogo — o template não tem `new Date()`.
   *
   * Recalculado a cada abertura (`askSell`) e não capturado na construção: uma
   * aba deixada aberta atravessando a meia-noite continuaria recusando "hoje".
   */
  protected readonly maxSaleDate = signal(todayAsInputDate());

  /** O veículo foi vendido: a tela inteira passa a ser somente-leitura. */
  protected readonly sold = computed(() => this.vehicle()?.sale != null);

  protected readonly sale = computed(() => this.vehicle()?.sale ?? null);

  /**
   * Efeito da venda na vaga do plano (FIX-0262), no banner de vendido. Mesma
   * frase do diálogo de vender — mora em `vehicle-sale-copy` por isso.
   */
  protected readonly slotNote = saleReleasesSlotNote;

  /**
   * Motivo ÚNICO pelo qual as ações de operação estão travadas.
   *
   * Vira `title`/`aria-describedby` dos controles desabilitados: o operador
   * precisa entender POR QUE o botão não responde — esconder a ação faria ele
   * procurar um bug onde existe uma regra.
   */
  protected readonly soldLockReason = computed(() => {
    // A frase mora em `vehicle-sale-copy` porque o formulário de edição usa a
    // MESMA (FIX-0250) — duas cópias divergiriam no primeiro ajuste de texto.
    return soldLockReasonFor(this.sale());
  });

  protected readonly sellEntityLabel = computed(() => {
    const v = this.vehicle();
    if (!v) return '';
    return `${this.formatPlate(v.plate)}${this.next() ? ', ' : ' · '}${v.brand} ${v.model}`;
  });

  /** Carro vendido pode seguir alugado: sem leitura, o bloco da venda diz que não leu. */
  protected readonly rentalUnread = computed(
    () => this.sold() && this.rental.failed() && this.rental.hero() === null,
  );

  protected formatMoney(cents: number | null | undefined): string {
    if (cents == null) return '—';
    return (cents / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  }

  constructor() {
    this.visit.startsOver(
      this.vehicle, this.loading, this.error, this.loadFailed, this.actionError, this.transitioning,
      this.deleteOpen, this.deleting, this.sellOpen, this.selling, this.sellError, this.undoOpen, this.undoingSale,
      this.summary, this.summaryRead, this.pendencias, this.pendenciasLoaded, this.pendenciasError, this.pendenciasDenied,
      this.photo, this.photoFailed,
    );
  }

  ngOnInit(): void {
    const first = this.route.snapshot.paramMap.get('id');
    if (first) this.open(first);
    // O endereço muda para outro carro sem a tela ser recriada (voltar do navegador, um aviso).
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
        if (id) this.open(id);
      });
  }

  private open(id: string): void {
    this.load(id);
    this.loadSummary(id);
    this.loadPendencias(id);
    this.rental.load(id);
  }

  /** Sem o resumo as seções ficam, só sem os números: a falha não derruba a página. */
  private loadSummary(id: string): void {
    // O servidor negaria: a página já abre como fica depois dessa resposta.
    if (!this.access.admits(ROUTE_ACCESS.vehicleResult)) return this.summaryRead.set('denied');
    this.summaryRead.set('loading');
    this.vehiclesService.getGerenciaSummary(id).pipe(this.visit.whileOpen()).subscribe({
      next: (s) => {
        this.summary.set(s);
        this.summaryRead.set('ready');
      },
      error: (err: HttpErrorResponse) => {
        this.apiErrors.claim(err);
        const denied = isNoAccess(err);
        // Perdeu o acesso com a página aberta: os números já lidos também saem.
        if (denied) this.summary.set(null);
        this.summaryRead.set(denied ? 'denied' : 'failed');
      },
    });
  }

  private loadPendencias(id: string): void {
    if (!this.access.admits(ROUTE_ACCESS.vehicleCosts)) return this.pendenciasDenied.set(true);
    this.pendenciasError.set(null);
    this.pendenciasDenied.set(false);
    this.vehiclesService.getPendencias(id).pipe(this.visit.whileOpen()).subscribe({
      next: (items) => {
        // Um 200 que não é lista é falha: virar lista vazia diria "Nada a resolver".
        if (!Array.isArray(items)) {
          this.pendenciasError.set('Não foi possível carregar as pendências.');
          return;
        }
        this.pendencias.set(items);
        this.pendenciasLoaded.set(true);
      },
      error: (err: HttpErrorResponse) => {
        if (isNoAccess(err)) {
          this.apiErrors.claim(err);
          this.pendencias.set([]);
          this.pendenciasLoaded.set(false);
          this.pendenciasDenied.set(true);
          return;
        }
        this.pendenciasError.set(
          this.apiErrors.messageFor(err, 'Não foi possível carregar as pendências.'),
        );
      },
    });
  }

  /** "Tentar novamente" das leituras que podem falhar sozinhas. */
  protected retry(read: 'vehicle' | 'pendencias' | 'summary'): void {
    const id = this.vehicle()?.id ?? this.route.snapshot.paramMap.get('id');
    if (!id) return;
    if (read === 'vehicle') this.load(id);
    else if (read === 'summary') this.loadSummary(id);
    else this.loadPendencias(id);
  }

  /** Venda e desfazer mudam Resultado e pendências, e a página não recarrega sozinha. */
  private refreshGerencia(vehicleId: string): void {
    this.loadSummary(vehicleId);
    this.loadPendencias(vehicleId);
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.loadFailed.set(null);
    this.vehiclesService.getOne(id, { includePhoto: true }).pipe(this.visit.whileOpen()).subscribe({
      next: (v) => {
        this.vehicle.set(v);
        this.showPhotoOf(v);
        this.loading.set(false);
        if (v.status === 'SINISTRO') this.rental.loadSinistro(v.id);
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 404) {
          this.error.set(this.apiErrors.messageFor(err, 'Veículo não encontrado.'));
        } else {
          this.loadFailed.set(this.apiErrors.messageFor(err, 'Não foi possível abrir o veículo.'));
        }
        this.loading.set(false);
      },
    });
  }

  /** O herói gravou a foto: quem escolhe o que mostrar é o backend, então ele é perguntado de novo. */
  protected refreshPhoto(): void {
    const v = this.vehicle();
    if (!v) return;
    this.photoRefresh?.unsubscribe();
    this.photoRefresh = this.vehiclesService.getOne(v.id, { includePhoto: true }).pipe(this.visit.whileOpen()).subscribe({
      next: (fresh) => this.showPhotoOf(fresh),
      error: (err: HttpErrorResponse) => {
        // Quem fala de falha de anexo é o herói, que enviou. O quadro não fica
        // mostrando um arquivo que pode já ter sido removido.
        this.apiErrors.claim(err);
        this.showPhotoOf(null);
      },
    });
  }

  private showPhotoOf(vehicle: Vehicle | null): void {
    const url = vehicle?.photoUrl;
    const source = vehicle?.photoSource;
    this.photoFailed.set(false);
    this.photo.set(url && source ? { url, source } : null);
  }

  /** Trocar foto e Nova anotação do menu: o gesto mora em cada bloco. */
  protected readonly heroCard = viewChild(VehicleHeroCard);
  protected readonly notes = viewChild(NotesPanel);

  /** O inventário mora na sub-página: o menu abre ela já na conferência. */
  protected checkInventory(vehicleId: string): void {
    void this.router.navigate(['/veiculos', vehicleId, 'inventario'], {
      queryParams: { conferir: '1' },
    });
  }

  protected onPhotoFailed(): void {
    this.photoFailed.set(true);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }

  protected confirmDelete(): void {
    const v = this.vehicle();
    if (!v || this.deleting()) return;
    this.actionError.set(null);
    this.deleting.set(true);
    this.vehiclesService.remove(v.id).pipe(this.visit.ifStillOpen()).subscribe({
      next: () => {
        this.notify.success(`Veículo «${this.formatPlate(v.plate)}» excluído.`);
        this.router.navigate(['/veiculos']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível excluir o veículo.'),
        );
      },
    });
  }

  // ---- Venda: registrar, desfazer (FEAT-0072) ---------------------------

  protected askSell(): void {
    if (this.sold()) return;
    this.sellError.set(null);
    this.maxSaleDate.set(todayAsInputDate());
    this.sellOpen.set(true);
  }

  protected cancelSell(): void {
    if (this.selling()) return;
    this.sellOpen.set(false);
    this.sellError.set(null);
  }

  /**
   * O diálogo já entrega o valor em CENTAVOS e a data validada; aqui só resta
   * a chamada. A recusa do servidor volta para DENTRO do diálogo, com o
   * formulário preservado — o usuário corrige sem redigitar tudo.
   */
  protected confirmSell(value: SellVehicleFormValue): void {
    const v = this.vehicle();
    if (!v || this.selling()) return;
    this.sellError.set(null);
    this.selling.set(true);
    this.vehiclesService.sell(v.id, value).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.selling.set(false);
        this.sellOpen.set(false);
        this.vehicle.set(updated);
        this.refreshGerencia(updated.id);
        this.notify.success(`Venda registrada para «${this.formatPlate(updated.plate)}».`);
      },
      error: (err: HttpErrorResponse) => {
        this.selling.set(false);
        this.sellError.set(
          this.apiErrors.messageFor(err, 'Não foi possível registrar a venda.'),
        );
      },
    });
  }

  protected askUndoSale(): void {
    if (!this.sold()) return;
    this.actionError.set(null);
    this.undoOpen.set(true);
  }

  protected cancelUndoSale(): void {
    if (this.undoingSale()) return;
    this.undoOpen.set(false);
  }

  /**
   * Desfaz a venda (recompra). O 409 aqui NÃO é erro técnico: significa que a
   * frota já reocupou a vaga do plano enquanto o veículo estava vendido. A
   * mensagem diz o que aconteceu e as DUAS saídas possíveis — genérico
   * ("não foi possível") deixaria o operador sem ação.
   */
  protected confirmUndoSale(): void {
    const v = this.vehicle();
    if (!v || this.undoingSale()) return;
    this.actionError.set(null);
    this.undoingSale.set(true);
    this.vehiclesService.undoSale(v.id, 'Venda desfeita pelo operador').pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.undoingSale.set(false);
        this.undoOpen.set(false);
        this.vehicle.set(updated);
        this.refreshGerencia(updated.id);
        this.notify.success('Venda desfeita. O veículo voltou para a frota.');
      },
      error: (err: HttpErrorResponse) => {
        this.undoingSale.set(false);
        this.undoOpen.set(false);
        this.actionError.set(this.undoSaleErrorMessage(err));
      },
    });
  }

  private undoSaleErrorMessage(err: HttpErrorResponse): string {
    if (err.status === 409) {
      // O texto do servidor pode ser técnico; aqui o operador precisa das
      // saídas. Se o backend mandar uma mensagem própria, ela entra como
      // contexto no fim, sem substituir a explicação.
      const detail = this.apiErrors.messageFor(err, '');
      const base =
        'Não dá para desfazer a venda agora: a vaga deste veículo no plano já foi ocupada ' +
        'por outro carro da frota. Libere uma vaga (venda, exclua ou inative outro veículo) ' +
        'ou faça upgrade do plano e tente de novo.';
      return detail ? `${base} (${detail})` : base;
    }
    return this.apiErrors.messageFor(err, 'Não foi possível desfazer a venda.');
  }

  protected transitionStatus(target: 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE'): void {
    const v = this.vehicle();
    if (!v || this.transitioning() || this.sold() || v.status === 'RENTED') return;
    this.actionError.set(null);
    this.transitioning.set(true);
    this.vehiclesService.updateStatus(v.id, target).pipe(this.visit.ifStillOpen()).subscribe({
      next: (updated) => {
        this.transitioning.set(false);
        this.vehicle.set(updated);
        this.notify.success(`Status atualizado para ${vehicleStatusMeta(updated.status).label}.`);
      },
      error: (err: HttpErrorResponse) => {
        this.transitioning.set(false);
        this.actionError.set(
          this.apiErrors.messageFor(err, 'Não foi possível alterar o status.'),
        );
      },
    });
  }

  /**
   * Delegado a `vehicle-sale-copy.formatSaleDate`: era o MESMO corpo, byte a
   * byte. Uma cópia a menos para alguém consertar a âncora `T00:00:00` só de um
   * lado (é ela que impede o `Date` de voltar um dia no fuso do Brasil).
   */
  protected formatDate(iso: string | null | undefined): string {
    return formatSaleDate(iso);
  }

  protected formatPlate(plate: string | undefined): string {
    return formatPlate(plate);
  }
}


import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import {
  EMPTY,
  Observable,
  catchError,
  concatMap,
  defer,
  from,
  map,
  merge,
  of,
  switchMap,
  retry,
  tap,
  toArray,
} from 'rxjs';
import { soldLockReason } from './vehicle-sale-copy';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { PrimaryInput } from '../../components/primary-input/primary-input';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { ApiErrorService } from '../../services/api-error.service';
import { clearServerErrors } from '../../services/api-error';
import { NotificationService } from '../../services/notification.service';
import { FinancingFormFields } from '../../components/vehicles/financing-form-fields/financing-form-fields';
import { IpvaInstallmentsFields } from '../../components/vehicles/ipva-installments-fields/ipva-installments-fields';
import {
  IpvaDraft,
  IpvaExistingSummary,
  IpvaSeriesGroup,
  createIpvaSeriesGroup,
  ipvaSeriesFromGroup,
  ipvaYearOf,
  summarizeIpva,
} from '../../components/vehicles/ipva-installments-fields/ipva-series';
import { VehicleIpvaService } from '../../services/vehicle-ipva.service';
import { toCents } from '../../components/vehicles/financing-form-fields/financing-utils';
import { applyPtBrMoneyMaskToControl } from '../../utils/ptbr-money-mask';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { ptBrMoneyCents, ptBrMoneyValidator } from '../../utils/validators/ptbr-money.validator';
import { InsuranceFormFields } from '../../components/vehicles/insurance-form-fields/insurance-form-fields';
import { insuranceDateRangeValidator } from '../../components/vehicles/insurance-form-fields/insurance-utils';
import { VehiclesService } from '../../services/vehicles.service';
import { InsurancesService } from '../../services/insurances.service';
import { FipeOption, FipeService } from '../../services/fipe.service';
import { VEHICLE_LOOKUPS } from './vehicle-lookups.flags';
import { LoggerService } from '../../services/logger.service';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { OnboardingPathBar } from '../../components/onboarding-path/onboarding-path-bar';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import {
  ONBOARDING_STEPS,
  onboardingNextState,
  onboardingStepLabel,
  onboardingStepText,
} from '../../components/onboarding-path/onboarding-path';
import {
  CreateInsuranceRequest,
  InsuranceCoverage,
  InsurancePaymentMethod,
} from '../../types/insurance.types';
import {
  CreateFinancingRequest,
  CreateVehicleRequest,
  Financing,
  IpvaStatus,
  PlateLookupResult,
  UpdateVehicleRequest,
  VEHICLE_DOCUMENT_KIND_META,
  VEHICLE_FUEL_OPTIONS,
  VEHICLE_TYPE_OPTIONS,
  Vehicle,
  VehicleDocumentKind,
  VehicleFuel,
  VehicleSale,
  VehicleType,
} from '../../types/vehicle.types';
import { formatDocumentSize } from '../../components/documents/document-file-rules';
import { VehiclePhotoField } from '../../components/vehicles/vehicle-photo-field/vehicle-photo-field';
import { SessionService } from '../../services/session.service';
import {
  PendingDocumentsBlock,
  PendingSlotView,
} from '../../components/documents/pending-documents-block';
import { OPEN_BLOCK_PARAM } from '../../types/fleet-finance.types';
import { RETURN_PARAM, safeReturnUrl } from '../rentals/rental-readiness';
import { VehicleBrandPipe } from '../../pipes/vehicle-brand.pipe';
import { VehicleModelPipe } from '../../pipes/vehicle-model.pipe';
import { maskKm } from '../rentals/rental-create/cards/terms-rules';
import { intOf } from '../rentals/rental-wizard/wizard-format';
import { CompanyContactService } from '../../services/company-contact.service';
import { BR_UFS } from '../../utils/br-ufs';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import {
  applyMaskedDocumentInput,
  documentCheckDigitValidator,
  documentShapeValidator,
  maskDocument,
  normalizeDocument,
} from '../../utils/document-mask';

/** Detran passo 1 — as duas respostas de "Em nome de quem está o documento do carro?". */
type DocumentOwnerChoice = 'COMPANY' | 'THIRD_PARTY';

interface DocumentOwnerOption {
  value: DocumentOwnerChoice;
  label: string;
  hint: string;
}

/** Ajuda da UF quando ela veio do endereço da locadora (canvas Detran passo 1, rodada 2). */
const UF_FROM_COMPANY_HINT =
  'Veio do endereço da sua empresa. Troque se o carro for emplacado em outro estado.';
/** Ajuda da UF quando não há o que pré-preencher (locadora sem endereço) ou ela foi trocada. */
const UF_FROM_CRLV_HINT =
  'A placa Mercosul não mostra o estado. Veja no documento do carro (CRLV).';

const PLATE_PATTERN = /^([A-Z]{3}[0-9]{4}|[A-Z]{3}[0-9][A-Z][0-9]{2})$/;
const CHASSIS_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
const RENAVAM_PATTERN = /^\d{9,11}$/;

/**
 * Complemento do banner quando um bloco filho falha sem mensagem do servidor.
 * Fica no fim da frase — o prefixo ("O veículo foi salvo, mas …") é montado em
 * `childErrorMessage`.
 */
const CHILD_RETRY_HINT = 'Tente novamente em instantes.';

/**
 * Nota que explica o botão de placa desabilitado pós-501. É rederivada em
 * `onPlateInput`: como o desabilitado dura a sessão inteira, zerá-la ao
 * digitar deixaria um botão morto SEM explicação — o modo de falha que a
 * decisão do 501 existe para evitar.
 */
const PLATE_LOOKUP_OFF_NOTE = {
  kind: 'info',
  text: 'Busca por placa indisponível no momento.',
} as const;

/**
 * Arquivo escolhido no cadastro, ainda não (necessariamente) enviado.
 *
 * `status` é a memória do retry: se um upload falhar depois de o veículo ser
 * criado, o reenvio percorre esta lista e PULA o que já está `uploaded` —
 * reenviar duplicaria o documento, porque o backend ACRESCENTA (nenhum kind é
 * único, ver `VehicleDocumentKind`).
 */
interface PendingVehicleDocument {
  /** Id local, só para `track` e para marcar status — nunca vai ao servidor. */
  id: number;
  kind: VehicleDocumentKind;
  file: File;
  status: 'pending' | 'uploaded' | 'error';
}

/**
 * Combustível do provedor de placa → enum local, em MELHOR ESFORÇO: o
 * contrato manda texto livre ("Gasolina", "Álcool"…). Sem correspondência,
 * o campo simplesmente não é preenchido — nunca inventamos valor.
 */
function mapLookupFuel(raw: string | null): VehicleFuel | null {
  if (!raw) return null;
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (normalized === 'ALCOOL') return 'ETANOL';
  const match = VEHICLE_FUEL_OPTIONS.find(
    (opt) =>
      opt.value === normalized ||
      opt.label
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase() === normalized,
  );
  return match?.value ?? null;
}

/**
 * Ano numérico de um item de ano da FIPE. O `name` costuma começar pelo ano
 * ("2014 Gasolina"); "Zero KM" (code "32000-…") não tem ano — devolve null e
 * os campos de ano ficam como estão.
 */
function fipeYearNumber(option: FipeOption | undefined): number | null {
  if (!option) return null;
  for (const source of [option.name, option.code]) {
    const year = parseInt(source, 10);
    if (Number.isFinite(year) && year >= 1900 && year <= 2100) return year;
  }
  return null;
}

function yearRangeValidator(group: AbstractControl): ValidationErrors | null {
  const manufacture = group.get('yearManufacture')?.value;
  const model = group.get('yearModel')?.value;
  if (manufacture == null || model == null) return null;
  if (model < manufacture) return { yearModelRange: true };
  if (model > manufacture + 1) return { yearModelRange: true };
  return null;
}

@Component({
  selector: 'app-vehicle-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VehicleModelPipe,
    VehicleBrandPipe,
    ReactiveFormsModule,
    DefaultPageLayout,
    PageCard,
    PrimaryInput,
    FinancingFormFields,
    IpvaInstallmentsFields,
    InsuranceFormFields,
    AlertBanner,
    FormField,
    FieldControl,
    RouterLink,
    PendingDocumentsBlock,
    VehiclePhotoField,
    OnboardingPathBar,
    StatusChip,
  ],
  templateUrl: './vehicle-form.html',
})
export class VehicleForm implements OnInit {
  private readonly vehiclesService = inject(VehiclesService);
  private readonly insurancesService = inject(InsurancesService);
  private readonly fipe = inject(FipeService);
  private readonly logger = inject(LoggerService);
  private readonly activation = inject(FleetActivationService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly session = inject(SessionService);
  private readonly companyContact = inject(CompanyContactService);
  private readonly injector = inject(Injector);

  /**
   * Chaves das integrações (FIPE / placa). Hoje AMBAS desligadas por ordem do
   * dono — ver `vehicle-lookups.flags.ts`. Desligada, a feature não renderiza
   * NADA (nem controle desabilitado) e não dispara nenhuma requisição.
   */
  protected readonly lookups = inject(VEHICLE_LOOKUPS);

  protected readonly typeOptions = VEHICLE_TYPE_OPTIONS;
  private readonly ipvaService = inject(VehicleIpvaService);

  /**
   * IPVA em série (cadastro e edição), no molde de Seguro e Financiamento: Valor da parcela,
   * Parcelas, Início e Vencimento. No submit o grupo vira `ipvaQueue` (as parcelas a gravar) e
   * é fechado; a fila só perde o que o servidor confirmou, então o retry depois de falha parcial
   * não duplica. Editar/excluir parcela individual é na aba IPVA do veículo.
   */
  protected readonly ipvaSeries: IpvaSeriesGroup = createIpvaSeriesGroup();
  protected readonly showIpva = signal(false);
  /** Parcelas que já existem no servidor (edição): só o resumo; nunca são tocadas daqui. */
  protected readonly ipvaExisting = signal<IpvaExistingSummary | null>(null);
  private readonly ipvaQueue = signal<IpvaDraft[]>([]);
  /**
   * Os quatro campos do IPVA só travam o salvar com o bloco aberto e SEM fila pendente: depois
   * de uma falha parcial o retry reenvia a fila, não o grupo. É a MESMA leitura do `submit()` e
   * do `*` dos campos — as duas pontas não têm como divergir.
   */
  protected readonly ipvaSeriesRequired = computed(
    () => this.showIpva() && this.ipvaQueue().length === 0,
  );

  /**
   * Campos planos legados (ipvaAmount/ipvaDueDate/ipvaStatus). O backend ainda os aceita e,
   * a cada PUT, espelha o vencimento numa parcela — e se vierem NULOS numa edição ele apaga a
   * parcela espelhada do ano antigo. Por isso não há mais campo na tela, mas o valor carregado
   * é reenviado intacto (sem mudança = sem espelho). No cadastro vão nulos: não há o que espelhar.
   */
  private legacyIpva: {
    amount: number | null;
    dueDate: string | null;
    status: IpvaStatus | null;
  } = { amount: null, dueDate: null, status: null };
  protected readonly fuelOptions = VEHICLE_FUEL_OPTIONS;

  protected readonly editingId = signal<string | null>(null);

  /**
   * FEAT-0080: veio do gate de ativação (`?ativacao=1`) — mostra a faixa que
   * explica o redirect e oferece "Pular por enquanto". Só no fluxo de criação.
   */
  protected readonly fromActivation = signal(false);
  protected readonly isEdit = computed(() => this.editingId() !== null);

  /**
   * Onboarding v2 (prancha `OnbUnCarro`, 07/12): no 1º carro, só os obrigatórios. O resto
   * (cor, combustível, foto, documentação, licenciamento, compra, IPVA, financiamento, seguro
   * e documentos) espera no cartão fechado "Mais detalhes depois", até a pessoa abrir.
   */
  protected readonly moreDetails = signal(false);
  protected readonly compact = computed(
    () => this.fromActivation() && !this.isEdit() && !this.moreDetails(),
  );
  /** A barra "Passo 2 de 4" / "Cadastrar o 1º carro" do topo do 1º carro. */
  protected readonly pathStep = 2;
  protected readonly pathLeading = onboardingStepLabel(2);
  protected readonly pathTrailing = ONBOARDING_STEPS[1];
  protected readonly pathText = onboardingStepText(2);
  /** O POST deste formulário passou: o detalhe abre com o cartão de próximo passo. */
  private createdHere = false;

  // ---- trava no aluguel (08/12): the rental's "Completar" opens here and comes back
  /** The rental to go back to after saving: editing only, and only `/alugueis/novo…` (`safeReturnUrl`). */
  protected readonly returnUrl =
    this.route.snapshot.paramMap.get('id') !== null
      ? safeReturnUrl(this.route.snapshot.queryParamMap?.get(RETURN_PARAM))
      : null;
  /** `?abrir=renavam|chassi`: the missing field lives in Documentação; the return line goes above it. */
  protected readonly returnOpensDocs = ['renavam', 'chassi'].includes(
    this.route.snapshot.queryParamMap?.get(OPEN_BLOCK_PARAM) ?? '',
  );

  /** After saving an existing vehicle: back to the rental when it came from "Completar", else the detail. */
  private openVehicle(id: string): void {
    if (!this.createdHere && this.returnUrl) {
      this.router.navigateByUrl(this.returnUrl);
      return;
    }
    this.router.navigate(['/veiculos', id]);
  }

  /** Brings the return line (above Documentação) into view once the vehicle is on screen. */
  private revealReturnLine(): void {
    if (!this.returnUrl || !this.returnOpensDocs) return;
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>('[data-testid="return-to-rental"]')
          ?.scrollIntoView?.({ block: 'start' }),
      { injector: this.injector },
    );
  }
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Copy overrides per validator key for the `app-form-field` message resolver. */
  protected readonly plateMessages: Readonly<Record<string, string>> = {
    required: 'Informe a placa.',
    pattern: 'Placa inválida. Use ABC1234 ou ABC1D23.',
  };
  protected readonly chassisMessages: Readonly<Record<string, string>> = {
    pattern: 'Chassi deve ter 17 caracteres (sem I, O, Q).',
  };
  protected readonly renavamMessages: Readonly<Record<string, string>> = {
    pattern: 'RENAVAM deve ter entre 9 e 11 dígitos.',
  };
  protected readonly ownerDocumentMessages: Readonly<Record<string, string>> = {
    documentShape: 'Informe um CPF (11 dígitos) ou um CNPJ (14 caracteres).',
    documentInvalid: 'Documento inválido. Confira os números digitados.',
  };

  // ---- Detran passo 1: UF do emplacamento + dono do documento ------------
  protected readonly ufOptions = BR_UFS;

  /** UF do endereço da locadora (Minha empresa), já validada contra as 27 siglas. */
  private readonly companyUf = signal<string | null>(null);
  private readonly companyName = signal('');
  private readonly companyDocumentType = signal<string | null>(null);

  /** O que está gravado no servidor (edição). O PUT só leva o que MUDOU. */
  private storedPlateUf = '';
  private storedOwnerIsCompany = true;

  /**
   * Documento do dono como a leitura devolve: SEMPRE mascarado. Só aparece como ajuda —
   * nunca volta no PUT (o back responde 400), e o campo vazio quer dizer "manter".
   */
  protected readonly ownerDocumentMasked = signal<string | null>(null);

  /**
   * Chassi/RENAVAM como estão gravados no servidor (`''` = sem valor). O PUT só os carrega
   * quando o usuário MUDOU o campo nesta edição; e o formato só é cobrado do que mudou — um
   * valor antigo fora do padrão nunca trava o salvar de outra alteração. Declarados ANTES de
   * `form`: os validadores abaixo leem estes campos já na construção dos controles.
   */
  private storedChassis = '';
  private storedRenavam = '';

  protected readonly plateDisplay = signal('');

  // ---- Catálogo FIPE (FEAT-0084) ----------------------------------------

  /**
   * `fipe` = selects encadeados marca → modelo → ano; `manual` = digitação
   * livre (escape hatch OBRIGATÓRIO — carro fora da FIPE existe). Cadastro
   * abre em `fipe`; edição abre em `manual` (os valores já estão nos campos e
   * selects vazios seriam regressão). Qualquer falha da FIPE cai para manual
   * em silêncio: o catálogo nunca pode bloquear um cadastro.
   */
  protected readonly catalogMode = signal<'fipe' | 'manual'>('manual');
  protected readonly fipeBrands = signal<FipeOption[]>([]);
  protected readonly fipeModels = signal<FipeOption[]>([]);
  protected readonly fipeYears = signal<FipeOption[]>([]);
  protected readonly fipeBrandCode = signal('');
  protected readonly fipeModelCode = signal('');
  protected readonly fipeYearCode = signal('');
  protected readonly fipeLoading = signal<'brands' | 'models' | 'years' | null>(null);

  /** Nota de uma linha quando o catálogo respondeu vazio — sem ela o toggle vira controle morto. */
  protected readonly fipeCatalogNote = signal<string | null>(null);

  // ---- Busca pela placa (FEAT-0082) --------------------------------------

  protected readonly plateLookupBusy = signal(false);

  /** Nota discreta sob o botão — nunca banner, nunca toast, nunca bloqueia. */
  protected readonly plateLookupNote = signal<{ kind: 'info' | 'success'; text: string } | null>(
    null,
  );

  /**
   * O botão só existe com placa completa e válida. Vendido: formulário
   * inteiro é inerte. Um 501 anterior NÃO o esconde — controle que some sob
   * o cursor é um modo de falha próprio (decisão do orquestrador): ele fica
   * visível porém desabilitado, com nota de uma linha, e a sessão não tenta
   * de novo.
   */
  protected readonly plateLookupAvailable = computed(
    () =>
      this.lookups.plateLookup && !this.sold() && PLATE_PATTERN.test(this.plateDisplay()),
  );

  /** Desabilitado enquanto voa OU depois de um 501 nesta sessão. */
  protected readonly plateLookupDisabled = computed(
    () => this.plateLookupBusy() || this.vehiclesService.plateLookupUnavailable(),
  );

  protected readonly showFinancing = signal(false);
  /**
   * Bloco de seguro (opcional). O backend admite apenas UMA apólice ACTIVE por
   * veículo e responde 409 no POST quando já existe — o erro cai no banner
   * inline (`handleInsuranceError`), nunca em toast.
   */
  protected readonly showInsurance = signal(false);

  /**
   * Financiamento ATIVO já vinculado ao veículo (vem em `GET /vehicles/{id}`).
   * O backend só admite um ativo por veículo — `createFinancing` responde 409
   * quando já existe — e não expõe endpoint de atualização (apenas quitar e
   * excluir). Por isso a edição do veículo só oferece ADICIONAR quando este
   * signal está `null`; havendo um ativo, mostramos o resumo somente-leitura
   * com link para a tela do financiamento.
   */
  protected readonly existingFinancing = signal<Financing | null>(null);
  protected readonly canAddFinancing = computed(
    () => !this.isEdit() || this.existingFinancing() === null,
  );

  /**
   * O bloco de documentos só existe no fluxo de CADASTRO — na edição, quem
   * cuida dos anexos é o card do detalhe. O portão é um signal próprio, e NÃO
   * `isEdit()`: quando um filho falha, `editingId` é promovido e `isEdit()`
   * vira true com o form ainda montado — o bloco precisa continuar visível
   * para o retry subir só o que faltou.
   */
  protected readonly documentsEnabled = signal(true);

  // ---- Veículo VENDIDO: formulário em somente-leitura (FIX-0250) ----------

  /**
   * A venda do veículo carregado. `null` na criação e enquanto não carregou.
   *
   * O deep-link para `/veiculos/:id/editar` continua acessível num vendido — o
   * backend recusa o PUT com 409 (`assertNotSold`), mas descobrir isso só no
   * "Salvar", depois de preencher a tela inteira, é trabalho jogado fora. A
   * tela passa a dizer a regra ANTES.
   */
  protected readonly sale = signal<VehicleSale | null>(null);

  protected readonly sold = computed(() => this.sale() !== null);

  /**
   * A MESMA explicação do detalhe, da mesma fonte (`vehicle-sale-copy`): vira
   * o texto do aviso e o `title` dos controles desabilitados.
   */
  protected readonly soldLockReason = computed(() => soldLockReason(this.sale()));
  protected readonly pendingDocuments = signal<PendingVehicleDocument[]>([]);

  // ---- Foto do veículo (opcional; anexo PHOTO) -----------------------------

  /**
   * Só dono e gerente veem o campo. A rota já é `roleGuard(['OWNER','MANAGER'])`
   * e o servidor recusa o envio a quem não é operador; esta leitura (fail-closed:
   * sem papel conhecido, sem campo) é a terceira camada, para o motorista nunca
   * ver um controle que não é dele.
   */
  protected readonly canManagePhoto = ['OWNER', 'MANAGER'].includes(
    this.session.getCompanyRoleFromToken() ?? '',
  );

  /** Foto escolhida e ainda não enviada: cadastro, ou TROCA na edição. */
  protected readonly photoFile = signal<File | null>(null);

  /**
   * O campo ainda está comprimindo a foto escolhida. Segura o Salvar: o arquivo
   * só chega ao `photoFile` no fim, e salvar antes disso cadastraria o veículo
   * sem a foto que o usuário acabou de escolher.
   */
  protected readonly photoPreparing = signal(false);

  /** O anexo PHOTO já gravado (edição). `url` é assinada e pode faltar. */
  protected readonly existingPhoto = signal<{ id: string; url: string | null } | null>(null);

  /** Edição: o usuário pediu para remover a foto gravada (vale ao salvar). */
  protected readonly photoMarkedForRemoval = signal(false);

  /** A listagem de anexos falhou: sem saber se há foto, o campo não oferece trocar. */
  protected readonly photoLoadFailed = signal(false);

  /**
   * Aviso de falha da foto DEPOIS de o veículo ser salvo. Enquanto existir, o
   * card mostra o botão de reenvio: o cadastro nunca se perde por causa da foto.
   */
  protected readonly photoFailure = signal<string | null>(null);
  private photoSaved = false;
  /** Outros PHOTO do servidor além do exibido (resposta perdida); a limpeza os apaga. */
  private extraPhotoIds: string[] = [];
  /** Edição: a listagem de anexos ainda não respondeu; trocar agora enviaria sem apagar a atual. */
  protected readonly photoLoading = signal(false);

  protected readonly photoCurrentUrl = computed(() =>
    this.photoMarkedForRemoval() ? null : (this.existingPhoto()?.url ?? null),
  );
  protected readonly photoHasCurrent = computed(
    () => this.existingPhoto() !== null && !this.photoMarkedForRemoval(),
  );
  protected readonly photoRetryLabel = computed(() =>
    this.photoFile() ? 'Tentar enviar a foto de novo' : 'Tentar remover a foto de novo',
  );
  private nextPendingDocumentId = 1;

  /**
   * Um slot por tipo, na visão do `PendingDocumentsBlock` compartilhado
   * (FIX-0232). O FORM segue dono do estado: UM arquivo por tipo, escolher de
   * novo SUBSTITUI o pendente (e zera um `error` anterior); o que já subiu
   * (`uploaded`) tranca o slot — o anexo pertence ao veículo e sai só pelo
   * card do detalhe.
   */
  protected readonly documentSlots = computed<PendingSlotView[]>(() =>
    (
      [
        { kind: 'CRLV', hint: 'Sempre o mais recente; anexar de novo substitui.' },
        { kind: 'OTHER', hint: 'Qualquer outro arquivo do veículo.' },
      ] as const
    ).map((def) => {
      const docs = this.pendingDocuments().filter((d) => d.kind === def.kind);
      return {
        kind: def.kind,
        label: VEHICLE_DOCUMENT_KIND_META[def.kind],
        hint: def.hint,
        files: docs.map((d) => ({
          id: d.id,
          name: d.file.name,
          sizeText: formatDocumentSize(d.file.size),
          sent: d.status === 'uploaded',
        })),
        sent: docs.some((d) => d.status === 'uploaded'),
      };
    }),
  );

  protected readonly form = this.fb.nonNullable.group(
    {
      plate: ['', [Validators.required, Validators.pattern(PLATE_PATTERN)]],
      type: ['CAR' as VehicleType, [Validators.required]],
      brand: ['', [Validators.required, Validators.maxLength(60)]],
      model: ['', [Validators.required, Validators.maxLength(80)]],
      yearManufacture: [
        new Date().getFullYear(),
        [Validators.required, Validators.min(1900), Validators.max(2100)],
      ],
      yearModel: [
        new Date().getFullYear(),
        [Validators.required, Validators.min(1900), Validators.max(2100)],
      ],
      chassis: ['', [this.unlessStored(() => this.storedChassis, CHASSIS_PATTERN)]],
      // N4 (23/11) — texto com ponto de milhar, como o km do aluguel ("45.000"); sem o "0"
      // inicial que virava "030000". O payload leva o número (`intOf`, a mesma leitura).
      hodometer: ['', [Validators.required, Validators.pattern(/^(\d+|\d{1,3}(\.\d{3})+)$/)]],
      licensingExpiration: [''],
      renavam: ['', [this.unlessStored(() => this.storedRenavam, RENAVAM_PATTERN)]],
      color: [''],
      purchaseDate: [''],
      // TEXTO pt-BR no form (máscara de milhar ao digitar), centavos no payload.
      // `Validators.min(0)` saiu com o `type="number"`: a gramática não tem
      // sinal, então negativo já é recusado como formato.
      purchasePrice: ['', [ptBrMoneyValidator({ optional: true })]],
      fuel: ['' as VehicleFuel | ''],
      // Detran passo 1 — nenhum dos três é obrigatório: sem eles o carro salva e fica com
      // o chip "Falta dado para consultar" na lista.
      plateUf: [''],
      documentOwnerIsCompany: [true],
      ownerDocument: ['', [documentShapeValidator(), documentCheckDigitValidator()]],
    },
    { validators: [yearRangeValidator] },
  );

  private readonly plateUfValue = toSignal(this.form.controls.plateUf.valueChanges, {
    initialValue: this.form.controls.plateUf.value,
  });
  private readonly ownerIsCompanyValue = toSignal(
    this.form.controls.documentOwnerIsCompany.valueChanges,
    { initialValue: this.form.controls.documentOwnerIsCompany.value },
  );

  protected readonly ownerChoice = computed<DocumentOwnerChoice>(() =>
    this.ownerIsCompanyValue() ? 'COMPANY' : 'THIRD_PARTY',
  );

  /** As duas opções do canvas; a primeira diz de quem é o documento usado. */
  protected readonly ownerOptions = computed<DocumentOwnerOption[]>(() => {
    const name = this.companyName().trim();
    const type = this.companyDocumentType();
    // Sem tipo informado, o texto não arrisca "CNPJ" para uma locadora que pode ser CPF.
    const doc = type === 'CPF' || type === 'CNPJ' ? `o ${type}` : 'o documento';
    return [
      {
        value: 'COMPANY',
        label: 'Da minha empresa',
        hint: name ? `Usa ${doc} da ${name}` : 'Usa o documento da sua empresa',
      },
      {
        value: 'THIRD_PARTY',
        label: 'De outra pessoa ou empresa',
        hint: 'Digite o CPF ou o CNPJ do dono',
      },
    ];
  });

  /**
   * A ajuda "Veio do endereço da sua empresa" só é verdade enquanto o campo mostra a UF
   * da locadora; trocada (ou sem endereço), volta a ajuda do CRLV.
   */
  protected readonly plateUfHint = computed(() => {
    const companyUf = this.companyUf();
    return companyUf !== null && this.plateUfValue() === companyUf
      ? UF_FROM_COMPANY_HINT
      : UF_FROM_CRLV_HINT;
  });

  /** Edição com documento gravado: o campo vazio mantém o atual. */
  protected readonly ownerDocumentHint = computed(() => {
    const masked = this.ownerDocumentMasked();
    const base = 'Usado só para consultar os débitos no Detran. Fica guardado com criptografia.';
    return masked ? `Já informado: ${masked}. Deixe em branco para manter. ${base}` : base;
  });

  protected readonly financingForm = this.fb.nonNullable.group({
    contractDate: ['', [Validators.required]],
    purchasePrice: ['', [ptBrMoneyValidator({ minCents: 1 })]],
    downPayment: ['', [ptBrMoneyValidator({ optional: true })]],
    installments: [0, [Validators.min(0)]],
    installmentAmount: ['', [ptBrMoneyValidator({ optional: true })]],
  });

  protected readonly insuranceForm = this.fb.nonNullable.group(
    {
      insurer: ['', [Validators.required, Validators.maxLength(120)]],
      policyNumber: ['', [Validators.required, Validators.maxLength(60)]],
      coverageType: ['' as InsuranceCoverage | '', [Validators.required]],
      premiumAmount: ['', [ptBrMoneyValidator({ minCents: 1 })]],
      deductibleAmount: [null as number | null, [Validators.min(0)]],
      startDate: ['', [Validators.required]],
      endDate: ['', [Validators.required]],
      paymentMethod: ['' as InsurancePaymentMethod | ''],
      notes: [''],
    },
    { validators: [insuranceDateRangeValidator] },
  );

  /**
   * Formulário que originou o banner de validação do submit. Enquanto apontar
   * para um grupo, o banner some sozinho assim que esse grupo voltar a ser
   * válido — banners de erro do servidor não passam por aqui (ficam até a
   * próxima ação, como antes).
   */
  private bannerSource: AbstractControl | null = null;

  constructor() {
    merge(
      this.form.statusChanges,
      this.financingForm.statusChanges,
      this.insuranceForm.statusChanges,
      this.ipvaSeries.statusChanges,
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.bannerSource?.valid) {
          this.bannerSource = null;
          this.error.set(null);
        }
      });
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    this.fromActivation.set(
      id === null && this.route.snapshot.queryParamMap.get('ativacao') === '1',
    );
    if (id) {
      this.editingId.set(id);
      this.documentsEnabled.set(false);
      this.loadVehicle(id);
    } else if (this.lookups.fipeCatalog) {
      // Cadastro abre no catálogo FIPE; se as marcas falharem, o próprio
      // enterFipeMode devolve o modo manual em silêncio. Com a chave
      // desligada o formulário nasce (e permanece) no manual de sempre.
      this.enterFipeMode();
    }
    this.loadCompanyForDetran(id === null);
  }

  /**
   * Detran passo 1 — nome, tipo de documento e UF da locadora (Minha empresa).
   *
   * No CADASTRO a UF do emplacamento já nasce com a UF do endereço da locadora; a pessoa
   * troca se o carro for de outro estado. Na edição o campo mostra o que está gravado.
   * Falha aqui é silenciosa: o formulário funciona sem esses textos, só sem o atalho.
   * `OWNED_HTTP_ERRORS` tira o toast de 0/403/5xx e a rede de segurança de 4xx (o 401
   * segue com o interceptor); o `claim` no erro é a segunda metade da mesma promessa.
   */
  private loadCompanyForDetran(prefillUf: boolean): void {
    this.companyContact.load(new HttpContext().set(OWNED_HTTP_ERRORS, true)).subscribe({
      next: (snapshot) => {
        this.companyName.set(snapshot.name ?? '');
        this.companyDocumentType.set(snapshot.documentType ?? null);
        const uf = (snapshot.contact?.addressUf ?? '').trim().toUpperCase();
        if (!BR_UFS.includes(uf)) return;
        this.companyUf.set(uf);
        // Só preenche o que a pessoa ainda não mexeu: a resposta pode chegar depois de ela
        // já ter escolhido outra UF.
        const control = this.form.controls.plateUf;
        if (prefillUf && !this.isEdit() && !control.dirty && control.value === '') {
          control.setValue(uf);
        }
      },
      error: (err: unknown) => {
        // Sem empresa no token ou falha de rede: segue sem pré-preencher, sem toast.
        this.apiErrors.claim(err);
      },
    });
  }

  /** "Em nome de quem está o documento do carro?" — os rádios não são um controle do form. */
  protected onOwnerChoice(choice: string | null): void {
    if (this.sold()) return;
    const isCompany = choice !== 'THIRD_PARTY';
    const control = this.form.controls.documentOwnerIsCompany;
    if (control.value === isCompany) return;
    control.setValue(isCompany);
    control.markAsDirty();
    // O documento do terceiro só existe com "De outra pessoa ou empresa": um valor meio
    // digitado (e inválido) não pode travar o salvar de quem voltou para a empresa.
    if (isCompany) this.form.controls.ownerDocument.reset('');
  }

  protected onOwnerDocumentInput(event: Event): void {
    if (this.sold()) return;
    applyMaskedDocumentInput(event, this.form.controls.ownerDocument, maskDocument);
  }

  // ---- Catálogo FIPE (FEAT-0084) ----------------------------------------

  protected enterFipeMode(): void {
    if (!this.lookups.fipeCatalog || this.sold()) return;
    this.catalogMode.set('fipe');
    this.fipeCatalogNote.set(null);
    // Reentrada começa a cadeia do zero: sem isto, voltar depois de um
    // "modelos vazios" reabria o modo FIPE com a marca ainda escolhida e
    // `fipeModels()` vazio — select de modelo habilitado, sem opções, com o
    // control obrigatório. Beco sem saída em dois cliques.
    this.fipeBrandCode.set('');
    this.fipeModelCode.set('');
    this.fipeYearCode.set('');
    this.fipeModels.set([]);
    this.fipeYears.set([]);
    if (this.fipeBrands().length > 0) return;
    this.fipeLoading.set('brands');
    this.fipe.brands().subscribe({
      next: (brands) => {
        this.fipeBrands.set(brands);
        this.fipeLoading.set(null);
        // Catálogo vazio é tão inútil quanto indisponível: modo manual — mas
        // com uma linha dizendo o porquê, senão o toggle parece quebrado.
        if (brands.length === 0) {
          this.catalogMode.set('manual');
          this.fipeCatalogNote.set(
            'O catálogo FIPE está indisponível no momento. Preencha manualmente.',
          );
        }
      },
      error: () => {
        this.fipeLoading.set(null);
        this.catalogMode.set('manual');
      },
    });
  }

  protected useManualMode(): void {
    this.catalogMode.set('manual');
  }

  protected onFipeBrandChange(event: Event): void {
    if (this.sold()) return;
    const code = (event.target as HTMLSelectElement).value;
    this.fipeBrandCode.set(code);
    this.fipeModelCode.set('');
    this.fipeYearCode.set('');
    this.fipeModels.set([]);
    this.fipeYears.set([]);
    if (!code) return;

    const brand = this.fipeBrands().find((b) => b.code === code);
    if (brand) {
      this.form.controls.brand.setValue(brand.name);
      this.form.controls.brand.markAsTouched();
    }
    this.fipeLoading.set('models');
    this.fipe.models(code).subscribe({
      next: (models) => {
        this.fipeModels.set(models);
        this.fipeLoading.set(null);
        // Lista vazia deixaria um select habilitado sem opções, com `model`
        // obrigatório — beco sem saída. Mesmo tratamento das marcas.
        if (models.length === 0) {
          this.catalogMode.set('manual');
          this.fipeCatalogNote.set(
            'A FIPE não listou modelos para esta marca. Preencha manualmente.',
          );
        }
      },
      error: () => {
        // Marca já foi para o campo; o resto o usuário digita.
        this.fipeLoading.set(null);
        this.catalogMode.set('manual');
      },
    });
  }

  protected onFipeModelChange(event: Event): void {
    if (this.sold()) return;
    const code = (event.target as HTMLSelectElement).value;
    this.fipeModelCode.set(code);
    this.fipeYearCode.set('');
    this.fipeYears.set([]);
    if (!code) return;

    const model = this.fipeModels().find((m) => m.code === code);
    if (model) {
      this.form.controls.model.setValue(model.name);
      this.form.controls.model.markAsTouched();
    }
    this.fipeLoading.set('years');
    this.fipe.years(this.fipeBrandCode(), code).subscribe({
      next: (years) => {
        this.fipeYears.set(years);
        this.fipeLoading.set(null);
        if (years.length === 0) {
          // Marca e modelo já estão nos campos; os anos o usuário digita.
          this.catalogMode.set('manual');
          this.fipeCatalogNote.set(
            'A FIPE não listou anos para este modelo. Preencha os anos manualmente.',
          );
        }
      },
      error: () => {
        this.fipeLoading.set(null);
        this.catalogMode.set('manual');
      },
    });
  }

  protected onFipeYearChange(event: Event): void {
    if (this.sold()) return;
    const code = (event.target as HTMLSelectElement).value;
    this.fipeYearCode.set(code);
    const year = fipeYearNumber(this.fipeYears().find((y) => y.code === code));
    if (year === null) return; // "Zero KM" e afins: anos ficam como estão.
    // Mesmo ano nos dois campos satisfaz o yearRangeValidator; fabricação
    // ano-1 (modelo seguinte) continua um ajuste manual legítimo depois.
    this.form.patchValue({ yearManufacture: year, yearModel: year });
    this.form.controls.yearManufacture.markAsTouched();
    this.form.controls.yearModel.markAsTouched();
  }

  // ---- Busca pela placa (FEAT-0082) --------------------------------------

  protected lookupPlate(): void {
    // Guarda de duplo disparo (busca em voo), de sessão pós-501 (o botão
    // fica visível porém desabilitado; esta é a metade programática) e da
    // chave desligada (nenhuma requisição sai).
    if (!this.lookups.plateLookup || this.plateLookupDisabled() || this.sold()) return;
    const plate = this.form.controls.plate.value;
    if (!PLATE_PATTERN.test(plate)) return;

    this.plateLookupBusy.set(true);
    this.plateLookupNote.set(null);
    this.vehiclesService.plateLookup(plate).subscribe({
      next: (result) => {
        this.plateLookupBusy.set(false);
        if (result === null) {
          // 204: placa não encontrada — mensagem discreta, formulário intacto.
          this.plateLookupNote.set({
            kind: 'info',
            text: 'Placa não encontrada na base. Preencha os dados manualmente.',
          });
          return;
        }
        this.applyPlateLookup(result);
      },
      error: (err: HttpErrorResponse) => {
        this.plateLookupBusy.set(false);
        this.handlePlateLookupError(err);
      },
    });
  }

  private applyPlateLookup(result: PlateLookupResult): void {
    const patch: Partial<{
      brand: string;
      model: string;
      yearManufacture: number;
      yearModel: number;
      color: string;
      fuel: VehicleFuel | '';
    }> = {};
    if (result.brand) patch.brand = result.brand;
    if (result.model) patch.model = result.model;
    if (result.manufactureYear != null) patch.yearManufacture = result.manufactureYear;
    if (result.modelYear != null) patch.yearModel = result.modelYear;
    if (result.color) patch.color = result.color;
    const fuel = mapLookupFuel(result.fuel);
    if (fuel) patch.fuel = fuel;

    this.form.patchValue(patch);
    // Os valores vieram como texto — o modo manual é onde eles são visíveis
    // e editáveis; os selects FIPE não têm como refletir texto do provedor.
    this.catalogMode.set('manual');
    this.plateLookupNote.set({
      kind: 'success',
      text: 'Dados preenchidos pela placa. Confira e ajuste o que precisar.',
    });
  }

  /**
   * Tradução por status do contrato congelado (FEAT-0081). Sempre passa por
   * `messageFor` primeiro: é o claim que mantém o toast do interceptor quieto.
   * Nada aqui bloqueia o cadastro — a nota é discreta e o formulário segue.
   */
  private handlePlateLookupError(err: HttpErrorResponse): void {
    const serverMessage = this.apiErrors.messageFor(err, '');
    switch (err.status) {
      case 400:
        this.plateLookupNote.set({ kind: 'info', text: 'Placa inválida para consulta.' });
        return;
      case 402:
        // ATENÇÃO (contrato): 402 aqui é papel sem permissão (OWNER/MANAGER),
        // NÃO plano — jamais upsell.
        this.plateLookupNote.set({
          kind: 'info',
          text: 'A busca por placa não está disponível para o seu papel nesta empresa.',
        });
        return;
      case 429: {
        const retryAfter = Number(err.headers?.get('Retry-After'));
        this.plateLookupNote.set({
          kind: 'info',
          text:
            Number.isFinite(retryAfter) && retryAfter > 0
              ? `Muitas buscas seguidas. Aguarde ${Math.ceil(retryAfter)} segundos e tente de novo.`
              : 'Muitas buscas seguidas. Aguarde um instante e tente de novo.',
        });
        return;
      }
      case 501:
        // Feature desligada: o service marcou a sessão — o botão FICA visível
        // porém desabilitado (controle que some sob o cursor é um modo de
        // falha próprio; decisão do orquestrador), com nota de uma linha.
        this.plateLookupNote.set(PLATE_LOOKUP_OFF_NOTE);
        return;
      case 503:
        this.plateLookupNote.set({
          kind: 'info',
          text: 'O provedor de consulta está fora do ar. Tente novamente em instantes.',
        });
        return;
      default:
        // Frase genérica para o usuário; a mensagem crua do servidor vai para
        // o log — copy de erro não revisada não é interface.
        this.logger.warn('[plate-lookup] status fora do contrato', {
          status: err.status,
          serverMessage,
        });
        this.plateLookupNote.set({
          kind: 'info',
          text: 'Não foi possível buscar os dados da placa.',
        });
    }
  }

  protected onPlateInput(event: Event): void {
    // Vendido: o input está `disabled` no template; esta guarda cobre o
    // caminho programático — escrever num controle travado é estado fantasma.
    if (this.sold()) return;
    const raw = (event.target as HTMLInputElement).value
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 7);
    this.form.controls.plate.setValue(raw);
    this.form.controls.plate.markAsTouched();
    this.plateDisplay.set(raw);
    // A nota descreve a ÚLTIMA busca; digitar outra placa a torna mentirosa
    // ("dados preenchidos" da placa anterior) — some junto com a digitação.
    // EXCEÇÃO: a indisponibilidade (501) vale a sessão toda e explica o botão
    // desabilitado — rederivada aqui em vez de zerada.
    this.plateLookupNote.set(
      this.vehiclesService.plateLookupUnavailable() ? PLATE_LOOKUP_OFF_NOTE : null,
    );
  }

  protected onChassisInput(event: Event): void {
    // Vendido: o input está `disabled` no template; esta guarda cobre o
    // caminho programático — escrever num controle travado é estado fantasma.
    if (this.sold()) return;
    const raw = (event.target as HTMLInputElement).value
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 17);
    this.form.controls.chassis.setValue(raw);
    this.form.controls.chassis.markAsTouched();
  }

  protected onRenavamInput(event: Event): void {
    // Vendido: o input está `disabled` no template; esta guarda cobre o
    // caminho programático — escrever num controle travado é estado fantasma.
    if (this.sold()) return;
    const raw = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 11);
    this.form.controls.renavam.setValue(raw);
    this.form.controls.renavam.markAsTouched();
  }

  /** N4 — a máscara do km do aluguel: só dígitos, ponto de milhar, cursor no mesmo dígito. */
  protected onHodometerInput(event: Event): void {
    if (this.sold()) return;
    const el = event.target as HTMLInputElement;
    const { value, caret } = maskKm(el.value, el.selectionStart ?? el.value.length);
    this.form.controls.hodometer.setValue(value);
    el.value = value;
    el.setSelectionRange(caret, caret);
  }

  private loadVehicle(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.vehiclesService.getOne(id).subscribe({
      next: (v) => {
        this.plateDisplay.set(v.plate ?? '');
        this.existingFinancing.set(v.activeFinancing ?? null);
        this.sale.set(v.sale ?? null);
        // Vendido: os três formulários ficam inertes de verdade, não só com o
        // botão desabilitado. `emitEvent: false` para o disable não disparar
        // revalidação/valueChanges enquanto a tela ainda está montando.
        if (v.sale) {
          this.form.disable({ emitEvent: false });
          this.financingForm.disable({ emitEvent: false });
          this.insuranceForm.disable({ emitEvent: false });
        } else {
          // Só depois de saber se o carro foi vendido: vendido não abre bloco nenhum.
          this.openBlockFromQuery(this.route.snapshot.queryParamMap.get(OPEN_BLOCK_PARAM));
          this.revealReturnLine();
        }
        // Antes do patchValue: a validação que ele dispara já compara com o gravado.
        this.storedChassis = v.chassis ?? '';
        this.storedRenavam = v.renavam ?? '';
        this.rememberDetranFields(v);
        this.form.patchValue({
          plate: v.plate,
          type: v.type,
          brand: v.brand,
          model: v.model,
          yearManufacture: v.yearManufacture,
          yearModel: v.yearModel,
          chassis: v.chassis ?? '',
          hodometer: v.hodometer == null ? '' : maskKm(String(v.hodometer), 0).value,
          licensingExpiration: v.licensingExpiration ?? '',
          renavam: v.renavam ?? '',
          color: v.color ?? '',
          purchaseDate: v.purchaseDate ?? '',
          purchasePrice: v.purchasePrice != null ? formatPtBrMoney(v.purchasePrice) : '',
          fuel: (v.fuel ?? '') as VehicleFuel | '',
          plateUf: this.storedPlateUf,
          documentOwnerIsCompany: this.storedOwnerIsCompany,
          // Nunca o mascarado: o campo vazio quer dizer "manter o documento gravado".
          ownerDocument: '',
        });
        this.legacyIpva = {
          amount: v.ipvaAmount ?? null,
          dueDate: v.ipvaDueDate ?? null,
          status: (v.ipvaStatus ?? null) as IpvaStatus | null,
        };
        this.loading.set(false);
        this.loadIpvaInstallments(id);
        this.loadExistingPhoto(id);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, 'Veículo não encontrado.'));
        this.loading.set(false);
      },
    });
  }

  /** O que o servidor tem gravado dos campos do Detran vira a base do "só manda o que mudou". */
  private rememberDetranFields(v: Vehicle): void {
    this.storedPlateUf = (v.plateUf ?? '').toUpperCase();
    this.storedOwnerIsCompany = v.documentOwnerIsCompany ?? true;
    this.ownerDocumentMasked.set(v.ownerDocumentMasked ?? null);
  }

  /** Edição: traz as parcelas de todos os exercícios só para o resumo do card de IPVA. */
  private loadIpvaInstallments(vehicleId: string): void {
    this.ipvaService.listYears(vehicleId).subscribe({
      next: (years) => {
        const all = years.flatMap((y) => y.installments);
        this.ipvaExisting.set(all.length > 0 ? summarizeIpva(all) : null);
      },
      // Sem o resumo o card só oferece a geração; nada é apagado nem reenviado.
      error: () => undefined,
    });
  }

  protected toggleIpva(): void {
    if (this.sold()) return;
    this.showIpva.update((v) => !v);
  }

  /** O bloco de IPVA só é enviado quando aberto (ou quando sobrou fila de um envio que falhou). */
  protected willSubmitIpva(): boolean {
    return this.showIpva() || this.ipvaQueue().length > 0;
  }

  /** Edição: acha o anexo PHOTO e pede a URL assinada para a miniatura. */
  private loadExistingPhoto(vehicleId: string): void {
    if (!this.canManagePhoto) return;
    this.photoLoading.set(true);
    this.vehiclesService.listDocuments(vehicleId).subscribe({
      next: (docs) => {
        this.photoLoading.set(false);
        const photo = (Array.isArray(docs) ? docs : []).find((d) => d.kind === 'PHOTO');
        if (!photo) return;
        this.existingPhoto.set({ id: photo.id, url: null });
        this.vehiclesService.documentSignedUrl(vehicleId, photo.id).subscribe({
          next: (res) => this.existingPhoto.update((p) => (p ? { ...p, url: res.url } : p)),
          // Sem URL a miniatura é o placeholder; trocar e remover seguem possíveis.
          error: () => undefined,
        });
      },
      error: () => {
        this.photoLoading.set(false);
        this.photoLoadFailed.set(true);
      },
    });
  }

  protected onPhotoPicked(file: File): void {
    if (this.sold() || this.saving()) return;
    this.photoFile.set(file);
    this.photoMarkedForRemoval.set(false);
    this.photoFailure.set(null);
  }

  protected onPhotoRemoved(): void {
    if (this.sold() || this.saving()) return;
    this.photoFailure.set(null);
    if (this.photoFile()) {
      // Descarta a escolha; a foto gravada (se houver) volta a valer.
      this.photoFile.set(null);
      return;
    }
    if (this.existingPhoto()) this.photoMarkedForRemoval.set(true);
  }

  protected hasPhotoWork(): boolean {
    return (
      this.canManagePhoto &&
      (this.photoFile() !== null ||
        (this.photoMarkedForRemoval() && this.existingPhoto() !== null))
    );
  }

  /**
   * Envio/troca/remoção da foto. TROCA = envia a NOVA primeiro e só depois,
   * com o envio confirmado, apaga a antiga pelo id: se o envio falhar, a foto
   * antiga continua lá. O servidor aceita um segundo PHOTO por esse instante e
   * a lista mostra o mais recente. Apagar a antiga é limpeza SILENCIOSA (tenta
   * de novo e, se não der, deixa: nunca vira erro para quem já tem a foto
   * nova). O estado local avança a cada passo, então o retry refaz SÓ o que
   * faltou. O arquivo novo já foi validado (formato e tamanho) ao ser escolhido.
   */
  private photoOps(vehicleId: string): Observable<unknown> {
    const existing = this.existingPhoto();
    const file = this.photoFile();
    const extras = this.extraPhotoIds;
    const cleanup$ = (ids: string[]): Observable<unknown> =>
      from(ids).pipe(
        concatMap((id) =>
          defer(() => this.vehiclesService.deleteDocument(vehicleId, id)).pipe(
            retry(2),
            catchError(() => of(null)),
          ),
        ),
        toArray(),
        tap(() => (this.extraPhotoIds = [])),
      );

    if (!file) {
      // Remover (sem foto nova): o apagamento do atual é o próprio pedido do
      // usuário, então a falha dele é mostrada.
      if (!existing) return cleanup$(extras);
      return this.vehiclesService.deleteDocument(vehicleId, existing.id).pipe(
        tap(() => {
          this.existingPhoto.set(null);
          this.photoMarkedForRemoval.set(false);
        }),
        switchMap(() => cleanup$(extras)),
      );
    }

    const stale = [...(existing ? [existing.id] : []), ...extras];
    return this.vehiclesService.uploadDocument(vehicleId, 'PHOTO', file).pipe(
      tap((doc) => {
        this.existingPhoto.set({ id: doc.id, url: null });
        this.photoMarkedForRemoval.set(false);
        this.photoFile.set(null);
      }),
      switchMap(() => cleanup$(stale)),
    );
  }

  private photoStep(v: Vehicle): Observable<Vehicle> {
    if (!this.hasPhotoWork()) return of(v);
    return this.photoOps(v.id).pipe(
      map(() => {
        this.photoSaved = true;
        return v;
      }),
      catchError((err: HttpErrorResponse) => {
        this.handlePhotoError(err);
        return EMPTY;
      }),
    );
  }

  private handlePhotoError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const head = this.photoFile()
      ? 'O veículo foi salvo, mas a foto não foi enviada.'
      : 'O veículo foi salvo, mas a foto não foi removida.';
    this.photoFailure.set(`${head} ${this.apiErrors.messageFor(err, CHILD_RETRY_HINT)}`);
  }

  /** Reenvia SÓ a foto: não reenvia o formulário (o veículo já existe). */
  protected retryPhoto(): void {
    const id = this.editingId();
    if (!id || this.saving() || this.photoPreparing()) return;
    this.saving.set(true);
    this.photoFailure.set(null);
    // Relê os anexos: se o envio anterior chegou ao servidor e só a resposta se
    // perdeu, o PHOTO existe e reenviar sem apagá-lo seria recusado para sempre.
    this.vehiclesService
      .listDocuments(id)
      .pipe(
        tap((docs) => {
          const ids = (Array.isArray(docs) ? docs : [])
            .filter((d) => d.kind === 'PHOTO')
            .map((d) => d.id);
          const shown = this.existingPhoto()?.id;
          this.extraPhotoIds = ids.filter((id) => id !== shown);
        }),
        catchError(() => of(null)),
        switchMap(() => this.photoStep({ id } as Vehicle)),
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.notifications.success('Foto do veículo salva.');
          this.openVehicle(id);
        },
      });
  }

  /** Desiste da foto: o veículo já está salvo, segue para o detalhe. */
  protected continueWithoutPhoto(): void {
    const id = this.editingId();
    if (id) this.openVehicle(id);
  }

  /**
   * `?abrir=financiamento|seguro` vem das folhas "Adicionar …" de Financiamentos e Seguros: o
   * carro já foi escolhido lá, então o bloco chega aberto.
   * Chamado depois do GET do veículo, só quando ele não foi vendido.
   */
  private openBlockFromQuery(value: string | null): void {
    if (value === 'financiamento') this.showFinancing.set(true);
    if (value === 'seguro') this.showInsurance.set(true);
  }

  protected toggleFinancing(): void {
    if (this.sold()) return;
    this.showFinancing.update((v) => !v);
  }

  protected toggleInsurance(): void {
    if (this.sold()) return;
    this.showInsurance.update((v) => !v);
  }

  /**
   * Arquivo VÁLIDO escolhido no `PendingDocumentsBlock` (as regras de formato
   * e tamanho já passaram lá; a recusa chega por `onDocRejected`).
   *
   * UM arquivo por tipo (FIX-0232): já enviado tranca (o anexo pertence ao
   * veículo); pendente — inclusive um que FALHOU no envio — é SUBSTITUÍDO no
   * lugar, com o `status` de volta a `pending` para reentrar na fila.
   */
  protected onDocFilePicked(picked: { kind: string; file: File }): void {
    const kind = picked.kind as VehicleDocumentKind;
    const existing = this.pendingDocuments().find((d) => d.kind === kind);
    if (existing?.status === 'uploaded') {
      this.error.set(
        `${VEHICLE_DOCUMENT_KIND_META[kind]} já foi enviado. ` +
          'Remova ou substitua pelo detalhe do veículo.',
      );
      return;
    }
    if (existing) {
      this.pendingDocuments.update((list) =>
        list.map((d) =>
          d.id === existing.id ? { ...d, file: picked.file, status: 'pending' as const } : d,
        ),
      );
      return;
    }
    this.pendingDocuments.update((list) => [
      ...list,
      { id: this.nextPendingDocumentId++, kind, file: picked.file, status: 'pending' },
    ]);
  }

  /** Recusa das regras compartilhadas (formato/tamanho): banner do form. */
  protected onDocRejected(message: string): void {
    this.error.set(message);
  }

  protected removePendingDocument(id: number | string): void {
    if (this.saving()) return;
    // `uploaded` já está no servidor — remover daqui não o removeria de lá
    // (o bloco nem oferece o botão, esta guarda é a segunda metade da regra).
    this.pendingDocuments.update((list) =>
      list.filter((d) => d.id !== id || d.status === 'uploaded'),
    );
  }

  protected submit(): void {
    if (this.saving() || this.photoPreparing()) return;
    // Guarda no COMPONENTE, não só no `disabled` do botão: o backend recusa com
    // 409, e chegar lá para descobrir isso é a viagem que o FIX-0250 evita.
    if (this.sold()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.bannerSource = this.form;
      this.error.set('Verifique os campos destacados e tente novamente.');
      this.revealAndFocusFirstInvalid(this.form);
      return;
    }
    // Vale tanto na criação quanto na edição: se o usuário abriu o bloco, ele é validado.
    if (this.willSubmitFinancing() && this.financingForm.invalid) {
      this.financingForm.markAllAsTouched();
      this.bannerSource = this.financingForm;
      this.error.set('Verifique os campos do financiamento.');
      this.revealAndFocusFirstInvalid(this.financingForm);
      return;
    }
    if (this.willSubmitInsurance() && this.insuranceForm.invalid) {
      this.insuranceForm.markAllAsTouched();
      this.bannerSource = this.insuranceForm;
      this.error.set('Verifique os campos do seguro.');
      this.revealAndFocusFirstInvalid(this.insuranceForm);
      return;
    }

    // Fila pendente de um envio que falhou: o grupo já foi consumido, não revalida.
    if (this.ipvaSeriesRequired() && this.ipvaSeries.invalid) {
      this.ipvaSeries.markAllAsTouched();
      this.bannerSource = this.ipvaSeries;
      this.error.set('Verifique os campos do IPVA.');
      this.revealAndFocusFirstInvalid(this.ipvaSeries);
      return;
    }

    this.bannerSource = null;
    this.photoFailure.set(null);
    this.photoSaved = false;
    this.saving.set(true);
    this.error.set(null);
    clearServerErrors(this.form);
    clearServerErrors(this.financingForm);
    clearServerErrors(this.insuranceForm);

    const raw = this.form.getRawValue();
    // No commonPayload de propósito: o PUT é full-replace, então a edição
    // precisa reenviar o valor carregado — fora dele, salvar uma edição
    // apagaria em silêncio um valor já gravado.
    const purchasePriceCents = ptBrMoneyCents(raw.purchasePrice);
    const commonPayload = {
      plate: raw.plate.trim().toUpperCase(),
      type: raw.type,
      brand: raw.brand.trim(),
      model: raw.model.trim(),
      yearManufacture: Number(raw.yearManufacture),
      yearModel: Number(raw.yearModel),
      hodometer: intOf(raw.hodometer) ?? 0,
      licensingExpiration: raw.licensingExpiration || null,
      color: raw.color?.trim() || null,
      purchaseDate: raw.purchaseDate || null,
      purchasePrice: purchasePriceCents,
      ipvaAmount: this.legacyIpva.amount,
      ipvaDueDate: this.legacyIpva.dueDate,
      ipvaStatus: this.legacyIpva.status,
      fuel: (raw.fuel || null) as VehicleFuel | null,
    };

    if (this.isEdit()) {
      // Chassi/RENAVAM só vão no PUT quando mudaram nesta edição (ausente = manter):
      // o valor novo, ou `""` quando o usuário apagou um valor gravado.
      const chassis = raw.chassis?.trim() ?? '';
      const renavam = raw.renavam?.trim() ?? '';
      const payload: UpdateVehicleRequest = {
        ...commonPayload,
        ...(chassis !== this.storedChassis ? { chassis } : {}),
        ...(renavam !== this.storedRenavam ? { renavam } : {}),
        ...this.detranUpdateFields(raw.plateUf, raw.documentOwnerIsCompany, raw.ownerDocument),
      };
      const vehicleId = this.editingId()!; // isEdit() === true garante o id.
      this.saveChildren(this.vehiclesService.update(vehicleId, payload));
    } else {
      const createPayload: CreateVehicleRequest = {
        ...commonPayload,
        chassis: raw.chassis?.trim() || null,
        renavam: raw.renavam?.trim() || null,
        ...this.detranCreateFields(raw.plateUf, raw.documentOwnerIsCompany, raw.ownerDocument),
      };
      this.saveChildren(
        // O gate de ativação para de interceptar assim que o POST passa.
        this.vehiclesService.create(createPayload).pipe(
          tap(() => {
            this.activation.markHasVehicles();
            this.createdHere = true;
          }),
        ),
      );
    }
  }

  /** Cadastro: UF vazia e documento vazio ficam de fora (o carro salva com o chip). */
  private detranCreateFields(
    plateUf: string,
    ownerIsCompany: boolean,
    ownerDocument: string,
  ): Pick<CreateVehicleRequest, 'plateUf' | 'documentOwnerIsCompany' | 'ownerDocument'> {
    const document = normalizeDocument(ownerDocument);
    return {
      ...(plateUf ? { plateUf } : {}),
      documentOwnerIsCompany: ownerIsCompany,
      ...(!ownerIsCompany && document ? { ownerDocument: document } : {}),
    };
  }

  /**
   * Edição, na convenção de chassi/RENAVAM: só vai o que mudou. A UF apagada vai como
   * `""` (limpa); o documento só vai quando a pessoa DIGITOU um novo — o mascarado da
   * leitura nunca volta, e o campo vazio mantém o gravado.
   */
  private detranUpdateFields(
    plateUf: string,
    ownerIsCompany: boolean,
    ownerDocument: string,
  ): Pick<UpdateVehicleRequest, 'plateUf' | 'documentOwnerIsCompany' | 'ownerDocument'> {
    const document = normalizeDocument(ownerDocument);
    return {
      ...(plateUf !== this.storedPlateUf ? { plateUf } : {}),
      ...(ownerIsCompany !== this.storedOwnerIsCompany
        ? { documentOwnerIsCompany: ownerIsCompany }
        : {}),
      ...(!ownerIsCompany && document ? { ownerDocument: document } : {}),
    };
  }

  /**
   * 1º carro (`?ativacao=1`): campo que trava o salvar nunca fica escondido em "Mais detalhes
   * depois". Se o controle inválido não está na tela (nada recebeu o foco) e o cartão está
   * fechado, o cartão abre e o foco vai ao campo. Erro só do GRUPO (ex.: faixa de anos) não
   * abre nada: ele aparece sob os anos, que estão sempre à vista.
   */
  private revealAndFocusFirstInvalid(group: FormGroup): void {
    if (this.focusFirstInvalid() || !this.compact()) return;
    if (!Object.values(group.controls).some((control) => control.invalid)) return;
    this.moreDetails.set(true);
    afterNextRender(() => this.focusFirstInvalid(), { injector: this.injector });
  }

  /**
   * Move o foco para o primeiro controle inválido em ordem de documento.
   * Controles ligados por `formControlName` carregam a classe `ng-invalid` no
   * próprio elemento (ou no host `app-primary-input`); placa/chassi/RENAVAM são
   * ligados manualmente (`[value]`/`(input)`) e são resolvidos pelo id + estado
   * do control.
   */
  private focusFirstInvalid(): boolean {
    const manualControls: ReadonlyArray<[string, AbstractControl]> = [
      ['veiculo-plate', this.form.controls.plate],
      ['veiculo-chassis', this.form.controls.chassis],
      ['veiculo-renavam', this.form.controls.renavam],
      // Modo FIPE (FEAT-0084): os selects não têm formControlName (logo, nem
      // ng-invalid) — espelham brand/model pelo id, senão submeter vazio no
      // caminho PADRÃO de criação focaria o campo errado.
      ['veiculo-fipe-brand', this.form.controls.brand],
      ['veiculo-fipe-model', this.form.controls.model],
    ];
    const fields = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>('input, select, textarea'),
    );
    const target = fields.find((el) => {
      if (el.classList.contains('ng-invalid')) return true;
      if (el.closest('app-primary-input')?.classList.contains('ng-invalid')) return true;
      const manual = manualControls.find(([id]) => id === el.id);
      return manual !== undefined && manual[1].invalid;
    });
    target?.focus();
    return target !== undefined;
  }

  /**
   * Encadeia os blocos opcionais (financiamento e seguro) depois do save do
   * veículo. Cada filho trata o próprio erro inline e completa com `EMPTY`, de
   * modo que uma falha do filho NÃO navega nem dispara o handler do veículo —
   * o PUT/POST do veículo já pode ter passado e o usuário precisa saber disso.
   *
   * `editingId` é promovido assim que o veículo é salvo: na CRIAÇÃO, se um bloco
   * filho falhar o form continua montado, e sem isso o próximo submit dispararia
   * outro POST /vehicles, cadastrando o veículo DUPLICADO. Com o id setado o
   * reenvio vira PUT do mesmo veículo + retry só do filho que falhou.
   */
  /**
   * "Pular por enquanto" do 1º carro: registra o pulo (senão o gate devolve para cá) e vai ao
   * dashboard. No 1º carro ele ocupa o lugar do "Cancelar", que levava a `/veiculos` e o gate
   * devolvia ao formulário (o laço do atrito 7).
   */
  protected skipActivation(): void {
    this.activation.skip();
    this.router.navigate(['/dashboard']);
  }

  private saveChildren(save$: Observable<Vehicle>): void {
    save$
      .pipe(
        tap((v) => {
          this.editingId.set(v.id);
          // O que o servidor acabou de gravar vira a base: um retry (filho que falhou)
          // não reenvia chassi/RENAVAM que não mudaram desde então.
          this.storedChassis = v.chassis ?? '';
          this.storedRenavam = v.renavam ?? '';
          this.rememberDetranFields(v);
          // Já gravado: um retry não reenvia o mesmo documento.
          this.form.controls.ownerDocument.setValue('', { emitEvent: false });
        }),
        switchMap((v) => this.financingStep(v)),
        switchMap((v) => this.insuranceStep(v)),
        switchMap((v) => this.ipvaStep(v)),
        switchMap((v) => this.documentsStep(v)),
        switchMap((v) => this.photoStep(v)),
      )
      .subscribe({
        next: (v) => {
          this.saving.set(false);
          if (this.willSubmitFinancing()) {
            this.notifications.success('Financiamento adicionado ao veículo.');
          }
          if (this.willSubmitInsurance()) {
            this.notifications.success('Seguro adicionado ao veículo.');
          }
          // `willSubmitDocuments()` não serve aqui: chegando neste ponto todos
          // os arquivos já estão `uploaded` e ela responde false.
          const sent = this.pendingDocuments().length;
          if (this.documentsEnabled() && sent > 0) {
            this.notifications.success(
              sent === 1 ? 'Documento anexado ao veículo.' : `${sent} documentos anexados ao veículo.`,
            );
          }
          if (this.photoSaved) {
            this.notifications.success('Foto do veículo salva.');
          }
          // Cadastro (inclusive o retry depois de um filho que falhou): o detalhe abre com o
          // cartão "Próximo passo", que só aparece enquanto o caminho de 4 passos não terminou.
          if (this.createdHere) {
            this.router.navigate(['/veiculos', v.id], { state: onboardingNextState() });
          } else {
            this.openVehicle(v.id);
          }
        },
        error: (err: HttpErrorResponse) => this.handleError(err),
      });
  }

  private financingStep(v: Vehicle): Observable<Vehicle> {
    if (!this.willSubmitFinancing()) return of(v);
    return this.vehiclesService.createFinancing(v.id, this.buildFinancingPayload()).pipe(
      map(() => v),
      catchError((err: HttpErrorResponse) => {
        this.handleFinancingError(err);
        return EMPTY;
      }),
    );
  }

  /**
   * Série de IPVA depois do veículo salvo (precisa do id). Na 1ª passada o grupo vira a fila; cada
   * parcela confirmada sai dela, então o retry — o form continua montado, em modo edição — só
   * reenvia o que faltou. Sequencial e parando na primeira falha.
   */
  private ipvaStep(v: Vehicle): Observable<Vehicle> {
    if (this.ipvaQueue().length === 0 && this.showIpva()) {
      this.ipvaQueue.set(ipvaSeriesFromGroup(this.ipvaSeries) ?? []);
    }
    const pending = [...this.ipvaQueue()];
    if (pending.length === 0) return of(v);
    return from(pending).pipe(
      concatMap((draft) =>
        this.ipvaService.add(v.id, ipvaYearOf(draft.dueDate), {
          dueDate: draft.dueDate,
          amountCents: draft.amountCents,
        }).pipe(
          tap(() => {
            this.ipvaQueue.update((queue) => queue.filter((d) => d !== draft));
          }),
        ),
      ),
      toArray(),
      tap(() => {
        // Série inteira gravada: fecha o bloco e atualiza o resumo (o form segue em edição em retry).
        this.showIpva.set(false);
        this.ipvaSeries.reset({ amount: '', installments: '1', start: '', dueDay: '' });
      }),
      map(() => v),
      catchError((err: HttpErrorResponse) => {
        this.handleIpvaError(err);
        return EMPTY;
      }),
    );
  }

  private handleIpvaError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const { formMessage, applied } = this.apiErrors.handleForm(
      err,
      this.ipvaSeries,
      CHILD_RETRY_HINT,
    );
    this.error.set(this.childErrorMessage('IPVA', formMessage, applied.length > 0));
  }

  private insuranceStep(v: Vehicle): Observable<Vehicle> {
    if (!this.willSubmitInsurance()) return of(v);
    return this.insurancesService.create(v.id, this.buildInsurancePayload()).pipe(
      map(() => v),
      catchError((err: HttpErrorResponse) => {
        this.handleInsuranceError(err);
        return EMPTY;
      }),
    );
  }

  /**
   * TERCEIRO elo do `saveChildren`, depois de financiamento e seguro. O
   * endpoint aceita UM arquivo por chamada, e o envio é SEQUENCIAL de
   * propósito: N multiparts em paralelo num celular em 4G disputam a mesma
   * banda e tendem a falhar todos juntos.
   *
   * Diferente dos outros filhos, uma falha NÃO aborta o elo: os arquivos
   * restantes ainda são tentados e cada um marca o próprio `status`. Só no
   * fim a falha vira banner + `EMPTY` (sem navegação, form montado). O retry
   * então envia SÓ o que não está `uploaded` — ver `PendingVehicleDocument`.
   */
  private documentsStep(v: Vehicle): Observable<Vehicle> {
    if (!this.willSubmitDocuments()) return of(v);
    const toSend = this.pendingDocuments().filter((d) => d.status !== 'uploaded');
    let firstError: HttpErrorResponse | null = null;
    let failed = 0;
    return from(toSend).pipe(
      concatMap((doc) =>
        this.vehiclesService.uploadDocument(v.id, doc.kind, doc.file).pipe(
          tap(() => this.markPendingDocument(doc.id, 'uploaded')),
          catchError((err: HttpErrorResponse) => {
            this.markPendingDocument(doc.id, 'error');
            firstError ??= err;
            failed += 1;
            return of(null);
          }),
        ),
      ),
      toArray(),
      switchMap(() => {
        if (firstError !== null) {
          this.handleDocumentsError(firstError, failed);
          return EMPTY;
        }
        return of(v);
      }),
    );
  }

  private markPendingDocument(id: number, status: PendingVehicleDocument['status']): void {
    this.pendingDocuments.update((list) =>
      list.map((d) => (d.id === id ? { ...d, status } : d)),
    );
  }

  /**
   * O bloco de financiamento só é enviado quando o usuário o abriu E o veículo
   * ainda não tem um financiamento ativo (na criação `canAddFinancing()` é sempre true).
   */
  protected willSubmitFinancing(): boolean {
    return this.showFinancing() && this.canAddFinancing();
  }

  /** O bloco de seguro só é enviado quando o usuário o abriu. */
  protected willSubmitInsurance(): boolean {
    return this.showInsurance();
  }

  /** Só há elo de documentos quando o bloco existe (cadastro) e resta arquivo não enviado. */
  protected willSubmitDocuments(): boolean {
    return this.documentsEnabled() && this.pendingDocuments().some((d) => d.status !== 'uploaded');
  }

  private buildInsurancePayload(): CreateInsuranceRequest {
    const raw = this.insuranceForm.getRawValue();
    return {
      insurer: raw.insurer.trim(),
      policyNumber: raw.policyNumber.trim(),
      coverageType: raw.coverageType as InsuranceCoverage,
      premiumAmount: ptBrMoneyCents(raw.premiumAmount) ?? 0,
      deductibleAmount: raw.deductibleAmount != null ? toCents(Number(raw.deductibleAmount)) : null,
      startDate: raw.startDate,
      endDate: raw.endDate,
      // `''` (opção "Não informada") vira null — o enum do backend não aceita
      // string vazia, e texto livre passou a responder 400.
      paymentMethod: raw.paymentMethod || null,
      notes: raw.notes?.trim() || null,
    };
  }

  private buildFinancingPayload(): CreateFinancingRequest {
    const fRaw = this.financingForm.getRawValue();
    return {
      contractDate: fRaw.contractDate,
      purchasePrice: ptBrMoneyCents(fRaw.purchasePrice) ?? 0,
      downPayment: ptBrMoneyCents(fRaw.downPayment),
      installments: fRaw.installments ? Number(fRaw.installments) : null,
      installmentAmount: ptBrMoneyCents(fRaw.installmentAmount),
      totalFinanced: null,
    };
  }

  /**
   * Backend `fieldErrors` land on the matching controls (inline, under the field);
   * only what is left over goes to the form banner. Never a toast — the interceptor
   * skips 4xx and `ApiErrorService.handleForm` claims the error so the safety net
   * stays quiet.
   */
  private handleError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const { formMessage } = this.apiErrors.handleForm(
      err,
      this.form,
      'Não foi possível salvar o veículo.',
    );
    this.error.set(formMessage);
  }

  /**
   * Falha do POST do financiamento. `fieldErrors` de `contractDate` /
   * `purchasePrice` / … caem inline no `financingForm`; o que sobrar (ex.: 409
   * "já existe financiamento ativo") entra no banner.
   */
  private handleFinancingError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const { formMessage, applied } = this.apiErrors.handleForm(
      err,
      this.financingForm,
      CHILD_RETRY_HINT,
    );
    this.error.set(this.childErrorMessage('financiamento', formMessage, applied.length > 0));
  }

  /**
   * Falha do POST do seguro. `fieldErrors` caem inline no `insuranceForm`; o que
   * sobrar (ex.: 409 "veículo já possui apólice ativa") vai para o banner —
   * nunca para um toast.
   */
  private handleInsuranceError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const { formMessage, applied } = this.apiErrors.handleForm(
      err,
      this.insuranceForm,
      CHILD_RETRY_HINT,
    );
    this.error.set(this.childErrorMessage('seguro', formMessage, applied.length > 0));
  }

  /**
   * Falha de upload no elo de documentos. Não há form reativo por trás dos
   * arquivos, então nada é inline de campo: tudo vira banner, sempre com o
   * prefixo "o veículo foi salvo" (mesma razão de `childErrorMessage`).
   * `messageFor` já faz o `claim` — o safety net do interceptor fica quieto.
   */
  private handleDocumentsError(err: HttpErrorResponse, failedCount: number): void {
    this.saving.set(false);
    const head =
      failedCount === 1
        ? 'O veículo foi salvo, mas 1 documento não foi enviado.'
        : `O veículo foi salvo, mas ${failedCount} documentos não foram enviados.`;
    const detail = this.apiErrors.messageFor(err, CHILD_RETRY_HINT);
    this.error.set(`${head} ${detail} Salvar de novo reenvia apenas o que faltou.`);
  }

  /**
   * Mensagem de falha de um bloco filho. O prefixo é obrigatório: quando o
   * filho falha o veículo JÁ foi salvo (POST/PUT 2xx), e omitir isso é o que
   * levava o usuário a reenviar o formulário achando que nada tinha gravado.
   * O detalhe do servidor é preservado ao final para não perder o motivo real.
   */
  private childErrorMessage(
    kind: 'financiamento' | 'seguro' | 'IPVA',
    formMessage: string | null,
    hasFieldErrors: boolean,
  ): string {
    const head =
      kind === 'IPVA'
        ? 'O veículo foi salvo, mas as parcelas do IPVA não foram todas gravadas.'
        : `O veículo foi salvo, mas o ${kind} não foi adicionado.`;
    if (formMessage) return `${head} ${formMessage}`;
    if (hasFieldErrors) return `${head} Verifique os campos destacados e tente novamente.`;
    return `${head} ${CHILD_RETRY_HINT}`;
  }

  /** "Preencher agora" do cartão "Mais detalhes depois": abre o resto e leva o foco à Cor. */
  protected showMoreDetails(): void {
    this.moreDetails.set(true);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('#veiculo-color')?.focus(),
      { injector: this.injector },
    );
  }

  protected cancel(): void {
    if (this.isEdit()) {
      this.router.navigate(['/veiculos', this.editingId()]);
    } else {
      this.router.navigate(['/veiculos']);
    }
  }

  /**
   * Máscara de milhar DURANTE a digitação (FIX-0261), no mesmo padrão do
   * diálogo de venda: o helper reescreve o campo já agrupado ("45000" →
   * "45.000"), devolve o caret e grava o texto no controle. O submit continua
   * convertendo com a gramática pt-BR (`ptBrMoneyCents`), então os CENTAVOS
   * enviados à API são os mesmos de antes.
   */
  protected onMoneyInput(event: Event): void {
    applyPtBrMoneyMaskToControl(event, this.form.controls.purchasePrice);
  }

  protected fieldInvalid(path: string[]): boolean {
    let ctrl: AbstractControl | null = this.form;
    for (const seg of path) ctrl = ctrl?.get(seg) ?? null;
    return !!ctrl && ctrl.invalid && ctrl.touched;
  }

  protected financingFieldInvalid(name: string): boolean {
    const ctrl = this.financingForm.get(name);
    return !!ctrl && ctrl.invalid && ctrl.touched;
  }

  protected formatCurrency(cents: number | null | undefined): string {
    if (cents == null) return '—';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
      cents / 100,
    );
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('pt-BR');
  }

  /**
   * `Validators.pattern` que não cobra o valor gravado no servidor: só o que o usuário digitou
   * nesta tela precisa estar no formato (vazio sempre passa, como no `pattern`).
   */
  private unlessStored(stored: () => string, pattern: RegExp): ValidatorFn {
    const check = Validators.pattern(pattern);
    return (control) => {
      const value = (control.value as string | null)?.trim() ?? '';
      return value !== '' && value === stored() ? null : check(control);
    };
  }

  /** Mensagem na linha dos anos (obrigatórios): vazio pede o ano; fora de 1900–2100, a faixa. */
  protected yearError(name: 'yearManufacture' | 'yearModel'): string | null {
    if (!this.fieldInvalid([name])) return null;
    if (this.form.controls[name].hasError('required')) {
      return name === 'yearManufacture' ? 'Informe o ano de fabricação.' : 'Informe o ano do modelo.';
    }
    return 'Informe um ano entre 1900 e 2100.';
  }

  protected hasYearRangeError(): boolean {
    return (
      this.form.hasError('yearModelRange') &&
      (this.form.controls.yearModel.touched || this.form.controls.yearManufacture.touched)
    );
  }
}

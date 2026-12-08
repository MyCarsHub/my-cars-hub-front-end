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
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormBuilder,
  ValidatorFn,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  EMPTY,
  Observable,
  catchError,
  concatMap,
  from,
  map,
  merge,
  of,
  switchMap,
  take,
  tap,
  toArray,
} from 'rxjs';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { PrimaryInput } from '../../components/primary-input/primary-input';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { InviteShare } from '../../components/invite-share/invite-share';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { ApiErrorService } from '../../services/api-error.service';
import { clearServerErrors } from '../../services/api-error';
import { NotificationService } from '../../services/notification.service';
import { DriverService } from '../../services/driver.service';
import { InvitesService } from '../../services/invites.service';
import { SessionService } from '../../services/session.service';
import {
  DRIVER_INVITE_FROM_MEMBERS_HINT,
  driverInviteOutcome,
} from '../../services/driver-invite-outcome';
import { CepService } from '../../services/cep.service';
import {
  CreateDriverRequest,
  DRIVER_DOCUMENT_KIND_META,
  DriverDocumentKind,
  DriverInviteSummary,
  DriverResponse,
  DriverStatus,
  LicenseCategory,
  MARITAL_STATUS_OPTIONS,
  CONTACT_RELATIONSHIP_OPTIONS,
  ContactRelationship,
  MAX_NATIONALITY_LENGTH,
  MAX_THIRD_PARTY_CONTACTS,
  MaritalStatus,
  ThirdPartyContact,
  UpdateDriverRequest,
} from '../../types/driver.types';
import { DRIVER_STATUS_META } from '../../utils/status-maps';
import { BR_UFS } from '../../utils/br-ufs';
import { isValidCpf } from '../../utils/validators/cpf.validator';
import { isValidCnpj } from '../../utils/validators/cnpj.validator';
import { formatDocumentSize } from '../../components/documents/document-file-rules';
import {
  PendingDocumentsBlock,
  PendingSlotView,
} from '../../components/documents/pending-documents-block';
import { StepProgress } from '../../components/core/step-progress/step-progress';
import { createProgress, progressDone } from '../../components/core/step-progress/progress';
import { onboardingNextState } from '../../components/onboarding-path/onboarding-path';
import { RETURN_PARAM, safeReturnUrl } from '../rentals/rental-readiness';
import { OPEN_BLOCK_PARAM } from '../../types/fleet-finance.types';
import { todayInBusinessTz } from '../../utils/business-clock';

/** `?abrir=` of the rental's "Completar": the block the form opens on (trava no aluguel, 08/12). */
type DriverOpenBlock = 'cnh' | 'endereco';

/** Blocks that are optional at registration but must be empty or complete (see `requiredUnlessOptional`). */
const ADDRESS_KEYS = ['cep', 'street', 'district', 'city', 'uf'] as const;
const LICENSE_KEYS = ['licenseNumber', 'licenseCategory', 'licenseExpiry'] as const;
/** Every address field, the optional ones included: what "the user changed the address" compares. */
const ADDRESS_ALL_KEYS = ['cep', 'street', 'number', 'complement', 'district', 'city', 'uf'] as const;

/**
 * A block is "started" once any of its fields has a non-blank value. Single source for both the
 * validator (`requiredUnlessOptional`) and the required marks (`addressRequired` /
 * `licenseRequired`), so what the screen marks and what the form demands cannot drift apart.
 */
function blockStarted(parent: AbstractControl | null, keys: readonly string[]): boolean {
  if (!parent) return false;
  return keys.some((key) => String(parent.get(key)?.value ?? '').trim() !== '');
}

/**
 * Barra de etapas do cadastro: só os cards com campo obrigatório no cadastro, na ordem da tela
 * (Identidade, Contato, Status). CNH, Endereço, contatos de terceiros e anexos são opcionais no
 * cadastro e ficam de fora. O Status já abre preenchido: só conta quando os de cima estão prontos,
 * para a barra abrir em 0% (mesma regra dos cards opcionais do Novo aluguel).
 */
const PROGRESS_PREFILLED: ReadonlySet<number> = new Set([2]);

const CATEGORIES: LicenseCategory[] = ['A', 'B', 'C', 'D', 'E', 'AB', 'AC', 'AD', 'AE'];
const STATUSES: Array<{ value: DriverStatus; label: string }> = (
  ['AVAILABLE', 'WORKING', 'SUSPENDED'] as DriverStatus[]
).map((v) => ({ value: v, label: DRIVER_STATUS_META[v].label }));
const UFS = BR_UFS;

/**
 * Complemento do banner quando o envio de um anexo falha sem mensagem do
 * servidor. Fica no fim da frase — o prefixo ("O motorista foi salvo, mas …")
 * é montado em `handleDocumentsError`. Mesmo contrato do `vehicle-form`.
 */
const CHILD_RETRY_HINT = 'Tente novamente em instantes.';

/**
 * Slots oferecidos no CADASTRO, na ordem em que aparecem (fixa, como no card
 * de documentos do detalhe). `APP_RIDE_RECEIPT` fica DE FORA de propósito: o
 * portão desse slot é `DriverResponse.isAppDriver`, e no cadastro o motorista
 * ainda não existe — sem resposta não há flag, e o portão falha FECHADO
 * (mesma regra do card). O extrato entra depois, pela tela de detalhe.
 */
const CADASTRO_SLOT_DEFS: ReadonlyArray<{ kind: DriverDocumentKind; hint: string }> = [
  { kind: 'CNH', hint: 'Frente e verso.' },
  { kind: 'ADDRESS_PROOF', hint: 'Conta de luz, água ou internet dos últimos meses.' },
  { kind: 'INCOME_PROOF', hint: 'Holerite, extrato bancário ou declaração.' },
  { kind: 'OTHER', hint: 'Qualquer outro arquivo do motorista.' },
];

/**
 * Arquivo escolhido no cadastro, ainda não (ou já) enviado. `sent` é a memória
 * do retry: depois de uma falha parcial, o reenvio sobe SÓ o que tem
 * `sent: false` — reenviar o que já subiu duplicaria o anexo no motorista.
 */
interface PendingDriverFile {
  id: number;
  kind: DriverDocumentKind;
  file: File;
  sent: boolean;
}

/**
 * Os `validators` não cobram o valor gravado no servidor: só o que o usuário mudou nesta tela.
 * Sem valor gravado (contato novo), valem sempre.
 */
function unlessStored(stored: string | null | undefined, validators: ValidatorFn[]): ValidatorFn {
  const check = Validators.compose(validators) ?? (() => null);
  return (control) =>
    stored !== null && stored !== undefined && control.value === stored ? null : check(control);
}

/** Bloco repetível de contato de terceiro (FEAT-0067) — máx. 3, ver types. */
type ThirdPartyContactGroup = FormGroup<{
  fullName: FormControl<string>;
  phone: FormControl<string>;
  relationship: FormControl<ContactRelationship | ''>;
}>;

@Component({
  selector: 'app-driver-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    DefaultPageLayout,
    PageCard,
    PrimaryInput,
    AlertBanner,
    FormField,
    FieldControl,
    InviteShare,
    PendingDocumentsBlock,
    StepProgress,
  ],
  templateUrl: './driver-form.html',
  styleUrl: '../../components/core/create-card/create-card.css',
})
export class DriverForm implements OnInit {
  private readonly driverService = inject(DriverService);
  private readonly cepService = inject(CepService);
  private readonly invites = inject(InvitesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly session = inject(SessionService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly categories = CATEGORIES;
  protected readonly statuses = STATUSES;
  protected readonly ufs = UFS;
  protected readonly maritalStatuses = MARITAL_STATUS_OPTIONS;
  protected readonly relationships = CONTACT_RELATIONSHIP_OPTIONS;

  protected readonly editingId = signal<string | null>(null);
  protected readonly isEdit = computed(() => this.editingId() !== null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly cepLoading = signal(false);

  /**
   * O bloco de anexos existe só no fluxo de CADASTRO, mas a decisão vem da
   * ROTA, não de `isEdit()`: quando um anexo falha, `editingId` é promovido e
   * `isEdit()` vira `true` com o form ainda montado — se o bloco dependesse
   * dele, sumiria exatamente na hora do retry, levando junto os arquivos que
   * faltam subir.
   */
  protected readonly canAttachDocuments = this.route.snapshot.paramMap.get('id') === null;

  /**
   * Registering (route has no id). "Cadastrar motorista" registers the driver AND sends the
   * invite, so only name, CPF and a contact (e-mail required) are mandatory: RG, address and CNH
   * are optional here and the driver completes them at the first access. Editing too, since the
   * rental-readiness rule (08/12): RG, address and CNH optional, each block empty or complete,
   * and only creating a rental is blocked when one is missing.
   */
  protected readonly creating = this.canAttachDocuments;

  /** Result panel after a saved driver whose invite was refused (stays on screen: it has an action). */
  protected readonly inviteResult = signal<{
    driverId: string;
    message: string;
    inviteId: string | null;
  } | null>(null);
  /**
   * The registration that sent its invite AND returned the accept link: the screen stays on
   * the share panel until "Concluir", so the link can be copied or sent before leaving.
   * Component state only — dropped by `finishSent()` and gone with the component; never
   * stored, never logged.
   */
  protected readonly sentInvite = signal<{
    driverId: string;
    email: string;
    detail: string;
    link: string;
    companyName: string | null;
  } | null>(null);
  protected readonly resending = signal(false);
  protected readonly resendError = signal<string | null>(null);
  protected readonly membersHint = DRIVER_INVITE_FROM_MEMBERS_HINT;
  private savedInvite: DriverInviteSummary | undefined;

  /** Arquivos escolhidos no cadastro, enviados como elo filho do submit. */
  protected readonly pendingFiles = signal<PendingDriverFile[]>([]);
  private nextPendingFileId = 1;

  /**
   * Um slot por tipo oferecido no cadastro, na visão que o
   * `PendingDocumentsBlock` compartilhado renderiza (FIX-0231). O FORM segue
   * dono do estado: UM arquivo por tipo (a CNH é um arquivo só, frente e
   * verso juntos), escolher de novo SUBSTITUI o pendente, e o que já subiu
   * (`sent`) tranca o slot — o arquivo pertence ao motorista e sai só pelo
   * card do detalhe.
   */
  protected readonly documentSlots = computed<PendingSlotView[]>(() =>
    CADASTRO_SLOT_DEFS.map((def) => {
      const files = this.pendingFiles().filter((f) => f.kind === def.kind);
      return {
        kind: def.kind,
        hint: def.hint,
        label: DRIVER_DOCUMENT_KIND_META[def.kind],
        files: files.map((f) => ({
          id: f.id,
          name: f.file.name,
          sizeText: formatDocumentSize(f.file.size),
          sent: f.sent,
        })),
        sent: files.some((f) => f.sent),
      };
    }),
  );

  /** Copy overrides per validator key for the `app-form-field` message resolver. */
  protected readonly nameMessages: Readonly<Record<string, string>> = {
    required: 'Informe o nome do motorista.',
  };
  protected readonly rgMessages: Readonly<Record<string, string>> = {
    required: 'Informe o RG.',
  };
  protected readonly nationalityMessages: Readonly<Record<string, string>> = {
    maxlength: 'A nacionalidade deve ter no máximo 60 caracteres.',
  };
  protected readonly emailMessages: Readonly<Record<string, string>> = {
    required: 'Informe um e-mail válido.',
    email: 'Informe um e-mail válido.',
  };
  protected readonly phoneMessages: Readonly<Record<string, string>> = {
    required: 'Informe um telefone válido (10 ou 11 dígitos).',
    pattern: 'Informe um telefone válido (10 ou 11 dígitos).',
  };
  protected readonly cepMessages: Readonly<Record<string, string>> = {
    required: 'CEP inválido (00000-000).',
    pattern: 'CEP inválido (00000-000).',
  };
  protected readonly streetMessages: Readonly<Record<string, string>> = {
    required: 'Informe a rua.',
  };
  protected readonly districtMessages: Readonly<Record<string, string>> = {
    required: 'Informe o bairro.',
  };
  protected readonly cityMessages: Readonly<Record<string, string>> = {
    required: 'Informe a cidade.',
  };
  protected readonly ufMessages: Readonly<Record<string, string>> = {
    required: 'Selecione a UF.',
    pattern: 'Selecione a UF.',
  };
  protected readonly licenseNumberMessages: Readonly<Record<string, string>> = {
    required: 'Informe o número da CNH.',
    pattern: 'A CNH deve ter 11 caracteres.',
  };
  protected readonly licenseCategoryMessages: Readonly<Record<string, string>> = {
    required: 'Selecione a categoria.',
  };
  protected readonly licenseExpiryMessages: Readonly<Record<string, string>> = {
    required: 'Informe a data de vencimento.',
  };
  protected readonly documentMessages: Readonly<Record<string, string>> = {
    required: 'CPF: 11 dígitos. CNPJ: 14 dígitos.',
    pattern: 'CPF: 11 dígitos. CNPJ: 14 dígitos.',
    cpfInvalid: 'CPF inválido.',
  };
  protected readonly contactNameMessages: Readonly<Record<string, string>> = {
    required: 'Informe o nome completo do contato.',
  };
  protected readonly relationshipMessages: Readonly<Record<string, string>> = {
    required: 'Informe o grau de parentesco.',
  };

  // Máscaras visuais — o form control guarda só dígitos (telefone) / alfanumérico (CNH/doc).
  protected readonly phoneDisplay = signal('');
  protected readonly licenseDisplay = signal('');
  protected readonly documentDisplay = signal('');
  protected readonly rgDisplay = signal('');

  protected readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(180)]],
    // Optional when registering AND editing (trava no aluguel, review 08/12 M4).
    rg: ['', [Validators.maxLength(10)]],
    nationality: ['', [Validators.maxLength(MAX_NATIONALITY_LENGTH)]],
    maritalStatus: ['' as MaritalStatus | '', []],
    document: this.fb.nonNullable.group({
      type: ['CPF' as 'CPF' | 'CNPJ', [Validators.required]],
      value: ['', [
        Validators.required,
        Validators.pattern(/^[A-Z0-9]{11,14}$/),
        (ctrl: AbstractControl) => {
          const type = ctrl.parent?.get('type')?.value;
          if (type !== 'CPF' || !ctrl.value) return null;
          return isValidCpf(String(ctrl.value)) ? null : { cpfInvalid: true };
        },
      ]],
    }),
    contact: this.fb.nonNullable.group({
      email: ['', [Validators.required, Validators.email, Validators.maxLength(180)]],
      phone: ['', [Validators.required, Validators.pattern(/^\d{10,11}$/)]],
    }),
    address: this.fb.nonNullable.group({
      cep: ['', [this.requiredUnlessOptional(ADDRESS_KEYS), Validators.pattern(/^\d{5}-?\d{3}$/)]],
      street: ['', [this.requiredUnlessOptional(ADDRESS_KEYS), Validators.maxLength(180)]],
      number: [''],
      complement: [''],
      district: ['', [this.requiredUnlessOptional(ADDRESS_KEYS), Validators.maxLength(120)]],
      city: ['', [this.requiredUnlessOptional(ADDRESS_KEYS), Validators.maxLength(120)]],
      uf: ['', [this.requiredUnlessOptional(ADDRESS_KEYS), Validators.pattern(/^[A-Z]{2}$/)]],
    }),
    licenseNumber: ['', [this.requiredUnlessOptional(LICENSE_KEYS), Validators.pattern(/^[A-Z0-9]{11}$/)]],
    licenseCategory: ['' as LicenseCategory | '', [this.requiredUnlessOptional(LICENSE_KEYS)]],
    licenseExpiry: ['', [this.requiredUnlessOptional(LICENSE_KEYS)]],
    status: ['AVAILABLE' as DriverStatus, [Validators.required]],
    // FEAT-0067 — até 3 blocos {nome, telefone}. Dentro do form de propósito:
    // um contato meio-preenchido invalida o submit como qualquer outro campo.
    thirdPartyContacts: this.fb.array<ThirdPartyContactGroup>([]),
  });

  /** Muda a cada evento do form (valor, status): faz o `progress` reler a validade dos campos. */
  private readonly formEvents = toSignal(this.form.events, { initialValue: null });

  /**
   * "Etapa X de 3" do cadastro. Pronto = nenhum campo do card inválido; campo desabilitado
   * (o CPF/CNPJ trancado depois do POST) não conta como pendente.
   */
  protected readonly progress = computed(() => {
    this.formEvents();
    const c = this.form.controls;
    const identity = [c.name, c.document, c.rg, c.nationality, c.maritalStatus].every(
      (ctrl) => !ctrl.invalid,
    );
    const ready = [identity, !c.contact.invalid, !c.status.invalid];
    return createProgress(progressDone(ready, PROGRESS_PREFILLED));
  });

  /**
   * Required only once any sibling of the same block (address or CNH) is filled, so a block is
   * either empty or complete — when registering AND when editing (trava no aluguel, 08/12: the
   * record may stay incomplete; only creating a rental is blocked). `ctrl.parent` is read
   * lazily: the validator also runs during construction, before the parent exists.
   */
  private requiredUnlessOptional(keys: readonly string[]): ValidatorFn {
    return (ctrl: AbstractControl) => {
      if (String(ctrl.value ?? '').trim() !== '') return null;
      return blockStarted(ctrl.parent, keys) ? { required: true } : null;
    };
  }

  /**
   * Required mark (`*` + `aria-required`) of the address fields: only once the block is
   * started — the same rule as `requiredUnlessOptional`, registering or editing.
   */
  protected readonly addressRequired = computed(() => {
    this.formEvents();
    return blockStarted(this.form.controls.address, ADDRESS_KEYS);
  });

  /** Same as `addressRequired`, for the CNH block (whose fields live on the form root). */
  protected readonly licenseRequired = computed(() => {
    this.formEvents();
    return blockStarted(this.form, LICENSE_KEYS);
  });

  private readonly today = todayInBusinessTz();

  /**
   * "Venceu em 10/11/2026. Com a CNH vencida, o aluguel não pode ser criado." under the expiry
   * (prancha AlugFaltaCompletar); `null` while the date is today or later, or empty.
   */
  protected readonly licenseExpiredText = computed(() => {
    this.formEvents();
    const value = this.form.controls.licenseExpiry.value;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
    if (!m || value >= this.today) return null;
    return `Venceu em ${m[3]}/${m[2]}/${m[1]}. Com a CNH vencida, o aluguel não pode ser criado.`;
  });

  // ---- trava no aluguel (08/12): "Completar" of the rental opens here and comes back
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** The rental to go back to after saving (only `/alugueis/novo…`, see `safeReturnUrl`). */
  protected readonly returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap?.get(RETURN_PARAM));
  /** The block the rental said is missing: the form scrolls to it, with the return line above. */
  protected readonly openBlock: DriverOpenBlock | null = (() => {
    const v = this.route.snapshot.queryParamMap?.get(OPEN_BLOCK_PARAM);
    return v === 'cnh' || v === 'endereco' ? v : null;
  })();

  /**
   * The stored CPF/CNPJ fails the check digit (or is empty): the document is editable in this
   * edit, the one correction the back-end accepts on the PUT (review 08/12 H2). A valid stored
   * document stays locked, as before.
   */
  protected readonly documentFixable = signal(false);

  private storedDocumentInvalid(type: 'CPF' | 'CNPJ', value: string): boolean {
    const v = (value ?? '').trim();
    if (!v) return true;
    return type === 'CNPJ' ? !isValidCnpj(v) : !isValidCpf(v);
  }

  /**
   * RG, address and CNH as the GET returned them (edit). The PUT contract is omit = keep,
   * explicit empty = clear: a field the user did not touch is left out, so nothing is cleared
   * by accident; one the user emptied goes as empty, so it can be cleared on purpose.
   * `null` before a load (the PUT retry right after a POST sends what is on screen).
   */
  private loadedOptional: {
    rg: string;
    address: Record<(typeof ADDRESS_ALL_KEYS)[number], string>;
    license: { number: string; category: string; expiry: string };
  } | null = null;

  /** Brings the block the rental asked for into view once the driver is on screen. */
  private revealOpenBlock(): void {
    if (!this.openBlock) return;
    const id = this.openBlock === 'cnh' ? 'motorista-card-cnh' : 'motorista-card-endereco';
    afterNextRender(
      () => {
        const anchor = this.host.nativeElement.querySelector<HTMLElement>('[data-testid="return-to-rental"]');
        (anchor ?? this.host.nativeElement.querySelector<HTMLElement>(`#${id}`))?.scrollIntoView?.({ block: 'start' });
      },
      { injector: this.injector },
    );
  }

  /**
   * Required mark of a contact's relationship follows its validator: a legacy contact (saved
   * before the field existed) only gets `Validators.required` once it is edited (`contactGroup`).
   */
  protected relationshipRequired(group: ThirdPartyContactGroup): boolean {
    return group.controls.relationship.hasValidator(Validators.required);
  }

  /** Re-run the "empty or complete" validators of a block when any sibling changes. */
  private linkBlock(parent: AbstractControl, keys: readonly string[]): void {
    parent.valueChanges.subscribe(() => {
      // `onlySelf` keeps each child's event from bubbling back into this subscription; the child
      // DOES emit, which is what refreshes the error line of the field that just became valid.
      keys.forEach((key) => parent.get(key)?.updateValueAndValidity({ onlySelf: true }));
      parent.updateValueAndValidity({ onlySelf: true, emitEvent: false });
    });
  }

  protected get contactsArray() {
    return this.form.controls.thirdPartyContacts;
  }

  protected readonly maxContacts = MAX_THIRD_PARTY_CONTACTS;

  /**
   * Máscara visual dos telefones dos contatos, uma entrada por bloco (mesmo
   * padrão do telefone principal: o control guarda só dígitos). Sinal próprio
   * porque FormArray não é sinal e o template precisa reagir a add/remove.
   */
  protected readonly contactPhoneDisplays = signal<string[]>([]);

  /** O usuário adicionou, removeu ou editou um contato desde a carga (ou o último save). */
  private contactsChanged = false;

  /** Quantos blocos existem — dirige o botão "+ Adicionar contato" e o teto. */
  protected readonly contactCount = computed(() => this.contactPhoneDisplays().length);

  /**
   * Contato gravado entra EXATAMENTE como veio do servidor (nome e telefone sem corte nem
   * reformatação — um telefone com DDI tem mais de 11 dígitos) e só é validado depois que o
   * usuário mexe nele: um valor antigo fora da regra de hoje não trava o salvar de outra coisa.
   */
  private contactGroup(existing?: ThirdPartyContact): ThirdPartyContactGroup {
    // Contato gravado antes do parentesco existir chega com `relationship` nulo. Intocado, ele
    // volta como veio (o servidor aceita ausente); exigir o campo já na carga travaria o salvar
    // de QUALQUER alteração do motorista. Passa a ser obrigatório quando o contato é editado.
    const legacy = existing !== undefined && !existing.relationship;
    const group = this.fb.nonNullable.group({
      fullName: [
        existing?.fullName ?? '',
        [unlessStored(existing?.fullName, [Validators.required, Validators.maxLength(180)])],
      ],
      // Validação idêntica ao telefone principal do form.
      phone: [
        existing?.phone ?? '',
        [unlessStored(existing?.phone, [Validators.required, Validators.pattern(/^\d{10,11}$/)])],
      ],
      // Obrigatório para contato novo ou editado (decisão do dono, 16/11); o servidor aceita
      // ausente só por compatibilidade com cliente antigo.
      relationship: [
        (existing?.relationship ?? '') as ContactRelationship | '',
        legacy ? [] : [Validators.required],
      ],
    });
    if (legacy) {
      // Self-completing: dispara uma vez e morre junto com o grupo.
      merge(group.controls.fullName.valueChanges, group.controls.phone.valueChanges)
        .pipe(take(1))
        .subscribe(() => {
          group.controls.relationship.setValidators([Validators.required]);
          group.controls.relationship.updateValueAndValidity();
        });
    }
    return group;
  }

  /** Máscara quando os dígitos cabem nela (10 ou 11); senão o texto como está, sem cortar nada. */
  private contactPhoneDisplay(value: string): string {
    const digits = value.replace(/\D/g, '');
    return digits.length === 10 || digits.length === 11 ? this.formatPhone(digits) : value;
  }

  /**
   * Edição: os contatos gravados viram blocos editáveis, na ordem do servidor — TODOS, sem
   * cortar no teto (o PUT substitui o conjunto, então cortar apagaria o excedente). Sem
   * `emitEvent`: carregar não é "mexer nos contatos".
   */
  private loadContacts(contacts: readonly ThirdPartyContact[] | null | undefined): void {
    this.contactsArray.clear({ emitEvent: false });
    const list = contacts ?? [];
    for (const contact of list) {
      this.contactsArray.push(this.contactGroup(contact), { emitEvent: false });
    }
    this.contactPhoneDisplays.set(list.map((c) => this.contactPhoneDisplay(c.phone ?? '')));
    this.contactsChanged = false;
  }

  protected addContact(): void {
    if (this.saving()) return;
    if (this.contactsArray.length >= MAX_THIRD_PARTY_CONTACTS) return;
    this.contactsArray.push(this.contactGroup());
    this.contactPhoneDisplays.update((list) => [...list, '']);
  }

  protected removeContact(index: number): void {
    if (this.saving()) return;
    this.contactsArray.removeAt(index);
    this.contactPhoneDisplays.update((list) => list.filter((_, i) => i !== index));
  }

  protected onContactPhoneInput(index: number, event: Event): void {
    // Sem `slice`: dígito a mais (ex.: um DDI herdado) vira erro visível no campo, nunca um
    // número cortado em silêncio.
    const raw = (event.target as HTMLInputElement).value.replace(/\D/g, '');
    const ctrl = this.contactsArray.at(index).controls.phone;
    ctrl.setValue(raw);
    ctrl.markAsTouched();
    const shown = raw.length <= 11 ? this.formatPhone(raw) : raw;
    this.contactPhoneDisplays.update((list) =>
      list.map((v, i) => (i === index ? shown : v)),
    );
  }

  ngOnInit(): void {
    // Qualquer mudança nos contatos (adicionar, remover, editar um campo) marca a lista para o
    // PUT. `loadContacts` carrega sem emitir, então abrir a edição não conta como mudança.
    this.contactsArray.valueChanges.subscribe(() => (this.contactsChanged = true));

    // Re-run CPF validation on document.value when type flips between CPF/CNPJ.
    this.form.controls.document.controls.type.valueChanges.subscribe(() => {
      this.form.controls.document.controls.value.updateValueAndValidity();
    });

    // Registering and editing alike: each block is empty or complete.
    this.linkBlock(this.form.controls.address, ADDRESS_KEYS);
    this.linkBlock(this.form, LICENSE_KEYS);

    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.editingId.set(id);
      this.loadDriver(id);
      this.form.controls.document.disable();
    }
  }

  protected onPhoneBeforeInput(event: InputEvent): void {
    // Bloqueia caracteres não-numéricos ANTES de entrarem no DOM (evita flash de letra).
    // Paste (insertFromPaste) passa direto — o (input) faz o strip.
    if (event.inputType === 'insertText' && event.data && !/^\d+$/.test(event.data)) {
      event.preventDefault();
    }
  }

  protected onPhoneInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 11);
    this.form.controls.contact.controls.phone.setValue(raw);
    this.form.controls.contact.controls.phone.markAsTouched();
    this.phoneDisplay.set(this.formatPhone(raw));
  }

  protected onLicenseInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 11);
    this.form.controls.licenseNumber.setValue(raw);
    this.form.controls.licenseNumber.markAsTouched();
    this.licenseDisplay.set(raw);
  }

  protected onRgInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 10);
    this.form.controls.rg.setValue(raw);
    this.form.controls.rg.markAsTouched();
    this.rgDisplay.set(this.formatRg(raw));
  }

  private formatRg(digits: string): string {
    const d = digits.slice(0, 10);
    if (d.length === 0) return '';
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
    if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}-${d.slice(8)}`;
  }

  protected onDocumentInput(event: Event): void {
    const raw = (event.target as HTMLInputElement).value
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 14);
    this.form.controls.document.controls.value.setValue(raw);
    this.form.controls.document.controls.value.markAsTouched();
    this.documentDisplay.set(raw);
  }

  private formatPhone(digits: string): string {
    const d = digits.slice(0, 11);
    if (d.length === 0) return '';
    if (d.length <= 2) return `(${d}`;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
  }

  private loadDriver(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.driverService.getOne(id).subscribe({
      next: (driver) => {
        const phoneDigits = (driver.contact.phone ?? '').replace(/\D/g, '').slice(0, 11);
        const licenseRaw = (driver.licenseNumber ?? '').toUpperCase().slice(0, 11);
        const documentRaw = (driver.document.value ?? '').toUpperCase().slice(0, 14);
        const rgDigits = (driver.rg ?? '').replace(/\D/g, '').slice(0, 10);
        this.phoneDisplay.set(this.formatPhone(phoneDigits));
        this.licenseDisplay.set(licenseRaw);
        this.documentDisplay.set(documentRaw);
        this.rgDisplay.set(this.formatRg(rgDigits));
        this.form.patchValue({
          name: driver.name,
          rg: rgDigits,
          nationality: driver.nationality ?? '',
          maritalStatus: driver.maritalStatus ?? '',
          document: {
            type: driver.document.type ?? 'CPF',
            value: driver.document.value ?? '',
          },
          contact: {
            email: driver.contact.email,
            phone: phoneDigits,
          },
          // A PENDING_ONBOARDING driver has no address and no CNH yet (null from the API).
          address: {
            cep: driver.address?.cep ?? '',
            street: driver.address?.street ?? '',
            number: driver.address?.number ?? '',
            complement: driver.address?.complement ?? '',
            district: driver.address?.district ?? '',
            city: driver.address?.city ?? '',
            uf: driver.address?.uf ?? '',
          },
          licenseNumber: licenseRaw,
          licenseCategory: driver.licenseCategory ?? '',
          licenseExpiry: driver.licenseExpiry ?? '',
          status: driver.status,
        });
        this.loadContacts(driver.thirdPartyContacts);
        const a = this.form.controls.address.getRawValue();
        this.loadedOptional = {
          rg: rgDigits,
          address: {
            cep: a.cep.trim(),
            street: a.street.trim(),
            number: (a.number ?? '').trim(),
            complement: (a.complement ?? '').trim(),
            district: a.district.trim(),
            city: a.city.trim(),
            uf: a.uf.toUpperCase(),
          },
          license: { number: licenseRaw, category: driver.licenseCategory ?? '', expiry: driver.licenseExpiry ?? '' },
        };
        if (this.storedDocumentInvalid(driver.document.type ?? 'CPF', driver.document.value ?? '')) {
          this.documentFixable.set(true);
          this.form.controls.document.enable({ emitEvent: false });
          this.form.controls.document.controls.value.updateValueAndValidity();
          this.form.controls.document.controls.value.markAsTouched();
        }
        this.loading.set(false);
        this.revealOpenBlock();
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, 'Motorista não encontrado.'));
        this.loading.set(false);
      },
    });
  }

  protected onCepBlur(): void {
    const cep = this.form.controls.address.controls.cep.value;
    const digits = (cep ?? '').replace(/\D/g, '');
    if (digits.length !== 8) return;
    this.cepLoading.set(true);
    this.cepService.lookup(digits).subscribe({
      next: (res) => {
        this.cepLoading.set(false);
        if (!res) return;
        this.form.controls.address.patchValue({
          street: res.street || this.form.controls.address.controls.street.value,
          district: res.district || this.form.controls.address.controls.district.value,
          city: res.city || this.form.controls.address.controls.city.value,
          uf: res.uf || this.form.controls.address.controls.uf.value,
        });
      },
      error: () => this.cepLoading.set(false),
    });
  }

  /**
   * Arquivo VÁLIDO escolhido no `PendingDocumentsBlock` (as regras de formato
   * e tamanho já passaram lá; a mensagem de recusa chega por `onDocRejected`).
   *
   * UM arquivo por tipo. Já enviado tranca (o anexo pertence ao motorista) —
   * o bloco nem abre o seletor, e a guarda aqui cobre o intervalo em que o
   * diálogo nativo ficou aberto enquanto o estado mudava; pendente é
   * SUBSTITUÍDO no lugar — nunca uma segunda linha do mesmo tipo.
   */
  protected onDocFilePicked(picked: { kind: string; file: File }): void {
    const kind = picked.kind as DriverDocumentKind;
    const existing = this.pendingFiles().find((f) => f.kind === kind);
    if (existing?.sent) {
      this.error.set(
        `${DRIVER_DOCUMENT_KIND_META[kind]} já foi enviado. ` +
          'Remova ou substitua pelo detalhe do motorista.',
      );
      return;
    }

    this.error.set(null);
    if (existing) {
      this.pendingFiles.update((list) =>
        list.map((f) => (f.id === existing.id ? { ...f, file: picked.file } : f)),
      );
      return;
    }
    this.pendingFiles.update((list) => [
      ...list,
      { id: this.nextPendingFileId++, kind, file: picked.file, sent: false },
    ]);
  }

  /** Recusa das regras compartilhadas (formato/tamanho): banner do form. */
  protected onDocRejected(message: string): void {
    this.error.set(message);
  }

  protected removePendingFile(id: number | string): void {
    if (this.saving()) return;
    // Só arquivos ainda não enviados têm botão de remover — o que já subiu
    // pertence ao motorista e sai pelo card de documentos do detalhe.
    this.pendingFiles.update((list) => list.filter((f) => f.id !== id || f.sent));
  }

  protected removeContactAriaLabel(index: number): string {
    return `Remover contato ${index + 1}`;
  }

  protected submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Verifique os campos destacados e tente novamente.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    clearServerErrors(this.form);

    const raw = this.form.getRawValue();
    const addressPayload = {
      street: raw.address.street.trim(),
      number: raw.address.number?.trim() || null,
      complement: raw.address.complement?.trim() || null,
      district: raw.address.district.trim(),
      cep: raw.address.cep.trim(),
      city: raw.address.city.trim(),
      uf: raw.address.uf.toUpperCase(),
    };
    const contactPayload = {
      email: raw.contact.email.trim(),
      phone: raw.contact.phone.trim(),
    };
    const rgDigits = raw.rg ? raw.rg.replace(/\D/g, '') : '';
    // PUT: "" limpa o valor guardado, null/omitido o preserva; por isso envia sempre o que o usuário vê.
    const nationality = raw.nationality.trim();
    const maritalStatus = raw.maritalStatus;
    // A ordem do array é a ordem de exibição — o servidor a preserva.
    const contactsPayload: ThirdPartyContact[] = raw.thirdPartyContacts.map((c) => ({
      fullName: c.fullName.trim(),
      phone: c.phone.trim(),
      relationship: c.relationship || null,
    }));

    // Address and CNH travel only when their block is filled (the validators make a block
    // empty-or-complete), on the POST and on the PUT alike (trava no aluguel, 08/12).
    const hasAddress = ADDRESS_KEYS.some((key) => raw.address[key].trim() !== '');
    const hasLicense = raw.licenseNumber.trim() !== '';
    const licensePayload = hasLicense
      ? {
          licenseNumber: raw.licenseNumber.trim(),
          licenseCategory: raw.licenseCategory as LicenseCategory,
          licenseExpiry: raw.licenseExpiry,
        }
      : {};

    if (this.isEdit()) {
      // PUT contract: omitted = keep, explicit empty = clear (see `loadedOptional`).
      const loaded = this.loadedOptional;
      const rgChanged = loaded ? rgDigits !== loaded.rg : rgDigits !== '';
      const addressChanged = loaded
        ? ADDRESS_ALL_KEYS.some((key) => {
            const v = (raw.address[key] ?? '').trim();
            return (key === 'uf' ? v.toUpperCase() : v) !== loaded.address[key];
          })
        : hasAddress;
      const licenseChanged = loaded
        ? raw.licenseNumber.trim() !== loaded.license.number ||
          raw.licenseCategory !== loaded.license.category ||
          raw.licenseExpiry !== loaded.license.expiry
        : hasLicense;
      const payload: UpdateDriverRequest = {
        name: raw.name.trim(),
        ...(rgChanged ? { rg: rgDigits } : {}),
        nationality,
        maritalStatus,
        ...(addressChanged ? { address: hasAddress ? addressPayload : null } : {}),
        contact: contactPayload,
        ...(licenseChanged
          ? hasLicense
            ? licensePayload
            : { licenseNumber: '', licenseCategory: null, licenseExpiry: null }
          : {}),
        status: raw.status,
        // Só quando o usuário mexeu nos contatos nesta edição: a lista inteira SUBSTITUI o
        // conjunto (vazia apaga todos). Intocados, ficam fora do PUT e o servidor os mantém.
        ...(this.contactsChanged ? { thirdPartyContacts: contactsPayload } : {}),
        // Only the correction of an invalid stored document travels; a valid one stays locked.
        ...(this.documentFixable()
          ? { document: { type: raw.document.type, value: raw.document.value.trim() } }
          : {}),
      };
      this.saveChildren(this.driverService.update(this.editingId()!, payload));
    } else {
      // Exactly what the backend DTO takes; there is no `userId`.
      const payload: CreateDriverRequest = {
        name: raw.name.trim(),
        ...(rgDigits ? { rg: rgDigits } : {}),
        // On create a blank field is simply left out (the API stores null), which keeps the
        // minimum invite payload unchanged. Only the edit sends "" to clear.
        ...(nationality ? { nationality } : {}),
        ...(maritalStatus ? { maritalStatus } : {}),
        ...(hasAddress ? { address: addressPayload } : {}),
        contact: contactPayload,
        ...licensePayload,
        status: raw.status,
        document: {
          type: raw.document.type,
          value: raw.document.value.trim(),
        },
        // Dentro do POST, nunca uma chamada separada (contrato FEAT-0066).
        thirdPartyContacts: contactsPayload,
      };
      this.saveChildren(this.driverService.create(payload));
    }
  }

  /**
   * Encadeia os anexos escolhidos no cadastro depois do save do motorista,
   * espelhando `vehicle-form.saveChildren()`. Uma falha de anexo trata o
   * próprio erro inline e completa com `EMPTY` — não navega nem dispara o
   * handler do motorista, porque o POST/PUT do motorista JÁ passou e o
   * usuário precisa saber disso.
   *
   * `editingId` é promovido assim que o motorista é salvo: na CRIAÇÃO, se um
   * anexo falhar o form continua montado, e sem isso o próximo submit
   * dispararia outro POST /drivers, cadastrando o motorista DUPLICADO. Com o
   * id setado o reenvio vira PUT do mesmo motorista + retry só dos anexos que
   * faltaram (`sent: false`).
   */
  private saveChildren(save$: Observable<DriverResponse>): void {
    const hadPendingUploads = this.pendingFiles().some((f) => !f.sent);
    save$
      .pipe(
        tap((driver) => {
          // Only the POST carries the invite part; the retry's PUT does not, so keep the first.
          if (driver.invite) this.savedInvite = driver.invite;
          this.editingId.set(driver.id);
          // A promoção também trava o CPF/CNPJ, como na rota de edição: o
          // retry faz PUT, e `UpdateDriverRequest` NÃO carrega `document` —
          // deixar o campo editável descartaria a alteração em silêncio.
          //
          // `emitEvent: false` é obrigatório: o `disable()` do grupo marca o
          // status DISABLED e SÓ DEPOIS desabilita os filhos; o valueChanges
          // do `type` aciona o revalidador do CPF (ngOnInit), cujo
          // `updateValueAndValidity()` sobe ao grupo enquanto `value` ainda
          // está habilitado — e reescreve o status do grupo para VALID.
          this.form.controls.document.disable({ emitEvent: false });
          this.documentFixable.set(false);
          // Contatos de terceiros ficam editáveis: o que foi salvo vira a base, e o
          // PUT do retry só leva `thirdPartyContacts` se o usuário mexer neles depois.
          this.contactsChanged = false;
        }),
        switchMap((driver) => this.documentsStep(driver)),
      )
      .subscribe({
        next: (driver) => {
          this.saving.set(false);
          this.finishSave(driver, hadPendingUploads);
        },
        error: (err: HttpErrorResponse) => this.handleError(err),
      });
  }

  private finishSave(driver: DriverResponse, hadPendingUploads: boolean): void {
    const email = driver.contact?.email ?? this.form.controls.contact.controls.email.value.trim();
    const outcome = this.creating ? driverInviteOutcome(this.savedInvite, email) : null;
    const docs = hadPendingUploads ? ' Documentos enviados.' : '';

    if (!outcome || outcome.kind === 'none') {
      this.notifications.success(
        hadPendingUploads ? 'Motorista salvo e documentos enviados.' : 'Motorista salvo.',
      );
      this.openDriver(driver.id);
      return;
    }
    if (outcome.kind === 'sent') {
      this.notifications.success(outcome.message + docs);
      const link = this.savedInvite?.acceptUrl?.trim();
      if (link) {
        // Keep the link out of the field that outlives this call: only the panel holds it.
        this.savedInvite = { ...this.savedInvite, status: 'PENDING', acceptUrl: null };
        const company = this.session.getItem('selectedCompanyName')?.trim();
        this.sentInvite.set({
          driverId: driver.id,
          email,
          detail: `Convite enviado para ${email}.${docs}`,
          link,
          companyName: company || null,
        });
        return;
      }
      this.openDriver(driver.id);
      return;
    }
    if (outcome.kind === 'not-sent') {
      this.notifications.info(outcome.message + docs);
      this.openDriver(driver.id);
      return;
    }
    // Refused invite: the driver IS saved, so say it and offer the next step right here.
    this.inviteResult.set({ driverId: driver.id, message: outcome.message + docs, inviteId: outcome.inviteId });
  }

  /**
   * Abre o detalhe do motorista salvo. No cadastro vai com o `state` do onboarding v2: o detalhe
   * mostra o cartão "Próximo passo" enquanto o caminho de 4 passos não terminou.
   */
  private openDriver(id: string): void {
    // Came from the rental's "Completar": back to the rental (its draft restores the page).
    if (!this.creating && this.returnUrl) {
      this.router.navigateByUrl(this.returnUrl);
      return;
    }
    if (this.creating) {
      this.router.navigate(['/motoristas', id], { state: onboardingNextState() });
    } else {
      this.router.navigate(['/motoristas', id]);
    }
  }

  /** "Reenviar convite": the existing resend endpoint, only when the invite row exists. */
  protected resendInvite(): void {
    const result = this.inviteResult();
    if (!result?.inviteId || this.resending()) return;
    this.resending.set(true);
    this.resendError.set(null);
    this.invites.resend(result.inviteId).subscribe({
      next: () => {
        this.resending.set(false);
        this.notifications.success('Convite reenviado.');
        this.openDriver(result.driverId);
      },
      error: (err: HttpErrorResponse) => {
        this.resending.set(false);
        this.resendError.set(this.apiErrors.messageFor(err, 'Não foi possível reenviar o convite.'));
      },
    });
  }

  /** "Concluir": drops the link and goes where a registration without a link goes. */
  protected finishSent(): void {
    const sent = this.sentInvite();
    this.sentInvite.set(null);
    if (sent) this.openDriver(sent.driverId);
  }

  protected openSavedDriver(): void {
    const result = this.inviteResult();
    if (result) this.openDriver(result.driverId);
  }

  /**
   * Sobe os anexos UM POR CHAMADA (contrato do endpoint), em sequência, e SÓ
   * os que ainda têm `sent: false` — no retry, o que já subiu não é reenviado.
   * A primeira falha interrompe a fila: os arquivos restantes continuam
   * pendentes e sobem no próximo submit.
   */
  private documentsStep(driver: DriverResponse): Observable<DriverResponse> {
    const queue = this.pendingFiles().filter((f) => !f.sent);
    if (queue.length === 0) return of(driver);
    return from(queue).pipe(
      concatMap((item) =>
        this.driverService
          .uploadDocument(driver.id, item.kind, item.file)
          .pipe(tap(() => this.markSent(item.id))),
      ),
      // `toArray()` em vez de `last()`: espera a fila completar sem a
      // possibilidade teórica de `EmptyError` vazar para o handler de anexo.
      toArray(),
      map(() => driver),
      catchError((err: HttpErrorResponse) => {
        this.handleDocumentsError(err);
        return EMPTY;
      }),
    );
  }

  private markSent(id: number): void {
    this.pendingFiles.update((list) =>
      list.map((f) => (f.id === id ? { ...f, sent: true } : f)),
    );
  }

  /**
   * Falha no envio de um anexo. O prefixo é obrigatório: quando o anexo falha
   * o motorista JÁ foi salvo (POST/PUT 2xx), e omitir isso é o que levaria o
   * usuário a reenviar o formulário achando que nada tinha gravado (mesmo
   * contrato de `vehicle-form.childErrorMessage`). Não há form para
   * `fieldErrors` de upload — `claim` segura o toast da rede de segurança e o
   * detalhe do servidor vai para o banner.
   */
  private handleDocumentsError(err: HttpErrorResponse): void {
    this.saving.set(false);
    this.apiErrors.claim(err);
    const remaining = this.pendingFiles().filter((f) => !f.sent).length;
    const head = 'O motorista foi salvo, mas nem todos os documentos foram enviados.';
    const detail =
      err.status === 413
        ? 'O arquivo passou do limite de 10MB. Reduza a qualidade e envie de novo.'
        : this.apiErrors.messageFor(err, CHILD_RETRY_HINT);
    const tail =
      remaining === 1
        ? 'Salvar de novo envia apenas o arquivo que faltou.'
        : `Salvar de novo envia apenas os ${remaining} arquivos que faltaram.`;
    this.error.set(`${head} ${detail} ${tail}`);
  }

  /**
   * Backend `fieldErrors` (e.g. `licenseNumber` when the CNH is already registered)
   * land on the matching controls; only what is left over goes to the form banner.
   * Never a toast — `handleForm` claims the error so the safety net stays quiet.
   */
  private handleError(err: HttpErrorResponse): void {
    this.saving.set(false);
    const { formMessage } = this.apiErrors.handleForm(
      err,
      this.form,
      'Não foi possível salvar o motorista.',
    );
    this.error.set(formMessage);
  }

  protected cancel(): void {
    if (this.isEdit()) {
      this.router.navigate(['/motoristas', this.editingId()]);
    } else {
      this.router.navigate(['/motoristas']);
    }
  }
}

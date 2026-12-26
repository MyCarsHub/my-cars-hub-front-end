import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormSubmittedEvent, ReactiveFormsModule, ValidatorFn } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { startWith, switchMap } from 'rxjs';

import { SERVER_ERROR_KEY, ServerFieldError } from '../../services/validation-messages';
import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { UiNext } from '../../services/ui-next.service';
import { CheckRow } from '../check-row/check-row';
import { Button } from '../core/button/button';
import { Icon } from '../core/icon/icon';
import { FieldControl, FormField } from '../form-field/form-field';
import { SearchSelect, SearchSelectOption } from '../search-select/search-select';
import { Owner } from '../../types/owner.types';
import { OwnerDocumentType } from '../../types/vehicle.types';
import { applyMaskedDocumentInput, maskDocument, normalizeDocument } from '../../utils/document-mask';
import { documentLabel } from '../../utils/owners-view';
import { SegmentedToggle, SegmentedToggleOption } from '../segmented-toggle/segmented-toggle';
import { isValidCnpj } from '../../utils/validators/cnpj.validator';
import { isValidCpf } from '../../utils/validators/cpf.validator';

const CONSENT_TEXT = 'Você declara ter autorização do proprietário para cadastrar estes dados.';
const DRAFT_TEXT =
  'Este proprietário ainda não foi cadastrado. Toque em "Cadastrar e escolher" ou em "Cancelar" antes de salvar o carro.';

const DOCUMENT_OPTIONS: readonly SegmentedToggleOption<OwnerDocumentType>[] = (['CPF', 'CNPJ'] as const).map(
  (value) => ({ value, label: value, activeBackground: 'var(--color-primary-500)' }),
);

/**
 * "De outra pessoa ou empresa" no cadastro do carro (canvas de 11/12): escolhe um proprietário
 * cadastrado ou cadastra um na hora (nome, CPF ou CNPJ e o aceite; o resto ele completa em
 * Proprietários). O documento que o Detran consulta passa a vir do proprietário.
 */
@Component({
  selector: 'app-vehicle-owner-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // O fundo dos outros campos de formulário.
  host: { class: 'next:[--field-fill:var(--color-surface-muted)]' },
  imports: [
    Button,
    CheckRow,
    FieldControl,
    FormField,
    Icon,
    ReactiveFormsModule,
    SearchSelect,
    SegmentedToggle,
  ],
  templateUrl: './vehicle-owner-picker.html',
})
export class VehicleOwnerPicker implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly access = inject(AccessService);
  /** The owners are in payouts: without them to see, only the new one is typed here. */
  protected readonly seesOwners = computed(() => this.access.canSee('PAYOUTS'));

  /** O id do proprietário escolhido (`''` = nenhum). */
  readonly control = input.required<FormControl<string>>();
  /** Documento avulso gravado antes dos proprietários: continua valendo até alguém ser escolhido. */
  readonly legacyMasked = input<string | null>(null);
  /** Qual documento do proprietário o carro usa; `''` = a escolha não apareceu e nada é enviado. */
  readonly documentType = input.required<FormControl<OwnerDocumentType | ''>>();
  /** Proprietário gravado no carro (`''` = nenhum): salvar sem escolher outro mantém esse. */
  readonly storedOwnerId = input('');
  /** Documento gravado no carro; `null` = nenhum dos dois, ou o backend não informou. */
  readonly storedDocumentType = input<OwnerDocumentType | null>(null);
  readonly disabled = input(false);
  readonly required = input(false);
  /** Erro de obrigatório vindo do formulário pai, depois de tentar salvar. */
  readonly showRequired = input(false);
  /** O nome de quem está escolhido (`''` = ninguém), para o resumo do cadastro. */
  readonly nameChange = output<string>();

  protected readonly consentText = CONSENT_TEXT;
  protected readonly draftText = DRAFT_TEXT;
  protected readonly owners = signal<Owner[]>([]);
  /** Os proprietários não puderam ser lidos: o motivo aparece sob o seletor. */
  protected readonly listError = signal<string | null>(null);
  protected readonly documentOptions = DOCUMENT_OPTIONS;
  private readonly pickedOwnerId = signal('');
  /** O proprietário escolhido, só quando ele tem CPF e CNPJ: é quando o carro precisa dizer qual usa. */
  protected readonly twoDocumentsOwner = computed(() => {
    const picked = this.owners().find((o) => o.id === this.pickedOwnerId());
    return picked?.cpfMasked && picked.cnpjMasked ? picked : null;
  });
  protected readonly pickedDocument = signal<OwnerDocumentType | ''>('');
  protected readonly pickedDocumentMasked = computed(() => {
    const owner = this.twoDocumentsOwner();
    const type = this.pickedDocument();
    return type === 'CPF' ? owner?.cpfMasked : type === 'CNPJ' ? owner?.cnpjMasked : null;
  });
  /** O motivo do back (400 em `ownerDocumentType`), mostrado na própria escolha. */
  protected readonly documentError = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly saving = signal(false);
  protected readonly quickError = signal<string | null>(null);
  /** Tentaram salvar o carro com o proprietário só digitado: o motivo aparece sob o nome. */
  protected readonly draftBlocked = signal(false);
  private readonly quickNameInput = viewChild<ElementRef<HTMLInputElement>>('quickNameInput');
  protected readonly quickName = new FormControl('', { nonNullable: true });
  protected readonly quickDocument = new FormControl('', { nonNullable: true });
  protected readonly quickConsent = new FormControl(false, { nonNullable: true });

  protected readonly next = inject(UiNext).on;
  protected readonly quickField =
    'w-full bg-surface-muted border px-4 py-3 text-fg-body tabular-nums ' +
    'focus:ring-2 focus:ring-primary-600 focus:border-primary-600';
  /** O valor do `FormControl` como sinal: ele não é um. */
  protected readonly ownerId = toSignal(
    toObservable(this.control).pipe(switchMap((c) => c.valueChanges.pipe(startWith(c.value)))),
    { initialValue: '' },
  );
  /** Visual novo: as opções do `<select>`, com o documento mascarado na segunda linha. */
  protected readonly options = computed<readonly SearchSelectOption[]>(() => {
    const owners = this.owners().map((o) => ({
      id: o.id,
      title: o.fullName,
      subtitle:
        o.cpfMasked && o.cnpjMasked ? `CPF ${o.cpfMasked}, CNPJ ${o.cnpjMasked}` : documentLabel(o),
    }));
    return [{ id: '', title: this.emptyChoice() }, ...owners];
  });
  /** A escolha vazia diz o que salvar faz: sem um id, o servidor mantém o que já está no carro. */
  private readonly emptyChoice = computed(() => {
    if (this.storedOwnerId()) return 'Manter o proprietário atual';
    return this.legacyMasked() ? 'Manter o documento já informado' : 'Nenhum proprietário';
  });

  constructor() {
    effect(() => {
      const picked = this.owners().find((o) => o.id === this.pickedOwnerId());
      this.nameChange.emit(picked?.fullName ?? '');
    });
  }

  protected choose(id: string): void {
    this.control().setValue(id);
    this.control().markAsDirty();
  }

  /** Proprietário digitado e não cadastrado: segura o salvar do carro, que o perderia calado. */
  private readonly draftValidator: ValidatorFn = () => (this.hasDraft() ? { ownerDraft: true } : null);

  ngOnInit(): void {
    this.guardDraft();
    this.followOwner();
    this.loadOwners();
  }

  protected loadOwners(): void {
    if (!this.seesOwners()) return;
    this.listError.set(null);
    this.ownersService.list().subscribe({
      next: (list) => {
        this.owners.set(list);
        this.presetDocument(this.control().value);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.listError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os proprietários.'));
      },
    });
  }

  private followOwner(): void {
    this.presetDocument(this.control().value);
    this.control()
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      // O rascunho também revalida o controle: só um proprietário diferente refaz a escolha.
      .subscribe((id) => {
        if (id !== this.pickedOwnerId()) this.presetDocument(id);
      });
    const type = this.documentType();
    type.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.pickedDocument.set(type.value);
      const failure = type.getError(SERVER_ERROR_KEY) as ServerFieldError | null;
      this.documentError.set(failure?.message ?? null);
    });
  }

  /** O carro que continua com o proprietário mostra o documento gravado; os outros nascem no CPF. */
  private presetDocument(ownerId: string): void {
    this.pickedOwnerId.set(ownerId);
    const kept = ownerId === this.storedOwnerId() ? (this.storedDocumentType() ?? '') : 'CPF';
    const next = this.twoDocumentsOwner() ? kept : '';
    this.pickedDocument.set(next);
    this.documentType().setValue(next);
  }

  protected pickDocument(type: OwnerDocumentType | ''): void {
    this.documentType().setValue(type);
    this.documentType().markAsDirty();
  }

  protected hasDraft(): boolean {
    return this.creating() && !!(this.quickName.value.trim() || this.quickDocument.value.trim());
  }

  private guardDraft(): void {
    const control = this.control();
    control.addValidators(this.draftValidator);
    for (const field of [this.quickName, this.quickDocument]) {
      field.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => {
          if (!this.hasDraft()) this.draftBlocked.set(false);
          control.updateValueAndValidity();
        });
    }
    control.root.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof FormSubmittedEvent && this.hasDraft() && !this.saving()) {
        this.quickError.set(null);
        this.draftBlocked.set(true);
        afterNextRender(() => this.revealDraft(), { injector: this.injector });
      }
    });
    this.destroyRef.onDestroy(() => {
      control.removeValidators(this.draftValidator);
      // Com evento: o formulário do carro tira o aviso de "campos destacados" quando volta a valer.
      control.updateValueAndValidity();
    });
  }

  /** Só rola até aqui se o carro pôs o foco no nome; um erro mais acima na tela vem primeiro. */
  private revealDraft(): void {
    const name = this.quickNameInput()?.nativeElement;
    if (!name || name.ownerDocument.activeElement !== name) return;
    name.closest('[data-owner-quick]')?.scrollIntoView?.({ block: 'center' });
  }

  /** Enter aqui cadastra o proprietário; sem isto, salvaria o carro inteiro. */
  protected onQuickEnter(event: Event): void {
    event.preventDefault();
    this.saveQuick();
  }

  /** Com CPF e CNPJ vai só o nome: qual dos dois o carro usa é dito logo abaixo. */
  protected optionLabel(o: Owner): string {
    return o.cpfMasked && o.cnpjMasked ? o.fullName : `${o.fullName} · ${documentLabel(o)}`;
  }

  protected openQuick(): void {
    this.creating.set(true);
    this.quickError.set(null);
  }

  protected cancelQuick(): void {
    this.creating.set(false);
    this.quickError.set(null);
    this.quickName.reset('');
    this.quickDocument.reset('');
    this.quickConsent.reset(false);
  }

  protected onDocumentInput(event: Event): void {
    applyMaskedDocumentInput(event, this.quickDocument, maskDocument);
  }

  protected saveQuick(): void {
    if (this.saving()) return;
    this.draftBlocked.set(false);
    const fullName = this.quickName.value.trim();
    const document = normalizeDocument(this.quickDocument.value);
    if (!fullName) {
      this.quickError.set('Informe o nome completo ou a razão social.');
      return;
    }
    const valid =
      (document.length === 11 && isValidCpf(document)) || (document.length === 14 && isValidCnpj(document));
    if (!valid) {
      this.quickError.set('CPF ou CNPJ inválido. Confira os números.');
      return;
    }
    if (!this.quickConsent.value) {
      this.quickError.set('Declare que tem autorização do proprietário para cadastrar estes dados.');
      return;
    }
    this.saving.set(true);
    this.quickError.set(null);
    this.ownersService.quickCreate({ fullName, document, consent: true }).subscribe({
      next: (o) => {
        this.saving.set(false);
        this.owners.update((list) => [...list, o].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR')));
        this.control().setValue(o.id);
        this.control().markAsDirty();
        this.notifications.success('Proprietário cadastrado. Complete telefone, Pix e taxa em Proprietários.');
        this.cancelQuick();
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.apiErrors.claim(err);
        this.quickError.set(this.apiErrors.messageFor(err, 'Não foi possível cadastrar o proprietário.'));
      },
    });
  }
}

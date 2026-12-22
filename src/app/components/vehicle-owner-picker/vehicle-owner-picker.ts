import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormSubmittedEvent, ReactiveFormsModule, ValidatorFn } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { Owner } from '../../types/owner.types';
import { applyMaskedDocumentInput, maskDocument, normalizeDocument } from '../../utils/document-mask';
import { documentLabel } from '../../utils/owners-view';
import { isValidCnpj } from '../../utils/validators/cnpj.validator';
import { isValidCpf } from '../../utils/validators/cpf.validator';

const CONSENT_TEXT = 'Você declara ter autorização do proprietário para cadastrar estes dados.';
const DRAFT_TEXT =
  'Este proprietário ainda não foi cadastrado. Toque em "Cadastrar e escolher" ou em "Cancelar" antes de salvar o carro.';

/**
 * "De outra pessoa ou empresa" no cadastro do carro (canvas de 11/12): escolhe um proprietário
 * cadastrado ou cadastra um na hora (nome, CPF ou CNPJ e o aceite; o resto ele completa em
 * Proprietários). O documento que o Detran consulta passa a vir do proprietário.
 */
@Component({
  selector: 'app-vehicle-owner-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule],
  templateUrl: './vehicle-owner-picker.html',
})
export class VehicleOwnerPicker implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  /** O id do proprietário escolhido (`''` = nenhum). */
  readonly control = input.required<FormControl<string>>();
  /** Documento avulso gravado antes dos proprietários: continua valendo até alguém ser escolhido. */
  readonly legacyMasked = input<string | null>(null);
  /** O carro já tem proprietário gravado: salvar sem escolher outro mantém esse. */
  readonly hasStoredOwner = input(false);
  readonly disabled = input(false);
  readonly required = input(false);
  /** Erro de obrigatório vindo do formulário pai, depois de tentar salvar. */
  readonly showRequired = input(false);

  protected readonly consentText = CONSENT_TEXT;
  protected readonly draftText = DRAFT_TEXT;
  protected readonly owners = signal<Owner[]>([]);
  protected readonly creating = signal(false);
  protected readonly saving = signal(false);
  protected readonly quickError = signal<string | null>(null);
  /** Tentaram salvar o carro com o proprietário só digitado: o motivo aparece sob o nome. */
  protected readonly draftBlocked = signal(false);
  private readonly quickNameInput = viewChild<ElementRef<HTMLInputElement>>('quickNameInput');
  protected readonly quickName = new FormControl('', { nonNullable: true });
  protected readonly quickDocument = new FormControl('', { nonNullable: true });
  protected readonly quickConsent = new FormControl(false, { nonNullable: true });

  /** Proprietário digitado e não cadastrado: segura o salvar do carro, que o perderia calado. */
  private readonly draftValidator: ValidatorFn = () => (this.hasDraft() ? { ownerDraft: true } : null);

  ngOnInit(): void {
    this.guardDraft();
    this.ownersService.list().subscribe({
      next: (list) => this.owners.set(list),
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.quickError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os proprietários.'));
      },
    });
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

  protected optionLabel(o: Owner): string {
    const doc = documentLabel(o);
    return doc ? `${o.fullName} · ${doc}` : o.fullName;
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

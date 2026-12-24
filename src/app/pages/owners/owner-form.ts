import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { AddressFields, addressFormGroup } from '../../components/address-fields/address-fields';
import { BackLink } from '../../components/core/back-link/back-link';
import { FormLoading } from '../../components/core/form-board/form-loading';
import { CheckRow } from '../../components/check-row/check-row';
import { OptionGroup } from '../../components/option-group/option-group';
import { FieldBox } from '../../components/form-field/field-box';
import { OwnerFormBoard } from './owner-form/owner-form-board';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { PageCard } from '../../components/core/page-card/page-card';
import { SegmentedToggle } from '../../components/segmented-toggle/segmented-toggle';
import { injectSavedMoment } from '../../components/core/result-sheet/saved-moment';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { DockStore } from '../../components/core/dock/dock.store';
import { LayoutStore } from '../../components/core/layouts/layout.store';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { clearServerErrors } from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { ownedErrors } from '../../services/http-errors.context';
import { UiNext } from '../../services/ui-next.service';
import { OwnersService } from '../../services/owners.service';
import { injectStillHere } from '../../services/still-here';
import { Owner, OwnerRequest, PayoutFrequency } from '../../types/owner.types';
import {
  applyMaskedDocumentInput,
  maskCnpj,
  maskCpf,
  normalizeDocument,
} from '../../utils/document-mask';
import { maskCep } from '../../utils/cep-mask';
import { toAddressFormValue, toOwnerAddressPayload } from '../../utils/owner-address';
import { applyMaskedPhoneInput, formatPhoneDisplay, nationalPhone, phoneToSave } from '../../utils/phone-mask';
import {
  PAYOUT_FREQUENCY_OPTIONS,
  feeTypeForSave,
  isFixedFee,
  parsePercent,
  percentText,
  periodWord,
} from '../../utils/owners-view';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { isValidCnpj } from '../../utils/validators/cnpj.validator';
import { isValidCpf } from '../../utils/validators/cpf.validator';
import { ptBrMoneyCents } from '../../utils/validators/ptbr-money.validator';
import { ownerSaved } from './owner-moment';

export const OWNER_CONSENT_TEXT =
  'Você declara ter autorização do proprietário para cadastrar estes dados.';

const CNPJ_REMOVAL_TEXT = 'O CNPJ gravado será apagado quando você salvar.';

/**
 * Cadastro e edição do proprietário (canvas de 11/12). CPF, CNPJ e Pix chegam mascarados: na
 * edição os campos começam vazios e vazio mantém o que está gravado.
 */
@Component({
  selector: 'app-owner-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    DefaultPageLayout,
    PageCard,
    AlertBanner,
    LoadFailed,
    FormField,
    FieldControl,
    SegmentedToggle,
    AddressFields,
    BackLink,
    CheckRow,
    FieldBox,
    FormLoading,
    OptionGroup,
    OwnerFormBoard,
    NgTemplateOutlet,
  ],
  templateUrl: './owner-form.html',
})
export class OwnerForm implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly stillHere = injectStillHere();
  private readonly celebrate = injectSavedMoment();

  protected readonly next = inject(UiNext).on;
  /** A locadora aberta: é o nome que sai no relatório quando a Administradora fica em branco. */
  protected readonly company = inject(LayoutStore).selectedTenant;

  private readonly dock = inject(DockStore);
  /** No celular, antes de a edição abrir, o título divide a linha com o voltar e a conta: o curto cabe. */
  protected readonly title = computed(() => {
    if (!this.isEdit()) return 'Novo proprietário';
    return this.dock.head() && !this.stored() ? 'Proprietário' : 'Editar proprietário';
  });
  protected readonly description = computed(() => {
    if (!this.next()) return 'Dono de um ou mais carros que você administra. O repasse do mês sai destes dados.';
    return this.isEdit() ? (this.stored()?.fullName ?? '') : 'Dono de um ou mais carros que você administra.';
  });
  protected readonly consentText = OWNER_CONSENT_TEXT;
  protected readonly editingId = signal<string | null>(this.route.snapshot.paramMap.get('id'));
  protected readonly isEdit = computed(() => this.editingId() !== null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** A leitura do registro falhou: o formulário não aparece (FIX-0983). */
  protected readonly loadError = signal<string | null>(null);
  protected readonly consentError = signal(false);
  /** Na edição: o que está gravado; a máscara vira o placeholder do campo vazio. */
  protected readonly stored = signal<Owner | null>(null);
  /** "Remover CNPJ" pedido e ainda não salvo: só assim o vazio apaga o gravado. */
  protected readonly removingCnpj = signal(false);
  protected readonly cnpjPlaceholder = computed(
    () => (!this.removingCnpj() && this.stored()?.cnpjMasked) || '00.000.000/0000-00',
  );
  protected readonly cnpjHint = computed(() => {
    if (this.removingCnpj()) return CNPJ_REMOVAL_TEXT;
    return this.stored()?.cnpjMasked
      ? 'Gravado. Preencha só para trocar.'
      : 'Se o carro estiver no nome de uma empresa.';
  });
  protected readonly cnpjRemovalStatus = computed(() =>
    this.removingCnpj() ? CNPJ_REMOVAL_TEXT : '',
  );

  protected readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.maxLength(180)]],
    cpf: [''],
    cnpj: [''],
    phone: ['', [Validators.required]],
    email: ['', [Validators.email, Validators.maxLength(180)]],
    pixKey: ['', [Validators.maxLength(140)]],
    /** Só porcentagem ou valor fixo; o tipo enviado é decidido ao salvar. */
    feeKind: ['PERCENT' as 'PERCENT' | 'FIXED'],
    payoutFrequency: ['MONTHLY' as PayoutFrequency],
    administratorName: ['', [Validators.maxLength(120)]],
    fee: [''],
    consent: [false],
    /** Opcional: vai no contrato de terceiro (LOCADOR). Vazio no cadastro = sem endereço. */
    address: addressFormGroup(),
  });

  private readonly feeKindValue = toSignal(this.form.controls.feeKind.valueChanges, {
    initialValue: this.form.controls.feeKind.value,
  });
  protected readonly frequency = toSignal(this.form.controls.payoutFrequency.valueChanges, {
    initialValue: this.form.controls.payoutFrequency.value,
  });
  protected readonly frequencyOptions = PAYOUT_FREQUENCY_OPTIONS.map((o) => ({
    ...o,
    activeBackground: 'var(--color-primary-500)',
  }));
  protected readonly isPercent = computed(() => this.feeKindValue() === 'PERCENT');
  protected readonly fixedPeriodLabel = computed(() => `Por carro, ${periodWord(this.frequency())}`);

  protected readonly feeOptions = computed(() => [
    { value: 'PERCENT', label: 'Porcentagem', hint: 'Do aluguel recebido no mês' },
    { value: 'FIXED', label: 'Valor fixo', hint: this.fixedPeriodLabel() },
  ]);
  protected readonly feeText = computed(() => {
    if (this.next()) return this.isPercent() ? 'Porcentagem' : 'Valor por carro';
    return this.isPercent() ? 'Porcentagem (%)' : 'Valor por carro (R$)';
  });

  protected readonly nameMessages = { required: 'Informe o nome completo ou a razão social.' };
  protected readonly cpfMessages = {
    documentRequired: 'Informe o CPF ou o CNPJ. Pelo menos um dos dois é obrigatório.',
    cpf: 'CPF inválido. Confira os 11 números.',
  };
  protected readonly cnpjMessages = {
    documentRequired: 'Para remover o CNPJ, informe o CPF. Pelo menos um dos dois é obrigatório.',
    cnpj: 'CNPJ inválido. Confira os 14 números.',
  };
  protected readonly phoneMessages = { required: 'Informe o telefone.', phone: 'Telefone com DDD, só números.' };
  protected readonly adminMessages = { maxlength: 'Use até 120 caracteres.' };
  protected readonly emailMessages = { email: 'E-mail inválido.' };
  protected readonly pixMessages = { required: 'Informe a chave Pix.' };
  protected readonly feeMessages = {
    required: 'Informe a taxa.',
    fee: 'Use um número, como 15 ou 12,5 (até 100%).',
    money: 'Use um valor em reais, como 150,00.',
  };

  ngOnInit(): void {
    if (this.isEdit()) this.load();
  }

  protected load(id = this.editingId() ?? ''): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.ownersService.get(id, this.next() ? ownedErrors() : undefined).subscribe({
      next: ({ owner }) => {
        this.stored.set(owner);
        const address = toAddressFormValue(owner.address);
        this.form.patchValue({
          fullName: owner.fullName,
          phone: formatPhoneDisplay(owner.phone),
          email: owner.email ?? '',
          feeKind: isFixedFee(owner.feeType) ? 'FIXED' : 'PERCENT',
          payoutFrequency: owner.payoutFrequency ?? 'MONTHLY',
          administratorName: owner.administratorName ?? '',
          fee:
            owner.feeValue == null
              ? ''
              : isFixedFee(owner.feeType)
                ? formatPtBrMoney(owner.feeValue)
                : percentText(owner.feeValue),
          consent: owner.consentAt != null,
          address: this.next() ? { ...address, cep: maskCep(address.cep) } : address,
        });
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        this.loading.set(false);
        this.loadError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o proprietário.'));
      },
    });
  }

  protected pickFrequency(freq: PayoutFrequency): void {
    this.form.controls.payoutFrequency.setValue(freq);
  }

  protected onCpfInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.cpf, maskCpf);
    this.clearDocumentRequired(this.form.controls.cnpj);
  }

  protected onCnpjInput(event: Event): void {
    applyMaskedDocumentInput(event, this.form.controls.cnpj, maskCnpj);
    if (this.form.controls.cnpj.value) this.removingCnpj.set(false);
    this.clearDocumentRequired(this.form.controls.cpf);
  }

  /** O "pelo menos um" fica em um campo só; mexer no outro o reabre, senão o formulário travaria. */
  private clearDocumentRequired(control: FormControl<string>): void {
    if (control.hasError('documentRequired')) control.updateValueAndValidity();
  }

  /** Marca (ou desfaz) a remoção do CNPJ gravado; nada muda no servidor até salvar. */
  protected toggleCnpjRemoval(): void {
    this.removingCnpj.update((removing) => !removing);
    this.form.controls.cnpj.reset('');
  }

  protected onPhoneInput(event: Event): void {
    applyMaskedPhoneInput(event, this.form.controls.phone);
  }

  protected pickFeeKind(kind: 'PERCENT' | 'FIXED'): void {
    this.form.controls.feeKind.setValue(kind);
    this.form.controls.fee.setErrors(null);
  }

  /** Validação que depende de outros campos ou do que já está gravado (documentos e Pix). */
  private validate(): { cpf: string; cnpj: string; phone: string; feeValue: number | null } {
    const c = this.form.controls;
    const cpf = normalizeDocument(c.cpf.value);
    const cnpj = normalizeDocument(c.cnpj.value);
    // Intocado, volta exatamente como estava gravado, sem passar pela regra de hoje.
    const phone = phoneToSave(c.phone.value, this.stored()?.phone);
    const removing = this.removingCnpj();
    const keepsDocument = this.stored()?.cpfMasked || (this.stored()?.cnpjMasked && !removing);
    if (!cpf && !cnpj && !keepsDocument) {
      (removing ? c.cnpj : c.cpf).setErrors({ documentRequired: true });
    }
    if (cpf && !isValidCpf(cpf)) c.cpf.setErrors({ cpf: true });
    if (cnpj && !isValidCnpj(cnpj)) c.cnpj.setErrors({ cnpj: true });
    if (phone && phone !== this.stored()?.phone && !nationalPhone(phone)) c.phone.setErrors({ phone: true });
    if (!c.pixKey.value.trim() && !(this.isEdit() && this.stored()?.pixKeyMasked)) {
      c.pixKey.setErrors({ required: true });
    }
    let feeValue: number | null = null;
    if (!c.fee.value.trim()) {
      c.fee.setErrors({ required: true });
    } else if (this.isPercent()) {
      feeValue = parsePercent(c.fee.value);
      if (feeValue == null) c.fee.setErrors({ fee: true });
    } else {
      feeValue = ptBrMoneyCents(c.fee.value);
      if (feeValue == null || feeValue < 0) c.fee.setErrors({ money: true });
    }
    return { cpf, cnpj, phone, feeValue };
  }

  protected submit(): void {
    if (this.saving()) return;
    clearServerErrors(this.form);
    const checked = this.validate();
    this.consentError.set(!this.form.controls.consent.value);
    if (this.form.invalid || this.consentError() || checked.feeValue == null) {
      this.form.markAllAsTouched();
      this.error.set(
        this.consentError() && this.form.valid
          ? 'Declare que tem autorização do proprietário para cadastrar estes dados.'
          : 'Verifique os campos destacados e tente novamente.',
      );
      return;
    }
    const raw = this.form.getRawValue();
    const payload: OwnerRequest = {
      fullName: raw.fullName.trim(),
      cpf: checked.cpf || null,
      // `null` mantém o gravado e `''` apaga: só "Remover CNPJ" manda o vazio.
      cnpj: checked.cnpj || (this.removingCnpj() ? '' : null),
      phone: checked.phone,
      email: raw.email.trim() || null,
      pixKey: raw.pixKey.trim() || null,
      feeType: feeTypeForSave(raw.feeKind === 'FIXED'),
      feeValue: checked.feeValue,
      payoutFrequency: raw.payoutFrequency,
      administratorName: raw.administratorName.trim() || null,
      consent: true,
      // Endereço intocado vai `null` (o backend mantém o gravado): reenviar o que veio da leitura
      // pode gravar por cima um endereço que o servidor só conseguiu abrir em parte (cidade/UF).
      address: this.form.controls.address.pristine
        ? null
        : toOwnerAddressPayload(raw.address, this.stored()?.address),
    };
    this.saving.set(true);
    this.error.set(null);
    const id = this.editingId();
    const call = id ? this.ownersService.update(id, payload) : this.ownersService.create(payload);
    const here = this.stillHere();
    call.subscribe({
      next: (o) => {
        // Saiu antes da resposta: sem aviso, e não é puxado de volta.
        if (!here()) return;
        const stayed = () => {
          // Ele existe: salvar de novo atualiza ele, nunca cadastra outro.
          this.editingId.set(o.id);
          this.stored.set(o);
          this.saving.set(false);
        };
        if (!id && this.celebrate(() => ownerSaved(o), { page: ['/proprietarios', o.id], list: ['/proprietarios'], stayed })) return;
        this.saving.set(false);
        this.notifications.success(id ? 'Proprietário atualizado.' : 'Proprietário cadastrado.');
        void this.router.navigate(['/proprietarios', o.id]);
      },
      error: (err: HttpErrorResponse) => {
        if (!here()) return;
        this.saving.set(false);
        const { formMessage } = this.apiErrors.handleForm(err, this.form, 'Não foi possível salvar o proprietário.');
        this.error.set(formMessage);
      },
    });
  }

  protected cancel(): void {
    const id = this.editingId();
    void this.router.navigate(id ? ['/proprietarios', id] : ['/proprietarios']);
  }
}

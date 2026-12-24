import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { BackLink } from '../../components/core/back-link/back-link';
import { FormBoard, FormNote } from '../../components/core/form-board/form-board';
import { KvList } from '../../components/core/kv-list/kv-list';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { InsuranceFormFields } from '../../components/vehicles/insurance-form-fields/insurance-form-fields';
import {
  insuranceDateRangeValidator,
  toCents,
  toReais,
} from '../../components/vehicles/insurance-form-fields/insurance-utils';
import { BrlPipe } from '../../pipes/brl.pipe';
import { formatPlate, vehicleLine } from '../../utils/display-format';
import { fullDate } from '../../utils/owners-view';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { ptBrMoneyCents, ptBrMoneyValidator } from '../../utils/validators/ptbr-money.validator';
import { ApiErrorService } from '../../services/api-error.service';
import { clearServerErrors } from '../../services/api-error';
import { NotificationService } from '../../services/notification.service';
import { UiNext } from '../../services/ui-next.service';
import { InsurancesService } from '../../services/insurances.service';
import {
  InsuranceCoverage,
  InsuranceDetail,
  InsurancePaymentMethod,
  UpdateInsuranceRequest,
} from '../../types/insurance.types';

/**
 * Edição de uma apólice existente (`PATCH /v1/vehicles/{vehicleId}/insurances/{id}`).
 * O cadastro acontece dentro do formulário de veículo — aqui só se edita.
 *
 * Apólice CANCELLED ou EXPIRED é recusada pelo backend; a tela bloqueia antes
 * do round-trip e explica o motivo inline.
 */
@Component({
  selector: 'app-insurance-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BackLink,
    ReactiveFormsModule,
    DefaultPageLayout,
    PageCard,
    AlertBanner,
    LoadFailed,
    InsuranceFormFields,
    NgTemplateOutlet,
    FormBoard,
    KvList,
  ],
  templateUrl: './insurance-form.html',
})
export class InsuranceForm implements OnInit {
  private readonly insurancesService = inject(InsurancesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly next = inject(UiNext).on;

  protected readonly insuranceId = signal<string | null>(null);
  private readonly vehicleId = signal<string | null>(null);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** A leitura do registro falhou: o formulário não aparece (FIX-0983). */
  protected readonly loadError = signal<string | null>(null);
  /** Apólice cancelada/expirada: somente leitura. */
  protected readonly readOnly = signal(false);

  protected readonly form = this.fb.nonNullable.group(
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

  // ── Resumo do visual novo ────────────────────────────────────────────────
  private readonly saved = signal<InsuranceDetail | null>(null);
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly vehicle = computed(() => {
    const i = this.saved();
    return i && vehicleLine({ plate: i.vehiclePlate, brand: i.vehicleBrand, model: i.vehicleModel });
  });
  protected readonly plate = computed(() => formatPlate(this.saved()?.vehiclePlate ?? '') || '—');
  private readonly premiumCents = computed(() => ptBrMoneyCents(this.values().premiumAmount));
  protected readonly premiumText = computed(() => {
    const cents = this.premiumCents();
    return cents ? new BrlPipe().transform(cents) : 'A preencher';
  });
  private readonly installmentCount = computed(() => this.saved()?.installments?.length ?? 0);
  protected readonly installmentsText = computed(() => {
    const count = this.installmentCount();
    return count ? `${count}` : 'Sem cronograma';
  });
  protected readonly endText = computed(() => fullDate(this.values().endDate || null));
  protected readonly missing = computed(() => {
    this.values();
    const c = this.form.controls;
    return [
      ...(c.insurer.valid ? [] : ['seguradora']),
      ...(c.policyNumber.valid ? [] : ['número da apólice']),
      ...(c.coverageType.valid ? [] : ['cobertura']),
      ...(c.premiumAmount.valid ? [] : ['prêmio']),
      ...(c.deductibleAmount.valid ? [] : ['franquia válida']),
      ...(c.startDate.valid ? [] : ['início da vigência']),
      ...(c.endDate.valid ? [] : ['fim da vigência']),
      ...(this.form.hasError('insuranceDateRange') ? ['fim da vigência depois do início'] : []),
    ];
  });
  /** As parcelas geradas não acompanham o prêmio: quem muda um precisa conferir as outras. */
  protected readonly notes = computed<FormNote[]>(() => {
    const count = this.installmentCount();
    if (!count) return [];
    const text =
      count === 1
        ? 'A parcela não muda sozinha. Confira depois de salvar.'
        : `As ${count} parcelas não mudam sozinhas. Confira depois de salvar.`;
    return [{ label: 'Se mudar o prêmio', text }];
  });
  protected readonly ready = computed<FormNote>(() => ({ label: 'Prêmio', text: this.premiumText() }));

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.insuranceId.set(id);
    this.load();
  }

  protected load(): void {
    const id = this.insuranceId();
    if (!id) return;
    this.loading.set(true);
    this.loadError.set(null);
    this.error.set(null);
    this.insurancesService.getOne(id).subscribe({
      next: (i) => {
        this.saved.set(i);
        this.vehicleId.set(i.vehicleId);
        this.readOnly.set(i.status === 'CANCELLED' || i.status === 'EXPIRED');
        this.form.patchValue({
          insurer: i.insurer,
          policyNumber: i.policyNumber,
          coverageType: i.coverageType,
          premiumAmount: formatPtBrMoney(i.premiumAmount),
          deductibleAmount: toReais(i.deductibleAmount),
          startDate: i.startDate,
          endDate: i.endDate,
          paymentMethod: i.paymentMethod ?? '',
          notes: i.notes ?? '',
        });
        if (this.readOnly()) {
          this.form.disable();
          this.error.set('Apólices canceladas ou expiradas não podem ser editadas.');
        }
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.loadError.set(this.apiErrors.messageFor(err, 'Apólice não encontrada.'));
        this.loading.set(false);
      },
    });
  }

  protected submit(): void {
    if (this.saving() || this.readOnly()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Verifique os campos destacados e tente novamente.');
      return;
    }
    const id = this.insuranceId();
    const vehicleId = this.vehicleId();
    if (!id || !vehicleId) return;

    this.saving.set(true);
    this.error.set(null);
    clearServerErrors(this.form);

    const raw = this.form.getRawValue();
    const payload: UpdateInsuranceRequest = {
      insurer: raw.insurer.trim(),
      policyNumber: raw.policyNumber.trim(),
      coverageType: raw.coverageType as InsuranceCoverage,
      premiumAmount: ptBrMoneyCents(raw.premiumAmount) ?? 0,
      deductibleAmount: raw.deductibleAmount != null ? toCents(Number(raw.deductibleAmount)) : null,
      startDate: raw.startDate,
      endDate: raw.endDate,
      // `''` (opção "Não informada") vira null — o backend aceita null, mas
      // recusa string vazia por não pertencer ao enum.
      paymentMethod: raw.paymentMethod || null,
      notes: raw.notes?.trim() || null,
    };

    this.insurancesService.update(vehicleId, id, payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.notifications.success('Apólice atualizada.');
        this.router.navigate(['/seguros', id]);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        const { formMessage } = this.apiErrors.handleForm(
          err,
          this.form,
          'Não foi possível salvar a apólice.',
        );
        this.error.set(formMessage);
      },
    });
  }

  protected cancel(): void {
    const id = this.insuranceId();
    this.router.navigate(id ? ['/seguros', id] : ['/seguros']);
  }
}

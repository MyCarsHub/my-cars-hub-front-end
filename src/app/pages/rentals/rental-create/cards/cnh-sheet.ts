import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { BottomSheet } from '../../../../components/core/bottom-sheet/bottom-sheet';
import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { FieldControl, FormField } from '../../../../components/form-field/form-field';
import { ApiErrorService } from '../../../../services/api-error.service';
import { DriverService } from '../../../../services/driver.service';
import { DriverResponse, LicenseCategory } from '../../../../types/driver.types';

/** The categories of the driver form (same list, same order). */
const CATEGORIES: readonly LicenseCategory[] = ['A', 'B', 'C', 'D', 'E', 'AB', 'AC', 'AD', 'AE'];
const INPUT =
  'w-full min-h-12 bg-surface-muted border rounded-field px-4 py-3 text-base text-fg-body ' +
  'focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors';

/**
 * "CNH de <motorista>" (prancha OnbPreflight, 15/12): the before-start card's "Resolver" opens
 * this sheet on the rental itself (bottom sheet on the phone, centred dialog on the computer).
 * The three CNH fields of the driver form, with its rules (11 letters or digits, category and
 * expiry required), saved by the same `PUT /drivers/:id`. The PUT keeps every omitted field
 * (RG, address, contacts), so only name, contact and status travel with the CNH, read fresh
 * from `GET /drivers/:id`. On success `saved` carries the driver and the sheet closes.
 */
@Component({
  selector: 'app-rc-cnh-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, ReactiveFormsModule, FormField, FieldControl, AlertBanner],
  template: `
    <app-bottom-sheet
      #sheet
      [title]="'CNH de ' + name()"
      subtitle="Salva no cadastro do motorista e volta para o aluguel."
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <form [formGroup]="form" (ngSubmit)="save()" class="flex flex-col gap-4" novalidate data-testid="cnh-sheet">
        @if (error(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        @if (loadFailed()) {
          <button type="button" (click)="load()" data-testid="cnh-retry"
            class="min-h-11 self-start rounded-button px-4 text-base font-semibold text-primary-700 dark:text-primary-400 hover:bg-surface-muted">
            Tentar de novo
          </button>
        }
        <app-form-field label="Número da CNH" controlId="rc-cnh-number" [required]="true"
          [control]="form.controls.licenseNumber" [messages]="numberMessages">
          <input appFieldControl type="text" maxlength="11" autocapitalize="characters" autocomplete="off"
            spellcheck="false" placeholder="Ex: A1B2C3D4E5F" [value]="form.controls.licenseNumber.value"
            (input)="onNumber($event)" [class]="inputClass + ' tracking-wider'" data-testid="cnh-number" />
        </app-form-field>
        <div class="grid grid-cols-2 gap-3">
          <app-form-field label="Categoria" controlId="rc-cnh-category" [required]="true"
            [control]="form.controls.licenseCategory" [messages]="requiredMessages">
            <select appFieldControl formControlName="licenseCategory" [class]="inputClass" data-testid="cnh-category">
              <option value="">—</option>
              @for (c of categories; track c) {
                <option [value]="c">{{ c }}</option>
              }
            </select>
          </app-form-field>
          <app-form-field label="Vencimento" controlId="rc-cnh-expiry" [required]="true"
            [control]="form.controls.licenseExpiry" [messages]="requiredMessages">
            <input appFieldControl type="date" formControlName="licenseExpiry" [class]="inputClass" data-testid="cnh-expiry" />
          </app-form-field>
        </div>
      </form>
      <div sheetFooter class="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end">
        <button type="button" (click)="cancel()" data-testid="cnh-cancel"
          class="min-h-12 w-full lg:w-auto rounded-button px-5 text-base font-semibold text-fg-muted hover:bg-surface-muted">
          Cancelar
        </button>
        <button type="button" (click)="save()" [disabled]="saving() || loading() || loadFailed()" data-testid="cnh-save"
          class="min-h-12 w-full lg:w-auto rounded-button bg-primary-500 px-6 text-base font-semibold text-white
                 hover:bg-primary-600 disabled:opacity-60 disabled:cursor-not-allowed">
          {{ saving() ? 'Salvando…' : 'Salvar CNH' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class RcCnhSheet implements OnInit {
  private readonly drivers = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet = viewChild<BottomSheet>('sheet');

  readonly driverId = input.required<string>();
  readonly name = input.required<string>();

  readonly saved = output<DriverResponse>();
  readonly closed = output<void>();

  protected readonly categories = CATEGORIES;
  protected readonly inputClass = INPUT;
  protected readonly numberMessages = {
    required: 'Informe o número da CNH.',
    pattern: 'A CNH tem 11 letras ou números.',
  };
  protected readonly requiredMessages = { required: 'Campo obrigatório.' };
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** `GET /drivers/:id` failed: "Salvar CNH" stays off until "Tentar de novo" loads the driver. */
  protected readonly loadFailed = signal(false);
  private driver: DriverResponse | null = null;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    licenseNumber: ['', [Validators.required, Validators.pattern(/^[A-Z0-9]{11}$/)]],
    licenseCategory: ['' as LicenseCategory | '', [Validators.required]],
    licenseExpiry: ['', [Validators.required]],
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    this.drivers
      .getOne(this.driverId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.driver = d;
          this.form.patchValue({
            licenseNumber: d.licenseNumber ?? '',
            licenseCategory: d.licenseCategory ?? '',
            licenseExpiry: d.licenseExpiry ?? '',
          });
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.loadFailed.set(true);
          this.error.set('Não foi possível carregar o motorista.');
        },
      });
  }

  protected onNumber(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 11);
    (event.target as HTMLInputElement).value = raw;
    this.form.controls.licenseNumber.setValue(raw);
    this.form.controls.licenseNumber.markAsTouched();
  }

  protected cancel(): void {
    this.sheet()?.requestClose();
  }

  protected save(): void {
    const d = this.driver;
    if (this.saving() || !d) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.drivers
      .update(d.id, {
        name: d.name,
        contact: d.contact,
        status: d.status,
        licenseNumber: v.licenseNumber,
        licenseCategory: v.licenseCategory || null,
        licenseExpiry: v.licenseExpiry,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.saved.emit(res);
          this.sheet()?.requestClose(true);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const { formMessage } = this.apiErrors.handleForm(err, this.form, 'Não foi possível salvar a CNH.');
          this.error.set(formMessage);
        },
      });
  }
}

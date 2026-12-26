import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BackLink } from '../../../components/core/back-link/back-link';
import { Button } from '../../../components/core/button/button';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { DateField } from '../../../components/core/date-field/date-field';
import { FormBoard } from '../../../components/core/form-board/form-board';
import { FormLoading } from '../../../components/core/form-board/form-loading';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { clearServerErrors, parseApiError, serverErrorOf } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import { lostAnswer } from '../../../services/lost-answer';
import { NotificationService } from '../../../services/notification.service';
import type { DriverFine } from '../../../types/driver-fine.types';
import { applyPtBrMoneyMaskToControl } from '../../../utils/ptbr-money-mask';
import { FINE_SEVERITY_FILTER_OPTIONS, FINE_STATUS_FILTER_OPTIONS } from '../../../utils/status-maps';
import { ptBrMoneyCents } from '../../../utils/validators/ptbr-money.validator';
import { brl, plural } from '../../driver-finance/driver-finance.calc';
import { DRIVER_FINANCE_TODAY } from '../../driver-finance/driver-finance.source';
import { missingOf, ownFineBody, ownFineForm } from './own-fine-form';
import { withDiscount } from './own-fines.model';

const LIST = '/minhas-multas';
type DateKey = 'day' | 'dueDate' | 'paidDate';

/** A fine written by hand (free for everyone), new or being edited. */
@Component({
  selector: 'app-own-fine-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BackLink,
    Button,
    ConfirmDialog,
    DateField,
    DefaultPageLayout,
    FieldBox,
    FieldControl,
    FormBoard,
    FormField,
    FormLoading,
    LoadFailed,
    PageCard,
    ReactiveFormsModule,
    RouterLink,
  ],
  host: { class: 'block' },
  templateUrl: './own-fine-form-page.html',
})
export class OwnFineFormPage {
  private readonly api = inject(DriverFinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly today = inject(DRIVER_FINANCE_TODAY)();
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly severities = FINE_SEVERITY_FILTER_OPTIONS.filter((o) => o.value !== '');
  /** A cancelled fine is not paid: the list and the sheet do not offer it either (`canPay`). */
  protected readonly statuses = computed(() => {
    const cancelled = this.before()?.status === 'CANCELED';
    return FINE_STATUS_FILTER_OPTIONS.filter((o) => o.value !== '' && !(cancelled && o.value === 'PAID'));
  });
  protected readonly control =
    'w-full min-h-12 rounded-field border bg-[var(--field-fill,var(--color-surface))] px-4 text-base text-fg ' +
    'placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-primary-400';

  protected readonly state = signal<'loading' | 'error' | 'ready'>(this.id ? 'loading' : 'ready');
  protected readonly unread = signal('');
  protected readonly saving = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly needsCar = signal(false);
  protected readonly repeated = signal(false);
  protected readonly form = signal(ownFineForm(this.today));
  private readonly before = signal<DriverFine | null>(null);

  private readonly event = toSignal(toObservable(this.form).pipe(switchMap((form) => form.events)));
  protected readonly value = computed(() => {
    this.event();
    return this.form().getRawValue();
  });
  protected readonly missing = computed(() => {
    this.event();
    return missingOf(this.form());
  });
  protected readonly summary = computed(() => {
    const { amount, severity, dueDate, status } = this.value();
    const cents = ptBrMoneyCents(amount) ?? 0;
    const meta = this.severities.find((o) => o.value === severity);
    return {
      amount: brl(cents),
      text: meta ? `${meta.label}, ${plural(meta.defaultPoints, 'ponto', 'pontos')}` : 'Escolha a gravidade',
      discount:
        cents && dueDate >= this.today && status === 'PENDING'
          ? `Até o vencimento, ${brl(withDiscount(cents))}.`
          : null,
    };
  });

  constructor() {
    if (this.id) this.load();
  }

  protected load(): void {
    if (!this.id) return;
    this.state.set('loading');
    this.api
      .get(this.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fine) => {
          // What a lookup brought is not written by hand: only the list can mark it as paid.
          if (!fine.editable) return this.leave();
          this.before.set(fine);
          this.form.set(ownFineForm(this.today, fine));
          this.state.set('ready');
        },
        error: (err: unknown) => {
          this.unread.set(this.apiErrors.messageFor(err, 'Não foi possível abrir a multa.'));
          this.state.set('error');
        },
      });
  }

  protected dateError(key: DateKey): string | null {
    this.event();
    const control = this.form().controls[key];
    if (key === 'day' && control.touched && !control.value) return 'Informe o dia.';
    return serverErrorOf(control);
  }

  protected setDate(key: DateKey, value: string): void {
    this.form().controls[key].setValue(value);
  }

  protected typedAmount(event: Event): void {
    applyPtBrMoneyMaskToControl(event, this.form().controls.amount);
  }

  protected save(confirmDuplicate = false): void {
    if (this.saving()) return;
    const form = this.form();
    clearServerErrors(form);
    this.failure.set(null);
    this.needsCar.set(false);
    const body = form.valid ? ownFineBody(form, this.before()) : null;
    if (!body) {
      form.markAllAsTouched();
      this.failure.set('Confira os campos marcados.');
      return;
    }
    this.saving.set(true);
    const request = this.id
      ? this.api.update(this.id, body)
      : this.api.create(confirmDuplicate ? { ...body, confirmDuplicate } : body);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.notifications.success(this.id ? 'Multa atualizada.' : 'Multa lançada.');
        this.leave();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.refused(err);
      },
    });
  }

  protected leave(): void {
    void this.router.navigateByUrl(LIST);
  }

  private refused(err: unknown): void {
    if (lostAnswer(err)) {
      this.apiErrors.claim(err);
      this.failure.set(
        'Ficamos sem resposta e não sabemos se a multa foi salva. Confira na lista antes de tentar de novo.',
      );
      return;
    }
    const { code } = parseApiError(err);
    if (code === 'FINE_DUPLICATE') {
      this.apiErrors.claim(err);
      this.repeated.set(true);
      return;
    }
    const { formMessage } = this.apiErrors.handleForm(
      err,
      this.form(),
      'Não deu para salvar a multa agora. Tente de novo.',
    );
    this.failure.set(formMessage ?? 'Confira os campos marcados.');
    this.needsCar.set(code === 'OWN_CAR_REQUIRED');
  }
}

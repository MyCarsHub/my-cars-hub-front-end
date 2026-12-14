import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverService } from '../../../services/driver.service';
import { FinesService } from '../../../services/fines.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnersService } from '../../../services/owners.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { ExpensePaidBy } from '../../../types/expense-paid-by.types';
import { DecideFineResponsibilityRequest, Fine } from '../../../types/fine.types';
import {
  addDaysIso,
  adjustmentAmountValidator,
  brDate,
  dueWindowValidator,
  lastAdjustmentDueDate,
} from '../../../utils/adjustments-view';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPersonName } from '../../../utils/display-format';
import { brlFromCents, rentalPeriodLabel, shortDate } from '../../../utils/fine-display';
import { applyPtBrMoneyMaskToControl } from '../../../utils/ptbr-money-mask';
import { formatPtBrMoney } from '../../../utils/ptbr-number';
import { ptBrMoneyCents } from '../../../utils/validators/ptbr-money.validator';
import {
  FINE_CHARGE_DEFAULT_DUE_DAYS,
  FineResponsibilitySubject,
  fineDriverId,
  firstName,
  responsibilitySavedMessage,
} from './fine-responsibility';

type Step = 'pick' | 'charge';

/** Trocar para Locadora ou Proprietário com uma cobrança viva: FEAT-0657 recusa. */
export const LIVE_CHARGE_MESSAGE =
  'Já existe uma cobrança ativa para esta multa. Cancele em Ajustes antes de mudar.';

/**
 * A recusa da cobrança viva. Hoje o back-end a devolve como 400 no campo `paidBy`
 * (`InvalidDataException`); um 409 futuro é tratado igual.
 */
function isLiveChargeConflict(err: unknown): boolean {
  const parsed = parseApiError(err);
  if (parsed.status === 409) return true;
  const field = parsed.fieldErrors['paidBy'] ?? '';
  return parsed.status === 400 && /cobran/i.test(field);
}

interface PickOption {
  readonly value: ExpensePaidBy;
  readonly label: string;
  readonly detail: string;
}

/**
 * FEAT-0658 — "Quem vai assumir esta multa?" e "Gerar cobrança para o motorista?" (canvas
 * telas 25 a 29), uma folha com dois passos: folha de baixo no celular, janela no computador.
 *
 * - Locadora ou Proprietário salvam na hora (`PUT /fines/{id}/responsibility`).
 * - Motorista com aluguel na data segue para a cobrança: valor preenchido com o da multa e
 *   editável, vencimento, só Pix. "Agora não" salva Motorista sem cobrança.
 * - `start="charge"` abre direto na cobrança (a linha "Cobrar do motorista" do detalhe).
 *
 * Proprietário só aparece quando o carro tem proprietário cadastrado (`ownerId` do veículo, V188):
 * o back-end recusa OWNER sem ele. Um envio por vez: `saving` trava os botões, o Esc e o fundo.
 */
@Component({
  selector: 'app-fine-responsibility-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, ReactiveFormsModule, AlertBanner, FormField, FieldControl],
  template: `
    <app-bottom-sheet
      [title]="step() === 'pick' ? 'Quem vai assumir esta multa?' : 'Gerar cobrança para o motorista?'"
      [subtitle]="step() === 'pick' ? pickSubtitle() : chargeSubtitle()"
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      @if (step() === 'pick') {
        <div class="flex flex-col gap-3" role="group" aria-label="Quem assume" data-responsibility-options>
          @for (opt of options(); track opt.value) {
            <button
              type="button"
              [attr.data-option]="opt.value"
              [attr.aria-pressed]="choice() === opt.value"
              [disabled]="saving()"
              (click)="choice.set(opt.value)"
              class="flex w-full min-h-[50px] items-center gap-3 rounded-xl border px-4 py-3 text-left text-base
                     bg-surface-muted text-fg-body transition-colors
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [class]="choice() === opt.value
                ? 'border-primary-500 ring-1 ring-primary-500'
                : 'border-edge-field'"
            >
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-full border-2"
                [class]="choice() === opt.value ? 'border-primary-500' : 'border-edge-field'"
                aria-hidden="true"
              >
                @if (choice() === opt.value) {
                  <span class="size-2.5 rounded-full bg-primary-500"></span>
                }
              </span>
              <span class="min-w-0">
                <b class="block font-semibold text-fg">{{ opt.label }}</b>
                <small class="mt-0.5 block text-sm text-fg-subtle">{{ opt.detail }}</small>
              </span>
            </button>
          }
        </div>
      } @else {
        <form class="flex flex-col gap-4" [formGroup]="form" (ngSubmit)="submitCharge()" id="fine-charge-form">
          <app-form-field
            label="Valor (R$)"
            controlId="fine-charge-amount"
            [required]="true"
            hint="Valor da multa. Pode mudar."
            [control]="form.controls.amountReais"
            [messages]="amountMessages"
          >
            <!-- type="text": type="number" recusa a vírgula do teclado pt-BR e impede a máscara. -->
            <input
              appFieldControl
              type="text"
              inputmode="decimal"
              autocomplete="off"
              formControlName="amountReais"
              (input)="onMoneyInput($event)"
              class="w-full bg-surface-muted border rounded-xl px-4 py-3 text-base text-fg-body tabular-nums
                     focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors"
            />
          </app-form-field>

          <app-form-field
            label="Vencimento"
            controlId="fine-charge-due"
            [required]="true"
            [hint]="dueHint"
            [control]="form.controls.dueDate"
            [messages]="dueMessages"
          >
            <input
              appFieldControl
              type="date"
              [attr.min]="minDate"
              [attr.max]="maxDate"
              formControlName="dueDate"
              class="w-full bg-surface-muted border rounded-xl px-4 py-3 text-base text-fg-body
                     focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors"
            />
          </app-form-field>

          <!-- Só Pix por enquanto (sugestão 2 aprovada em 14/12): mostrado, sem escolha. -->
          <div class="flex flex-col gap-1.5" data-charge-method>
            <span class="text-sm font-medium text-fg-soft">Forma de pagamento</span>
            <div class="flex min-h-[50px] items-center gap-3 rounded-xl border border-primary-500 ring-1 ring-primary-500 bg-surface-muted px-4 py-3">
              <span class="flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-primary-500" aria-hidden="true">
                <span class="size-2.5 rounded-full bg-primary-500"></span>
              </span>
              <span>
                <b class="block text-base font-semibold text-fg">Pix</b>
                <small class="mt-0.5 block text-sm text-fg-subtle">QR Code e copia e cola</small>
              </span>
            </div>
          </div>
        </form>
      }

      @if (error(); as message) {
        <app-alert-banner class="mt-4 block" variant="error" [message]="message" />
      }

      <div sheetFooter class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2">
        @if (step() === 'pick') {
          <button type="button" data-action="cancel" [disabled]="saving()" (click)="close()" [class]="secondaryBtn">
            Cancelar
          </button>
          <button
            type="button"
            data-action="confirm-pick"
            [disabled]="!choice() || saving()"
            (click)="confirmPick()"
            [class]="primaryBtn"
          >
            {{ saving() ? 'Salvando…' : pickButton() }}
          </button>
        } @else {
          @if (start() === 'pick') {
            <button type="button" data-action="back" [disabled]="saving()" (click)="backToPick()" [class]="secondaryBtn">
              Voltar
            </button>
          }
          <button type="button" data-action="skip-charge" [disabled]="saving()" (click)="skipCharge()" [class]="secondaryBtn">
            Agora não
          </button>
          <button
            type="submit"
            form="fine-charge-form"
            data-action="confirm-charge"
            [disabled]="saving()"
            [class]="primaryBtn"
          >
            {{ saving() ? 'Gerando…' : chargeButton() }}
          </button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineResponsibilitySheet implements OnInit {
  private readonly finesService = inject(FinesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly ownersService = inject(OwnersService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly fine = input.required<FineResponsibilitySubject>();
  /** Nome do motorista, quando quem abre já sabe (poupa uma ida ao servidor). */
  readonly driverName = input<string | null>(null);
  readonly start = input<Step>('pick');

  readonly decided = output<Fine>();
  readonly closed = output<void>();

  private readonly sheet = viewChild(BottomSheet);

  protected readonly primaryBtn =
    'w-full lg:w-auto min-h-12 px-5 rounded-xl text-base font-semibold bg-primary-500 text-white ' +
    'hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2';
  protected readonly secondaryBtn =
    'w-full lg:w-auto min-h-12 px-5 rounded-xl text-base font-semibold text-fg-soft bg-surface ' +
    'border border-edge hover:bg-surface-muted disabled:opacity-50 ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

  protected readonly step = signal<Step>('pick');
  protected readonly choice = signal<ExpensePaidBy | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Proprietário cadastrado no carro; `null` = sem proprietário (a opção some). */
  private readonly ownerId = signal<string | null>(null);
  private readonly ownerName = signal<string | null>(null);
  private readonly loadedDriverName = signal<string | null>(null);

  protected readonly minDate = todayInBusinessTz();
  protected readonly maxDate = lastAdjustmentDueDate(this.minDate);
  protected readonly dueHint = `De hoje até ${brDate(this.maxDate)}.`;
  protected readonly amountMessages = {
    required: 'Informe um valor maior que zero.',
    min: 'Informe um valor maior que zero.',
    max: 'O valor máximo de uma cobrança é R$ 100.000,00.',
    moneyFormat: 'Informe um valor válido (ex.: 130,16).',
  };
  protected readonly dueMessages = {
    required: 'Informe o vencimento.',
    dateFormat: 'Informe uma data válida.',
    minDate: 'O vencimento não pode ser antes de hoje.',
    maxDate: `O vencimento pode ir até ${brDate(this.maxDate)}.`,
  };

  /** TEXTO pt-BR no controle do valor (máscara de milhar); centavos no corpo. */
  protected readonly form = this.fb.nonNullable.group({
    amountReais: ['', [adjustmentAmountValidator()]],
    dueDate: [
      addDaysIso(this.minDate, FINE_CHARGE_DEFAULT_DUE_DAYS),
      [dueWindowValidator(this.minDate, this.maxDate)],
    ],
  });

  private readonly driverFullName = computed(() =>
    formatPersonName(this.driverName() ?? this.loadedDriverName() ?? ''),
  );

  protected readonly options = computed<readonly PickOption[]>(() => {
    const driver = this.driverFullName();
    const owner = formatPersonName(this.ownerName() ?? '');
    const list: PickOption[] = [
      { value: 'COMPANY', label: 'Locadora', detail: 'A empresa paga. Entra nas despesas do carro.' },
    ];
    if (this.ownerId()) {
      list.push({
        value: 'OWNER',
        label: 'Proprietário',
        detail: owner ? `${owner}, proprietário do carro, paga.` : 'O proprietário do carro paga.',
      });
    }
    list.push({
      value: 'DRIVER',
      label: 'Motorista',
      detail: this.canCharge()
        ? `${driver || 'O motorista'} paga. Na próxima etapa você gera a cobrança.`
        : `${driver || 'O motorista'} paga.`,
    });
    return list;
  });

  /** A cobrança só existe com aluguel na data: o back-end liga o ajuste a ele. */
  private readonly canCharge = computed(() => !!this.fine().rental);

  protected readonly pickButton = computed(() =>
    this.choice() === 'DRIVER' && this.canCharge() ? 'Continuar' : 'Salvar',
  );

  protected readonly pickSubtitle = computed(() => {
    const f = this.fine();
    const head = `${f.description} · ${shortDate(f.infractionDate)} · ${brlFromCents(f.amountCents)}.`;
    if (!f.rental) return head;
    const who = firstName(this.driverFullName()) || 'O motorista';
    return `${head} ${who} estava com o carro (aluguel de ${rentalPeriodLabel(f.rental)}).`;
  });

  protected readonly chargeSubtitle = computed(
    () =>
      `Cobrança avulsa para ${this.driverFullName() || 'o motorista'} na sua conta Asaas. ` +
      'Fica fora das parcelas do aluguel.',
  );

  private readonly amountText = signal('');
  protected readonly chargeButton = computed(() => {
    const cents = ptBrMoneyCents(this.amountText());
    return cents && cents > 0 ? `Gerar cobrança de R$ ${formatPtBrMoney(cents)}` : 'Gerar cobrança';
  });

  ngOnInit(): void {
    const f = this.fine();
    this.step.set(this.start());
    if (this.start() === 'charge') this.choice.set('DRIVER');
    const amount = formatPtBrMoney(f.amountCents);
    this.form.controls.amountReais.setValue(amount);
    this.amountText.set(amount);
    this.form.controls.amountReais.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((v) => this.amountText.set(v));
    this.loadOwner(f.vehicleId);
    const driverId = fineDriverId(f);
    if (driverId && !this.driverName()) this.loadDriver(driverId);
  }

  private loadOwner(vehicleId: string): void {
    this.vehiclesService.getOne(vehicleId).subscribe({
      next: (v) => {
        const ownerId = v.ownerId ?? null;
        this.ownerId.set(ownerId);
        if (ownerId) {
          this.ownersService.get(ownerId).subscribe({
            next: (d) => this.ownerName.set(d.owner.fullName),
            error: () => this.ownerName.set(null),
          });
        }
      },
      // Sem o carro não dá para provar que há proprietário: a opção fica de fora.
      error: () => this.ownerId.set(null),
    });
  }

  private loadDriver(id: string): void {
    this.driverService.getOne(id).subscribe({
      next: (d) => this.loadedDriverName.set(d.name),
      error: () => this.loadedDriverName.set(null),
    });
  }

  protected onMoneyInput(event: Event): void {
    applyPtBrMoneyMaskToControl(event, this.form.controls.amountReais);
  }

  protected close(): void {
    if (this.saving()) return;
    this.sheet()?.requestClose();
  }

  protected confirmPick(): void {
    const choice = this.choice();
    if (!choice || this.saving()) return;
    if (choice === 'DRIVER' && this.canCharge()) {
      this.error.set(null);
      this.step.set('charge');
      return;
    }
    this.send({ paidBy: choice });
  }

  /** Do passo da cobrança de volta à escolha, sem perder o valor digitado. */
  protected backToPick(): void {
    if (this.saving()) return;
    this.error.set(null);
    this.step.set('pick');
  }

  /** "Agora não": o motorista assume, sem cobrança. Vindo da linha "Cobrar", só fecha. */
  protected skipCharge(): void {
    if (this.saving()) return;
    if (this.start() === 'charge') {
      this.close();
      return;
    }
    this.send({ paidBy: 'DRIVER' });
  }

  protected submitCharge(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    this.send({
      paidBy: 'DRIVER',
      charge: { amountCents: ptBrMoneyCents(raw.amountReais) ?? 0, dueDate: raw.dueDate },
    });
  }

  private send(payload: DecideFineResponsibilityRequest): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.finesService.decideResponsibility(this.fine().id, payload).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.notifications.success(responsibilitySavedMessage(payload.paidBy, !!payload.charge));
        this.decided.emit(updated);
        this.sheet()?.requestClose(true);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        // A folha fica aberta: a mensagem mora nela, à vista.
        this.error.set(
          isLiveChargeConflict(err)
            ? LIVE_CHARGE_MESSAGE
            : this.apiErrors.messageFor(err, 'Não foi possível salvar. Tente novamente.'),
        );
      },
    });
  }
}

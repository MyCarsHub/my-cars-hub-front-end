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
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { Button } from '../../../components/core/button/button';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { FieldBox } from '../../../components/form-field/field-box';
import { DateField } from '../../../components/core/date-field/date-field';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { OptionGroup } from '../../../components/option-group/option-group';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverService } from '../../../services/driver.service';
import { FinesService } from '../../../services/fines.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { OwnersService } from '../../../services/owners.service';
import { UiNext } from '../../../services/ui-next.service';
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
import { applyPtBrMoneyMaskToControl } from '../../../utils/ptbr-money-mask';
import { formatPtBrMoney } from '../../../utils/ptbr-number';
import { ptBrMoneyCents } from '../../../utils/validators/ptbr-money.validator';
import {
  FINE_CHARGE_DEFAULT_DUE_DAYS,
  FineResponsibilitySubject,
  fineDriverId,
  isChargeIssuing,
  responsibilitySavedMessage,
  responsibilityWasSaved,
} from './fine-responsibility';
import { RecordWrites, isAnswerLost } from '../../../services/record-write';
import { fineName } from '../fine-write';
import { RentalVisit } from '../../../services/rental-visit';
import { FineSubject } from '../detail/fine-subject';

type Start = 'pick' | 'charge';

/** Trocar para Locadora ou Proprietário com uma cobrança viva: FEAT-0657 recusa. */
export const LIVE_CHARGE_MESSAGE =
  'Já existe uma cobrança ativa para esta multa. Cancele em Ajustes antes de mudar.';

/**
 * Só a recusa da cobrança viva: outro valor ou vencimento (`charge`), ou mudar quem paga com ela de
 * pé (`driverCharge`; antes, 400 em `paidBy`). `driverCharge` também recusa quando outra pessoa
 * mudou a multa, sem código próprio, e aí vale a frase do servidor, como em qualquer outro 409.
 */
function isLiveChargeConflict(err: unknown): boolean {
  const { status, code, fieldErrors } = parseApiError(err);
  if (code === 'FINE_CANCELED') return false;
  if (status === 409 && fieldErrors['charge']) return true;
  if (status === 409) return /cancele/i.test(fieldErrors['driverCharge'] ?? fieldErrors['paidBy'] ?? '');
  return status === 400 && /cobran/i.test(fieldErrors['paidBy'] ?? '');
}

interface PickOption {
  readonly value: ExpensePaidBy;
  readonly label: string;
  readonly detail: string;
}

/**
 * FEAT-0658 — "Quem paga esta multa?" (canvas "Multas: redesenho (15/12)", MultRedQuemPaga):
 * uma folha só, de baixo no celular, janela no computador.
 *
 * - Locadora ou Proprietário salvam com "Salvar" (`PUT /fines/{id}/responsibility`).
 * - Motorista com aluguel na data abre a cobrança no MESMO modal: valor da multa (editável),
 *   vencimento, só Pix. "Só registrar" salva Motorista sem cobrança; "Gerar cobrança" cobra.
 * - `start="charge"` abre direto na cobrança (o Próximo passo "Cobrar do motorista").
 *
 * Proprietário só aparece quando o carro tem proprietário cadastrado (`ownerId` do veículo, V188):
 * o back-end recusa OWNER sem ele. Um envio por vez: `saving` trava os botões, o Esc e o fundo.
 */
@Component({
  selector: 'app-fine-responsibility-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, ReactiveFormsModule, AlertBanner, BannerInView, Button, FieldBox, DateField, OptionGroup, FormField, FieldControl, FineSubject, NgTemplateOutlet],
  template: `
    <app-bottom-sheet
      [title]="step() === 'charge' ? 'Gerar cobrança para o motorista?' : 'Quem paga esta multa?'"
      [subtitle]="step() === 'charge' ? chargeSubtitle() : ''"
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <div class="flex flex-col gap-4">
        <app-fine-subject
          [plate]="plate()"
          [description]="fine().description"
          [amountCents]="fine().amountCents"
          [infractionDate]="fine().infractionDate"
          [driverName]="driverFullName()"
          [hadCar]="!!fine().rental"
        />

        @if (step() === 'pick') {
          @if (next()) {
            <app-option-group ariaLabel="Quem paga" testId="payer" data-responsibility-options [options]="choices()"
              [value]="choice() ? [choice()!] : []" (valueChange)="choose($event)" />
            @if (showCharge()) {
              <ng-container [ngTemplateOutlet]="chargeForm" />
            }
          } @else {
          <div class="flex flex-col gap-2" role="group" aria-label="Quem paga" data-responsibility-options>
            @for (opt of options(); track opt.value) {
              <button
                type="button"
                [attr.data-option]="opt.value"
                [attr.aria-pressed]="choice() === opt.value"
                [disabled]="saving()"
                (click)="choice.set(opt.value)"
                class="press press-soft flex w-full min-h-[50px] items-center gap-3 rounded-xl border px-4 py-3 text-left text-base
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
              @if (opt.value === 'DRIVER' && showCharge()) {
                <ng-container [ngTemplateOutlet]="chargeForm" />
              }
            }
          </div>
          }
        } @else {
          <ng-container [ngTemplateOutlet]="chargeForm" />
        }
      </div>

      <ng-template #chargeForm>
        <form class="charge-in flex flex-col gap-4 lg:pl-8 next:lg:pl-0" [formGroup]="form" (ngSubmit)="submitCharge()" id="fine-charge-form" data-charge-form>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <app-form-field
              [label]="next() ? 'Valor' : 'Valor (R$)'"
              controlId="fine-charge-amount"
              [required]="true"
              hint="Veio da multa. Pode mudar."
              [control]="form.controls.amountReais"
              [messages]="amountMessages"
            >
              <!-- type="text": type="number" recusa a vírgula do teclado pt-BR e impede a máscara. -->
              <app-field-box [prefix]="next() ? 'R$' : ''">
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
              </app-field-box>
            </app-form-field>

            @if (next()) {
              <app-date-field label="Vencimento" controlId="fine-charge-due" [hint]="dueHint" [min]="minDate" [max]="maxDate" [message]="dueError()"
                [disabled]="saving()" [value]="form.controls.dueDate.value" (valueChange)="setDue($event)" (left)="form.controls.dueDate.markAsTouched()" />
            } @else {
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
            }
          </div>

          <!-- Só Pix por enquanto (sugestão 2 aprovada em 14/12): mostrado, sem escolha. -->
          <div class="flex flex-col gap-1.5" data-charge-method>
            <span class="text-sm font-medium text-fg-soft">Forma</span>
            <span class="inline-flex self-start min-h-11 items-center rounded-xl border border-primary-500 ring-1 ring-primary-500 next:rounded-field next:border-edge-field next:ring-0
                         bg-surface-muted px-4 text-base font-semibold text-fg">Pix</span>
            <small class="text-sm text-fg-subtle">Cobrança avulsa no Asaas da empresa, fora da parcela semanal.</small>
          </div>

          @if (nameMissing()) {
            <app-alert-banner variant="warning" message="Não deu para ler quem é o motorista. A cobrança espera o nome aparecer.">
              <button type="button" data-action="retry-driver" (click)="loadDriver()"
                class="mt-1 flex min-h-11 items-center font-semibold underline underline-offset-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
                Tentar de novo
              </button>
            </app-alert-banner>
          }
        </form>
      </ng-template>

      @if (error(); as message) {
        <app-alert-banner appInView class="mt-4 block" variant="error" [message]="message">
          @if (unanswered()) {
            <button type="button" data-action="check" [disabled]="saving()" (click)="check()"
              class="mt-1 flex min-h-11 items-center font-semibold underline underline-offset-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-current">
              Conferir a multa
            </button>
          }
        </app-alert-banner>
      }

      <div sheetFooter class="flex flex-col-reverse lg:flex-row next:lg:flex-col-reverse lg:justify-end gap-2">
        @if (next()) {
          @if (showCharge()) {
            @if (step() === 'pick') {
              <button type="button" appButton="neutral" full data-action="skip-charge" [disabled]="saving()" (click)="skipCharge()">Só registrar</button>
            }
            <button type="submit" form="fine-charge-form" [appButton]="driverFullName() ? 'primary' : 'neutral'" full data-action="confirm-charge"
              [disabled]="!driverFullName()" [phase]="saving() ? 'busy' : 'idle'">{{ chargeButton() }}</button>
          } @else {
            <button type="button" full data-action="confirm-pick" [appButton]="choice() ? 'primary' : 'neutral'" [disabled]="!choice()"
              [phase]="saving() ? 'busy' : 'idle'" (click)="confirmPick()">Salvar</button>
          }
        } @else {
        @if (showCharge()) {
          <button type="button" data-action="skip-charge" [disabled]="saving()" (click)="skipCharge()" [class]="secondaryBtn">
            {{ step() === 'charge' ? 'Agora não' : 'Só registrar' }}
          </button>
          <button
            type="submit"
            form="fine-charge-form"
            data-action="confirm-charge"
            [disabled]="saving() || !driverFullName()"
            [class]="primaryBtn"
          >
            {{ saving() ? 'Gerando…' : chargeButton() }}
          </button>
        } @else {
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
            {{ saving() ? 'Salvando…' : 'Salvar' }}
          </button>
        }
        }
      </div>
    </app-bottom-sheet>
  `,
  styles: `
    .charge-in { animation: charge-in 240ms cubic-bezier(0.32, 0.72, 0, 1) both; }
    @keyframes charge-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .charge-in { animation: none; } }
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
  private readonly visit = new RentalVisit();
  private readonly writes = new RecordWrites(this.visit);
  protected readonly next = inject(UiNext).on;

  readonly fine = input.required<FineResponsibilitySubject>();
  /** Nome do motorista, quando quem abre já sabe (poupa uma ida ao servidor). */
  readonly driverName = input<string | null>(null);
  readonly start = input<Start>('pick');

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

  protected readonly choice = signal<ExpensePaidBy | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Proprietário cadastrado no carro; `null` = sem proprietário (a opção some). */
  private readonly ownerId = signal<string | null>(null);
  private readonly ownerName = signal<string | null>(null);
  /** Placa do carro, para o bloco da multa no topo. */
  protected readonly plate = signal<string | null>(null);
  private readonly loadedDriverName = signal<string | null>(null);
  private readonly nameFailed = signal(false);
  protected readonly nameMissing = computed(() => this.nameFailed() && !this.driverFullName());
  /** O pedido que ficou sem resposta: "Conferir a multa" relê e diz se ele valeu. */
  protected readonly unanswered = signal<DecideFineResponsibilityRequest | null>(null);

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

  protected readonly driverFullName = computed(() =>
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
      detail: [
        `${driver || 'O motorista'} paga.`,
        this.canCharge() ? 'Você gera a cobrança aqui mesmo.' : '',
        this.canceled() ? 'Multa cancelada não gera cobrança.' : '',
      ].filter(Boolean).join(' '),
    });
    return list;
  });

  /** As mesmas opções, no formato da peça compartilhada. */
  protected readonly choices = computed(() =>
    this.options().map((o) => ({ value: o.value, label: o.label, hint: o.detail, disabled: this.saving() })),
  );

  protected choose(value: readonly string[]): void {
    this.choice.set(this.options().find((o) => o.value === value[0])?.value ?? null);
  }

  protected readonly canceled = computed(() => this.fine().status === 'CANCELED');
  /**
   * A cobrança só existe com aluguel na data (o back-end liga o ajuste a ele) e nunca numa multa
   * cancelada, em que quem paga ainda pode mudar.
   */
  protected readonly canCharge = computed(() => !!this.fine().rental && !this.canceled());
  /** Multa cancelada pedida para cobrar cai na escolha de quem paga, que diz o motivo. */
  protected readonly step = computed<Start>(() => (this.canceled() ? 'pick' : this.start()));

  /** Motorista escolhido com aluguel na data: a cobrança abre no mesmo modal (canvas MultRedQuemPaga b). */
  protected readonly showCharge = computed(
    () => this.step() === 'charge' || (this.choice() === 'DRIVER' && this.canCharge()),
  );

  protected readonly chargeSubtitle = computed(
    () =>
      `Cobrança avulsa para ${this.driverFullName() || 'o motorista'} na sua conta Asaas. ` +
      'Fica fora das parcelas do aluguel.',
  );

  private readonly amountText = signal('');
  protected readonly chargeButton = computed(() => {
    const cents = ptBrMoneyCents(this.amountText());
    return cents && cents > 0 ? `Gerar cobrança de R$${this.next() ? '\u00a0' : ' '}${formatPtBrMoney(cents)}` : 'Gerar cobrança';
  });

  ngOnInit(): void {
    const f = this.fine();
    if (this.start() === 'charge') this.choice.set('DRIVER');
    const amount = formatPtBrMoney(f.amountCents);
    this.form.controls.amountReais.setValue(amount);
    this.amountText.set(amount);
    this.form.controls.amountReais.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((v) => this.amountText.set(v));
    this.loadOwner(f.vehicleId);
    if (!this.driverName()) this.loadDriver();
  }

  private loadOwner(vehicleId: string): void {
    this.vehiclesService.getOne(vehicleId).subscribe({
      next: (v) => {
        this.plate.set(v.plate ?? null);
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

  /** Só se cobra uma pessoa com nome na tela: enquanto ele não vem, a cobrança fica travada. */
  protected loadDriver(): void {
    const id = fineDriverId(this.fine());
    if (!id) return this.nameFailed.set(true);
    this.nameFailed.set(false);
    this.driverService.getOne(id, ownedErrors()).subscribe({
      next: (d) => {
        this.loadedDriverName.set(d.name);
        this.nameFailed.set(!d.name);
      },
      error: () => this.nameFailed.set(true),
    });
  }

  protected onMoneyInput(event: Event): void {
    applyPtBrMoneyMaskToControl(event, this.form.controls.amountReais);
  }

  protected setDue(value: string): void {
    this.form.controls.dueDate.setValue(value);
    this.form.controls.dueDate.markAsTouched();
  }

  /** O motivo do vencimento recusado, com as mesmas frases do visual de hoje. */
  protected dueError(): string | null {
    const c = this.form.controls.dueDate;
    const key = c.touched ? Object.keys(c.errors ?? {})[0] : undefined;
    return key ? (this.dueMessages[key as keyof typeof this.dueMessages] ?? this.dueMessages.dateFormat) : null;
  }

  protected close(): void {
    if (this.saving()) return;
    this.sheet()?.requestClose();
  }

  protected confirmPick(): void {
    const choice = this.choice();
    if (!choice || this.saving()) return;
    this.send({ paidBy: choice });
  }

  /** "Só registrar": o motorista assume, sem cobrança. Aberta por "Cobrar do motorista", "Agora não" só fecha. */
  protected skipCharge(): void {
    if (this.saving()) return;
    if (this.step() === 'charge') {
      this.close();
      return;
    }
    this.send({ paidBy: 'DRIVER' });
  }

  protected submitCharge(): void {
    if (this.saving() || this.canceled() || !this.driverFullName()) return;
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
    this.unanswered.set(null);
    const words = {
      maybe: payload.charge ? 'A cobrança pode ter sido gerada.' : 'A escolha pode ter sido salva.',
      refused: 'Não foi possível salvar. Tente novamente.',
    };
    const sent$ = this.finesService.decideResponsibility(this.fine().id, payload);
    sent$.pipe(this.writes.answer(fineName(this.fine()), words)).subscribe({
      next: (updated) => this.done(updated, payload),
      error: (err: unknown) => {
        this.saving.set(false);
        // A folha fica aberta: a mensagem mora nela, à vista.
        const text = this.writes.failure(err, words, 'Confira antes de repetir.');
        this.error.set(isLiveChargeConflict(err) ? LIVE_CHARGE_MESSAGE : text);
        if (isAnswerLost(err)) this.unanswered.set(payload);
      },
    });
  }

  /** Salvo. `saving` fica até a folha sair: um segundo toque mandaria outra cobrança. */
  private done(updated: Fine, sent: DecideFineResponsibilityRequest): void {
    const issuing = isChargeIssuing(updated.driverCharge);
    this.notifications.success(responsibilitySavedMessage(sent.paidBy, !!sent.charge, issuing));
    this.decided.emit(updated);
    this.sheet()?.requestClose(true);
  }

  /** Relê a multa depois de uma resposta perdida: ou o pedido valeu, ou pode ser mandado de novo. */
  protected check(): void {
    const sent = this.unanswered();
    if (!sent || this.saving()) return;
    this.saving.set(true);
    this.finesService.getOne(this.fine().id, ownedErrors()).pipe(this.visit.whileOpen()).subscribe({
      next: (now) => {
        if (responsibilityWasSaved(now, sent)) return this.done(now, sent);
        this.saving.set(false);
        this.unanswered.set(null);
        const what = sent.charge ? 'A cobrança' : 'A escolha';
        this.error.set(`${what} ainda não aparece na multa. Pode tentar de novo.`);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.apiErrors.claim(err);
        this.error.set('Ainda não deu para conferir a multa. Tente conferir de novo.');
      },
    });
  }
}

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
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import { AdminVehicleBonusService } from '../../../services/admin-vehicle-bonus.service';
import type { AdminVehicleBonus } from '../../../types/admin-company.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { bonusUntilAdmin } from '../../../utils/vehicle-bonus';

/** Menor bônus aceito: um veículo. Tirar tudo é o botão "Tirar o bônus", não o zero. */
export const VEHICLE_BONUS_MIN = 1;
/** O mesmo teto do servidor (`company_vehicle_bonuses.quantity`, 1 a 500). */
export const VEHICLE_BONUS_MAX = 500;
/** Bônus sugerido ao abrir a folha sem bônus. */
const VEHICLE_BONUS_DEFAULT = 5;
/** O mesmo teto do servidor (`VehicleBonusRequestDto.MAX_REASON_LENGTH`). */
const REASON_MAX = 200;

const FIELD =
  'w-full min-h-12 rounded-xl border border-edge-field bg-surface px-3 text-base text-fg ' +
  'focus:outline-none focus:ring-2 focus:ring-primary-400';

/**
 * "Dar veículos bônus" / "Veículos bônus" (admin, 01/12/2026, pranchas `BonusAdmFolha` e
 * `BonusAdmMudar`): folha de baixo no celular, diálogo no computador (`app-bottom-sheet`).
 *
 * Quantidade em passo de − / + (mínimo 1), data de fim opcional (em branco vale até tirar),
 * motivo que vai para a auditoria e o resumo vivo do limite que a empresa fica. Com bônus já dado,
 * "Salvar" troca e "Tirar o bônus" apaga — com o aviso âmbar quando a frota já passa do plano.
 */
@Component({
  selector: 'app-vehicle-bonus-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner],
  template: `
    <app-bottom-sheet #sheet [title]="title()" [busy]="busy()" (closed)="closed.emit()">
      <form
        id="vehicle-bonus-form"
        class="flex flex-col gap-5"
        data-testid="vehicle-bonus-sheet"
        novalidate
        (submit)="$event.preventDefault(); submit()"
      >
        <p class="m-0 text-base text-fg-subtle" data-testid="bonus-sub">{{ subText() }}</p>

        <div class="flex flex-col gap-1.5">
          <span id="vb-qty-label" class="text-sm text-fg-muted">Quantos veículos a mais</span>
          <div class="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Menos um"
              data-testid="bonus-minus"
              class="press grid size-[52px] shrink-0 place-items-center rounded-xl border border-edge-field bg-surface text-2xl font-bold text-fg
                     disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [disabled]="quantity() <= min || busy()"
              (click)="step(-1)"
            >−</button>
            <input
              type="number"
              inputmode="numeric"
              aria-labelledby="vb-qty-label"
              data-testid="bonus-quantity"
              class="min-h-[52px] min-w-0 flex-1 rounded-xl border-2 bg-surface text-center text-[22px] font-bold tabular-nums text-fg
                     focus:outline-none focus:ring-2 focus:ring-primary-400"
              [class]="quantityError() ? 'border-rose-500' : 'border-primary-500'"
              [min]="min"
              [max]="max"
              [value]="quantityText()"
              [attr.aria-invalid]="quantityError() ? true : null"
              (input)="setQuantityText($any($event.target).value)"
            />
            <button
              type="button"
              aria-label="Mais um"
              data-testid="bonus-plus"
              class="press grid size-[52px] shrink-0 place-items-center rounded-xl border border-edge-field bg-surface text-2xl font-bold text-fg
                     disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [disabled]="quantity() >= max || busy()"
              (click)="step(1)"
            >+</button>
          </div>
          @if (quantityError(); as err) {
            <span class="text-xs text-rose-700 dark:text-rose-300" role="alert" data-testid="bonus-quantity-error">{{ err }}</span>
          }
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="vb-ends" class="text-sm text-fg-muted">Até quando (opcional)</label>
          <input
            id="vb-ends"
            type="date"
            data-testid="bonus-ends"
            [class]="field + (endsError() ? ' border-rose-500!' : '')"
            [min]="today()"
            [value]="endsAt()"
            [attr.aria-invalid]="endsError() ? true : null"
            aria-describedby="vb-ends-help"
            (input)="endsAt.set($any($event.target).value)"
          />
          <span id="vb-ends-help" class="text-xs" [class]="endsError() ? 'text-rose-700 dark:text-rose-300' : 'text-fg-subtle'">
            @if (endsError(); as err) {
              {{ err }}
            } @else if (!existing()) {
              Em branco, vale até você tirar. Quando acabar, os carros que ela já tem ficam; só não dá para cadastrar novos acima do plano.
            }
          </span>
          @if (endsAt()) {
            <button
              type="button"
              data-testid="bonus-ends-clear"
              class="self-start min-h-11 text-sm font-semibold text-primary-700 dark:text-primary-400 underline underline-offset-2
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded"
              (click)="endsAt.set('')"
            >Sem data, até você tirar</button>
          }
        </div>

        <label class="flex flex-col gap-1.5">
          <span class="text-sm text-fg-muted">Motivo (fica na auditoria)</span>
          <input
            type="text"
            data-testid="bonus-reason"
            autocomplete="off"
            [class]="field"
            [maxLength]="reasonMax"
            [value]="reason()"
            (input)="reason.set($any($event.target).value)"
          />
        </label>

        <div class="flex items-center justify-between gap-3 py-1" data-testid="bonus-summary" aria-live="polite">
          <span class="text-sm text-fg-subtle">Limite dela fica<br />{{ summaryLine() }}</span>
          @if (newLimit() !== null) {
            <b class="text-[26px] font-bold tabular-nums text-fg" data-testid="bonus-new-limit">{{ newLimit() }}</b>
          }
        </div>

        @if (removalWarning(); as warn) {
          <app-alert-banner variant="warning" [message]="warn" data-testid="bonus-remove-warning" />
        }

        @if (error(); as err) {
          <app-alert-banner variant="error" [message]="err" />
        }
      </form>

      <div sheetFooter class="flex flex-col gap-2 lg:flex-row-reverse lg:justify-start lg:gap-3">
        <button
          type="submit"
          form="vehicle-bonus-form"
          data-testid="bonus-submit"
          class="press w-full lg:w-auto min-h-12 px-5 rounded-full bg-primary-500 text-base font-semibold text-white
                 hover:bg-primary-600 transition-colors disabled:opacity-60
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="!canSubmit()"
        >{{ submitLabel() }}</button>
        @if (existing()) {
          <button
            type="button"
            data-testid="bonus-remove"
            class="press w-full lg:w-auto min-h-12 px-5 rounded-full text-base font-semibold text-rose-600 dark:text-rose-400
                   hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors disabled:opacity-60
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            [disabled]="busy()"
            (click)="remove()"
          >{{ removing() ? 'Tirando…' : 'Tirar o bônus' }}</button>
        } @else {
          <button
            type="button"
            data-testid="bonus-cancel"
            class="press w-full lg:w-auto min-h-12 px-5 rounded-full border border-edge-field text-base font-semibold text-fg
                   hover:bg-canvas transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            [disabled]="busy()"
            (click)="sheet.requestClose()"
          >Cancelar</button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class VehicleBonusSheet implements OnInit {
  private readonly bonusService = inject(AdminVehicleBonusService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet = viewChild.required<BottomSheet>('sheet');

  readonly companyId = input.required<string>();
  readonly companyName = input<string>('');
  /** "Pro" — o nome do plano como a tela mostra. */
  readonly planLabel = input<string>('plano');
  /** Teto do plano, sem bônus; nulo quando a tela não sabe. */
  readonly planLimit = input<number | null>(null);
  /** Veículos que ela tem hoje, para o texto (a contagem do teto quando o servidor manda). */
  readonly vehicles = input<number | null>(null);
  /**
   * Veículos que ocupam vaga no teto (`vehicleSlotsUsed`), a mesma contagem da trava. Só com ela
   * o aviso de "tirar deixa acima do plano" sai; nula, o aviso não aparece em vez de chutar.
   */
  readonly slotsUsed = input<number | null>(null);
  /** Bônus que vale agora, ou nulo. */
  readonly current = input<AdminVehicleBonus | null>(null);
  /** Relógio injetável para os testes. */
  readonly now = input<Date>(new Date());

  readonly closed = output<void>();
  readonly saved = output<AdminVehicleBonus>();
  readonly removed = output<void>();

  protected readonly field = FIELD;
  protected readonly min = VEHICLE_BONUS_MIN;
  protected readonly max = VEHICLE_BONUS_MAX;
  protected readonly reasonMax = REASON_MAX;

  /** O texto do campo de quantidade (pode estar vazio ou inválido enquanto digita). */
  protected readonly quantityText = signal(String(VEHICLE_BONUS_DEFAULT));
  /** `yyyy-MM-dd` ou vazio. */
  protected readonly endsAt = signal('');
  protected readonly reason = signal('');
  protected readonly saving = signal(false);
  protected readonly removing = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly busy = computed(() => this.saving() || this.removing());
  protected readonly existing = computed(() => this.current() !== null);
  protected readonly today = computed(() => todayInBusinessTz(this.now()));

  protected readonly title = computed(() => (this.existing() ? 'Veículos bônus' : 'Dar veículos bônus'));
  protected readonly submitLabel = computed(() => {
    if (this.saving()) return 'Salvando…';
    return this.existing() ? 'Salvar' : 'Dar bônus';
  });

  ngOnInit(): void {
    const bonus = this.current();
    if (!bonus) return;
    this.quantityText.set(String(bonus.quantity));
    this.endsAt.set(bonus.endsAt ? bonus.endsAt.slice(0, 10) : '');
    this.reason.set(bonus.reason ?? '');
  }

  /** Número digitado; NaN quando o campo não tem um inteiro. */
  protected readonly quantity = computed(() => {
    const text = this.quantityText().trim();
    return /^\d+$/.test(text) ? Number(text) : Number.NaN;
  });

  protected readonly quantityError = computed<string | null>(() => {
    const q = this.quantity();
    if (Number.isNaN(q)) return 'Informe quantos veículos.';
    if (q < VEHICLE_BONUS_MIN) return `O bônus é de pelo menos ${VEHICLE_BONUS_MIN} veículo.`;
    if (q > VEHICLE_BONUS_MAX) return `No máximo ${VEHICLE_BONUS_MAX} veículos.`;
    return null;
  });

  protected readonly endsError = computed<string | null>(() => {
    const v = this.endsAt();
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Data inválida.';
    if (v < this.today()) return 'A data não pode ser antes de hoje.';
    return null;
  });

  protected readonly canSubmit = computed(
    () => this.quantityError() === null && this.endsError() === null && !this.busy(),
  );

  /** Bônus que o resumo mostra: o digitado, ou o mínimo enquanto o campo está inválido. */
  private readonly shownQuantity = computed(() => (this.quantityError() ? 0 : this.quantity()));

  protected readonly newLimit = computed(() => {
    const plan = this.planLimit();
    return plan === null ? null : plan + this.shownQuantity();
  });

  /** "25 do Pro + 5 bônus". */
  protected readonly summaryLine = computed(() => {
    const plan = this.planLimit();
    const base = plan === null ? `o do ${this.planLabel()}` : `${plan} do ${this.planLabel()}`;
    return `${base} + ${this.shownQuantity()} bônus`;
  });

  protected readonly subText = computed(() => {
    const name = this.companyName();
    const plan = this.planLimit();
    const vehicles = this.vehicles();
    const bonus = this.current();
    if (bonus) {
      const today = `Hoje: +${bonus.quantity} ${bonusUntilAdmin(bonus.endsAt)}.`;
      if (plan === null || vehicles === null) return today;
      return `${today} ${name} usa ${vehicles} de ${plan + bonus.quantity}.`;
    }
    const usage = plan !== null && vehicles !== null ? `, com ${vehicles} de ${plan} veículos` : '';
    return `${name} está no ${this.planLabel()}${usage}. O bônus soma ao plano, e continua somando se ela mudar de plano.`;
  });

  /** Só com bônus dado e a frota já acima do plano: tirar deixa a empresa acima do teto. */
  protected readonly removalWarning = computed<string | null>(() => {
    const plan = this.planLimit();
    const vehicles = this.slotsUsed();
    if (!this.existing() || plan === null || vehicles === null || vehicles <= plan) return null;
    return (
      `Se tirar o bônus agora, ela fica com ${vehicles} carros num plano de ${plan}. ` +
      `Os carros ficam; ela só não cadastra novos até ficar abaixo de ${plan} ou mudar de plano.`
    );
  });

  protected setQuantityText(value: string): void {
    this.quantityText.set(value ?? '');
  }

  protected step(delta: number): void {
    const q = this.quantity();
    const base = Number.isNaN(q) ? VEHICLE_BONUS_MIN : q;
    const next = Math.max(VEHICLE_BONUS_MIN, Math.min(VEHICLE_BONUS_MAX, base + delta));
    this.quantityText.set(String(next));
  }

  protected submit(): void {
    if (!this.canSubmit()) return;
    const reason = this.reason().trim();
    this.saving.set(true);
    this.error.set(null);
    this.bonusService
      .save(this.companyId(), {
        quantity: this.quantity(),
        endsAt: this.endsAt() || null,
        reason: reason.length > 0 ? reason : null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.saved.emit(res);
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível salvar o bônus.'));
        },
      });
  }

  protected remove(): void {
    if (this.busy() || !this.existing()) return;
    this.removing.set(true);
    this.error.set(null);
    this.bonusService
      .remove(this.companyId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.removing.set(false);
          this.removed.emit();
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => {
          this.removing.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível tirar o bônus.'));
        },
      });
  }
}

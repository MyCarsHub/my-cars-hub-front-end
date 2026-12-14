import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import {
  FINES_LOOKUP_DISABLED,
  FINES_PAID_FREQUENCY_UNAVAILABLE,
  FineLookupFrequency,
  FineLookupSettings,
} from '../../../types/fine-lookup-settings.types';
import { brlFromCents } from '../../../utils/fine-display';
import { applyPtBrMoneyMask } from '../../../utils/ptbr-money-mask';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../../utils/ptbr-number';
import {
  FREQUENCY_NAME,
  LOOKUP_DISABLED_NOTE,
  frequencyHint,
  unavailableReasonText,
} from './fine-lookup-copy';

interface FrequencyOption {
  readonly value: FineLookupFrequency;
  readonly label: string;
  readonly hint: string;
  readonly disabled: boolean;
}

const ORDER: readonly FineLookupFrequency[] = ['MONTHLY', 'BIWEEKLY', 'WEEKLY'];

/**
 * FEAT-0597 — folha "Frequência da consulta" (canvas "Multas automáticas", prancha 2), só
 * do dono. Mesmos cartões de rádio do formulário do veículo; teto das consultas avulsas no
 * mesmo PUT (o backend não aceita edição parcial).
 *
 * Quinzenal e semanal ficam apagados quando a consulta está desligada (`lookupEnabled`) ou
 * o extra está indisponível no billing; o motivo aparece em texto (só o dono o recebe). Se o
 * servidor recusar mesmo assim (400 FINES_PAID_FREQUENCY_UNAVAILABLE / FINES_LOOKUP_DISABLED,
 * estado mudou entre a leitura e o clique), a folha mostra a frase, relê a configuração e
 * volta a escolha para o mensal.
 *
 * Fora daqui, por falta de dado no backend: a estimativa "Rodaram em novembro · a mais por
 * mês" da prancha 2.
 */
@Component({
  selector: 'app-fine-lookup-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet],
  template: `
    <app-bottom-sheet
      #sheetRef
      title="Frequência da consulta"
      subtitle="Vale para a frota toda. Só entra na fatura o carro que rodou no mês: alugado ou devolvido."
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <div class="space-y-5">
        <fieldset>
          <legend class="sr-only">Frequência da consulta</legend>
          <div class="grid grid-cols-1 gap-2">
            @for (opt of options(); track opt.value) {
              @let selected = choice() === opt.value;
              <label
                [attr.data-frequency-option]="opt.value"
                class="flex items-center gap-3 min-h-[50px] px-4 py-3 rounded-xl border bg-surface-muted
                       text-fg-body cursor-pointer transition-colors
                       has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-600
                       has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
                [class]="selected ? 'border-primary-500 ring-1 ring-primary-500' : 'border-edge-field'"
              >
                <input
                  type="radio"
                  class="sr-only"
                  name="fine-lookup-frequency"
                  [value]="opt.value"
                  [checked]="selected"
                  [disabled]="opt.disabled || saving()"
                  [attr.aria-describedby]="opt.disabled && blockedNote() ? 'fine-lookup-blocked' : null"
                  (change)="choose(opt.value)"
                />
                <span
                  aria-hidden="true"
                  class="grid place-items-center size-5 shrink-0 rounded-full border-2"
                  [class]="selected ? 'border-primary-500' : 'border-edge-field'"
                >
                  @if (selected) {
                    <span class="block size-2.5 rounded-full bg-primary-500"></span>
                  }
                </span>
                <span class="min-w-0">
                  <span class="block text-base">{{ opt.label }}</span>
                  <span class="block text-[13px] text-fg-subtle mt-0.5">{{ opt.hint }}</span>
                </span>
              </label>
            }
          </div>
          @if (blockedNote(); as note) {
            <p id="fine-lookup-blocked" class="mt-2 text-sm text-fg-muted" data-lookup-blocked>
              {{ note }}
            </p>
          }
          @if (replacesPaid()) {
            <p class="mt-2 text-sm text-fg-body" role="status" data-replaces-paid>
              Ao salvar, a frequência volta para Mensal.
            </p>
          }
          @if (frequencyError(); as err) {
            <p class="mt-2 text-sm text-red-700 dark:text-red-300" role="alert" data-frequency-error>
              {{ err }}
            </p>
          }
        </fieldset>

        <div>
          <label for="fine-lookup-cap" class="block text-sm font-medium text-fg-soft mb-1.5">
            Teto de consultas avulsas por mês
          </label>
          <div
            class="flex items-center gap-2 min-h-[50px] px-4 rounded-xl border bg-surface-muted
                   focus-within:ring-2 focus-within:ring-primary-600"
            [class]="capError() ? 'border-red-500' : 'border-edge-field'"
          >
            <span class="text-base text-fg-subtle" aria-hidden="true">R$</span>
            <input
              id="fine-lookup-cap"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              class="w-full min-w-0 bg-transparent text-base text-fg-body outline-none"
              [value]="capText()"
              [disabled]="saving()"
              [attr.aria-invalid]="capError() ? 'true' : null"
              aria-describedby="fine-lookup-cap-hint"
              (input)="onCapInput($event)"
            />
          </div>
          <p id="fine-lookup-cap-hint" class="mt-1.5 text-[13px] text-fg-subtle">{{ capHint() }}</p>
          @if (capError(); as err) {
            <p class="mt-1 text-sm text-red-700 dark:text-red-300" role="alert" data-cap-error>
              {{ err }}
            </p>
          }
        </div>

        @if (formError(); as err) {
          <p class="text-sm text-red-700 dark:text-red-300" role="alert">{{ err }}</p>
        }
      </div>

      <div sheetFooter class="flex items-center justify-between gap-2 pt-2">
        <button
          type="button"
          class="min-h-[44px] px-4 py-2 rounded-xl border border-edge text-sm font-medium
                 text-fg-soft hover:bg-surface-muted
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="saving()"
          (click)="sheetRef.requestClose()"
        >
          Cancelar
        </button>
        <button
          type="button"
          data-lookup-save
          class="min-h-[44px] px-5 py-2 rounded-xl bg-primary-500 hover:bg-primary-600 text-white
                 text-sm font-semibold disabled:opacity-60
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="saving()"
          [attr.aria-busy]="saving() ? 'true' : null"
          (click)="save()"
        >
          {{ saving() ? 'Salvando…' : 'Salvar' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupSheet {
  private readonly service = inject(FineLookupSettingsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly settings = input.required<FineLookupSettings>();
  /** Gravou: a resposta do PUT é o novo estado. */
  readonly saved = output<FineLookupSettings>();
  /** Releu depois de uma recusa: o estado do servidor mudou. */
  readonly refreshed = output<FineLookupSettings>();
  readonly closed = output<void>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');

  /** A configuração mais recente que a folha conhece (a de entrada, ou a relida). */
  private readonly latest = signal<FineLookupSettings | null>(null);
  private readonly current = computed(() => this.latest() ?? this.settings());

  private readonly picked = signal<FineLookupFrequency | null>(null);
  private readonly capEdited = signal<string | null>(null);

  protected readonly saving = signal(false);
  protected readonly frequencyError = signal<string | null>(null);
  protected readonly capError = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);

  /** Pagas apagadas: consulta desligada ou extra indisponível no billing. */
  protected readonly paidBlocked = computed(() => {
    const s = this.current();
    return !s.lookupEnabled || !s.paidFrequenciesAvailable;
  });

  /** Com as pagas apagadas, a escolha que vale é o mensal: é o que o job aplica. */
  protected readonly choice = computed<FineLookupFrequency>(() => {
    const picked = this.picked();
    if (picked) return picked;
    const s = this.current();
    return this.paidBlocked() ? 'MONTHLY' : s.frequency;
  });

  protected readonly options = computed<FrequencyOption[]>(() => {
    const s = this.current();
    const blocked = this.paidBlocked();
    return ORDER.map((value) => ({
      value,
      label: FREQUENCY_NAME[value],
      hint: frequencyHint(value, s),
      disabled: value !== 'MONTHLY' && blocked,
    }));
  });

  /** Por que as pagas estão apagadas: consulta desligada vence o motivo do billing. */
  protected readonly blockedNote = computed(() => {
    const s = this.current();
    if (!s.lookupEnabled) return LOOKUP_DISABLED_NOTE;
    if (!s.paidFrequenciesAvailable) return unavailableReasonText(s.unavailableReason);
    return null;
  });

  /**
   * A gravada é paga, as pagas estão apagadas e a escolha que vai no PUT é Mensal: salvar
   * troca a escolha de vez (o backend recusa a paga mesmo sem mudança). A folha avisa antes.
   */
  protected readonly replacesPaid = computed(
    () => this.paidBlocked() && this.current().frequency !== 'MONTHLY' && this.choice() === 'MONTHLY',
  );

  protected readonly capText = computed(
    () => this.capEdited() ?? formatPtBrMoney(this.current().manualCapCents),
  );

  protected readonly capHint = computed(
    () =>
      // O aviso de uso e o limite por carro não vêm na resposta: a frase não cita número.
      `Até ${brlFromCents(this.current().manualCapMaxCents)}. Avisamos quando o uso chegar perto do teto. ` +
      'Cada carro também tem um limite de consultas avulsas por mês.',
  );

  protected choose(value: FineLookupFrequency): void {
    this.picked.set(value);
    this.frequencyError.set(null);
  }

  protected onCapInput(event: Event): void {
    const result = applyPtBrMoneyMask(event, this.capText());
    this.capEdited.set(result.value);
    this.capError.set(null);
  }

  protected save(): void {
    const max = this.current().manualCapMaxCents;
    const cap = parsePtBrMoneyCents(this.capText()).scaled;
    if (cap === null) {
      this.capError.set('Informe o teto em reais, por exemplo 50,00.');
      return;
    }
    if (cap > max) {
      this.capError.set(`O teto é de no máximo ${brlFromCents(max)}.`);
      return;
    }
    this.saving.set(true);
    this.formError.set(null);
    this.service
      .update({ frequency: this.choice(), manualCapCents: cap })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (next) => {
          this.saving.set(false);
          this.saved.emit(next);
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => this.onError(err),
      });
  }

  private onError(err: unknown): void {
    this.saving.set(false);
    const parsed = parseApiError(err);
    if (parsed.code === FINES_PAID_FREQUENCY_UNAVAILABLE || parsed.code === FINES_LOOKUP_DISABLED) {
      this.apiErrors.claim(err);
      this.frequencyError.set(parsed.fieldErrors['frequency'] ?? parsed.message ?? LOOKUP_DISABLED_NOTE);
      this.picked.set('MONTHLY');
      this.reload();
      return;
    }
    if (parsed.status === 400) {
      const capMessage = parsed.fieldErrors['manualCapCents'];
      if (capMessage) {
        this.apiErrors.claim(err);
        this.capError.set(capMessage);
        return;
      }
      this.formError.set(this.apiErrors.messageFor(err, 'Não foi possível salvar a consulta automática.'));
    }
    // 401/403/5xx: o interceptor mostra o toast; a folha fica aberta para tentar de novo.
  }

  private reload(): void {
    this.service
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fresh) => {
          this.latest.set(fresh);
          this.refreshed.emit(fresh);
        },
        error: () =>
          this.formError.set('Não foi possível reler a consulta automática. Feche a folha e tente de novo.'),
      });
  }
}

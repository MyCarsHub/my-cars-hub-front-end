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
import { RouterLink } from '@angular/router';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { rentedLastMonth } from '../../../types/fine-lookup-pending-fields';
import {
  FINES_LOOKUP_DISABLED,
  FINES_PAID_FREQUENCY_UNAVAILABLE,
  FineLookupFrequency,
  FineLookupSettings,
} from '../../../types/fine-lookup-settings.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { brlFromCents } from '../../../utils/fine-display';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../../utils/ptbr-number';
import { FineLookupAdvanced } from './fine-lookup-advanced';
import { scheduleDefaults, schedulePayload } from './fine-lookup-schedule';
import { FineLookupSchedulePicker } from './fine-lookup-schedule-picker';
import { lastCheckRow, previousMonthName, spendRow } from './fine-lookup-usage-copy';
import {
  FREQUENCY_NAME,
  LOOKUP_DISABLED_NOTE,
  LOOKUP_SOURCE_NOTE,
  estimateNote,
  frequencyHint,
  paidBlockedNote,
} from './fine-lookup-copy';

interface FrequencyOption {
  readonly value: FineLookupFrequency;
  readonly label: string;
  readonly hint: string;
  readonly disabled: boolean;
}

const ORDER: readonly FineLookupFrequency[] = ['MONTHLY', 'BIWEEKLY', 'WEEKLY'];

/**
 * FEAT-0617 — folha "Com que frequência buscar" (canvas "Multas automáticas", Fase 2,
 * pranchas 10, 14 e 16), só do dono. Cada opção paga mostra o total estimado do mês em reais
 * com a contagem de carros alugados no mês passado (FEAT-0616, campo ainda opcional); sem a
 * contagem, mostra o preço por carro. O limite de gasto do "Buscar agora" fica em "Avançado",
 * no fim da folha, já preenchido; o PUT leva frequência e limite juntos (sem edição parcial).
 *
 * Quinzenal e semanal apagados quando a busca está desligada ou o extra está indisponível no
 * billing: uma de duas frases (teste grátis, ou "assinatura mensal no cartão em dia" com o
 * botão "Ver assinatura"). Se o servidor recusar mesmo assim, a folha mostra a frase, relê a
 * configuração e volta a escolha para o mensal.
 */
@Component({
  selector: 'app-fine-lookup-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, RouterLink, FineLookupAdvanced, FineLookupSchedulePicker, KvList, StatusChip],
  styles: `
    [appKvList] dt small { display: block; font-size: 14px; color: var(--color-fg-subtle); margin-top: 2px; }
  `,
  template: `
    <app-bottom-sheet
      #sheetRef
      title="Com que frequência buscar"
      subtitle="Vale para a frota toda. Você só paga pelos carros que estiveram alugados no mês."
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <div class="space-y-4">
        <fieldset>
          <legend class="sr-only">Com que frequência buscar</legend>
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
                  [attr.aria-describedby]="opt.disabled && blocked() ? 'fine-lookup-blocked' : null"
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
                  <span class="block text-sm text-fg-subtle mt-0.5">{{ opt.hint }}</span>
                </span>
              </label>
              @if (selected) {
                <app-fine-lookup-schedule-picker
                  [frequency]="opt.value"
                  [day]="day()"
                  [weekday]="weekday()"
                  [nextRunDate]="current().nextRunDate ?? null"
                  [changed]="scheduleChanged()"
                  [disabled]="saving()"
                  [error]="scheduleError()"
                  (dayChange)="pickDay($event)"
                  (weekdayChange)="pickWeekday($event)"
                />
              }
            }
          </div>
          @if (blocked(); as note) {
            <div id="fine-lookup-blocked" class="mt-2 text-sm text-fg-muted" data-lookup-blocked>
              <p>{{ note.text }}</p>
              @if (note.toBilling) {
                <a
                  routerLink="/billing"
                  data-lookup-billing
                  class="inline-flex items-center min-h-[44px] font-semibold text-primary-700 dark:text-primary-300
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded"
                >Ver assinatura</a>
              }
            </div>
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

        <p class="text-sm text-fg-muted" data-lookup-estimate>{{ estimate() }}</p>

        <!-- FEAT-0652: a última conferência e o gasto do mês saíram do cartão e moram aqui. -->
        @if (usageRows(); as rows) {
          <dl appKvList flush data-lookup-usage>
            @if (rows.last; as last) {
              <div data-lookup-last>
                <dt>Última conferência<small>{{ last.detail }}</small></dt>
                <dd>{{ last.value }}</dd>
              </div>
            }
            <div data-lookup-spend>
              <dt>{{ rows.spend.title }}<small>{{ rows.spend.detail }}</small></dt>
              <dd class="flex flex-col items-end gap-1">
                <span>{{ rows.spend.value }}</span>
                @if (rows.spend.state === 'near') {
                  <app-status-chip size="sm" tone="amber" data-spend-chip>Perto do limite</app-status-chip>
                } @else if (rows.spend.state === 'reached') {
                  <app-status-chip size="sm" tone="red" data-spend-chip>Limite atingido</app-status-chip>
                }
              </dd>
            </div>
          </dl>
          <button
            type="button"
            data-lookup-usage-open
            aria-haspopup="dialog"
            class="inline-flex items-center min-h-[44px] -mt-2 text-sm font-semibold text-primary-700 dark:text-primary-300
                   underline underline-offset-[3px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded"
            [disabled]="saving()"
            (click)="openUsage()"
          >Ver buscas do mês</button>
        }

        <app-fine-lookup-advanced
          [capCents]="current().manualCapCents"
          [maxCents]="current().manualCapMaxCents"
          [disabled]="saving()"
          [error]="capError()"
          [(open)]="advancedOpen"
          [(text)]="capText"
        />

        @if (formError(); as err) {
          <p class="text-sm text-red-700 dark:text-red-300" role="alert">{{ err }}</p>
        }

        <p class="text-sm text-fg-subtle" data-lookup-source>{{ sourceNote }}</p>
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
export class FineLookupSheet implements OnInit {
  private readonly service = inject(FineLookupSettingsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly settings = input.required<FineLookupSettings>();
  /** "Mudar o limite" abre a folha já com Avançado aberto. */
  readonly startAdvanced = input(false);
  /** Uso do mês (FEAT-0652): última conferência e gasto. Sem ele, as linhas não aparecem. */
  readonly usage = input<FineLookupUsage | null>(null);
  /** Gravou: a resposta do PUT é o novo estado. */
  readonly saved = output<FineLookupSettings>();
  /** Releu depois de uma recusa: o estado do servidor mudou. */
  readonly refreshed = output<FineLookupSettings>();
  readonly closed = output<void>();
  /** "Ver buscas do mês": quem usa fecha esta folha e abre a de uso (FEAT-0652). */
  readonly usageRequested = output<void>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');

  /** A configuração mais recente que a folha conhece (a de entrada, ou a relida). */
  private readonly latest = signal<FineLookupSettings | null>(null);
  protected readonly current = computed(() => this.latest() ?? this.settings());

  private readonly picked = signal<FineLookupFrequency | null>(null);
  private readonly pickedDay = signal<number | null>(null);
  private readonly pickedWeekday = signal<number | null>(null);

  protected readonly saving = signal(false);
  protected readonly frequencyError = signal<string | null>(null);
  protected readonly capError = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly scheduleError = signal<string | null>(null);

  protected readonly sourceNote = LOOKUP_SOURCE_NOTE;

  protected readonly usageRows = computed(() => {
    const u = this.usage();
    return u ? { last: lastCheckRow(u), spend: spendRow(u) } : null;
  });

  protected readonly advancedOpen = signal(false);
  protected readonly capText = signal('');

  /** O primeiro valor do campo e o Avançado aberto saem do primeiro estado, uma vez só. */
  ngOnInit(): void {
    this.capText.set(formatPtBrMoney(this.settings().manualCapCents));
    this.advancedOpen.set(this.startAdvanced());
  }

  /** Pagas apagadas: busca desligada ou extra indisponível no billing. */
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

  private readonly rented = computed(() => rentedLastMonth(this.current()));

  /** O "quando" gravado, ou a seleção padrão quando o servidor ainda não tem o campo. */
  private readonly savedSchedule = computed(() => scheduleDefaults(this.current()));
  protected readonly day = computed(() => this.pickedDay() ?? this.savedSchedule().day);
  protected readonly weekday = computed(() => this.pickedWeekday() ?? this.savedSchedule().weekday);

  /** A escolha na tela não é a gravada: a próxima data do servidor não vale para ela. */
  protected readonly scheduleChanged = computed(() => {
    const choice = this.choice();
    if (choice !== this.current().frequency) return true;
    const saved = this.savedSchedule();
    return choice === 'MONTHLY' ? this.day() !== saved.day : this.weekday() !== saved.weekday;
  });

  protected readonly options = computed<FrequencyOption[]>(() => {
    const s = this.current();
    const blocked = this.paidBlocked();
    const rented = this.rented();
    return ORDER.map((value) => ({
      value,
      label: FREQUENCY_NAME[value],
      hint: frequencyHint(value, s, rented),
      disabled: value !== 'MONTHLY' && blocked,
    }));
  });

  protected readonly estimate = computed(() => estimateNote(this.rented(), lastMonthName()));

  /** Por que as pagas estão apagadas: busca desligada vence o motivo do billing. */
  protected readonly blocked = computed(() => {
    const s = this.current();
    if (!s.lookupEnabled) return { text: LOOKUP_DISABLED_NOTE, toBilling: false };
    if (!s.paidFrequenciesAvailable) return paidBlockedNote(s.unavailableReason);
    return null;
  });

  /**
   * A gravada é paga, as pagas estão apagadas e a escolha que vai no PUT é Mensal: salvar
   * troca a escolha de vez (o backend recusa a paga mesmo sem mudança). A folha avisa antes.
   */
  protected readonly replacesPaid = computed(
    () => this.paidBlocked() && this.current().frequency !== 'MONTHLY' && this.choice() === 'MONTHLY',
  );

  protected openUsage(): void {
    this.usageRequested.emit();
    this.sheet().requestClose();
  }

  protected choose(value: FineLookupFrequency): void {
    this.picked.set(value);
    this.frequencyError.set(null);
    this.scheduleError.set(null);
  }

  protected pickDay(day: number): void {
    this.pickedDay.set(day);
    this.scheduleError.set(null);
  }

  protected pickWeekday(weekday: number): void {
    this.pickedWeekday.set(weekday);
    this.scheduleError.set(null);
  }

  protected save(): void {
    const max = this.current().manualCapMaxCents;
    const cap = parsePtBrMoneyCents(this.capText()).scaled;
    if (cap === null || cap > max) {
      this.advancedOpen.set(true);
      this.capError.set(
        cap === null
          ? 'Informe o limite em reais, por exemplo 50,00.'
          : `O limite é de no máximo ${brlFromCents(max)}.`,
      );
      return;
    }
    this.capError.set(null);
    this.saving.set(true);
    this.formError.set(null);
    this.service
      .update({
        frequency: this.choice(),
        manualCapCents: cap,
        ...schedulePayload(this.choice(), this.day(), this.weekday()),
      })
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
      const scheduleMessage = parsed.fieldErrors['dayOfMonth'] ?? parsed.fieldErrors['weekday'];
      if (scheduleMessage) {
        this.apiErrors.claim(err);
        this.scheduleError.set(scheduleMessage);
        return;
      }
      const capMessage = parsed.fieldErrors['manualCapCents'];
      if (capMessage) {
        this.apiErrors.claim(err);
        this.advancedOpen.set(true);
        this.capError.set(capMessage);
        return;
      }
      this.formError.set(this.apiErrors.messageFor(err, 'Não foi possível salvar a busca de multas.'));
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
          this.formError.set('Não foi possível reler a busca de multas. Feche a folha e tente de novo.'),
      });
  }
}

/** "novembro": o mês passado, de onde sai a contagem da estimativa (FEAT-0616). */
function lastMonthName(): string {
  const today = new Date();
  return previousMonthName(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`);
}

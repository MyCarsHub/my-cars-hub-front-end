import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, of, switchMap, tap } from 'rxjs';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { FinesService } from '../../services/fines.service';
import { DriverListItem } from '../../types/driver.types';
import { FineRentalSuggestion, FineRentalSummary } from '../../types/fine.types';
import { formatPersonName } from '../../utils/display-format';
import { rentalPeriodLabel } from '../../utils/fine-display';

/** Chave do pedido de sugestão: só pergunta de novo quando o carro ou a hora mudam. */
interface SuggestionKey {
  readonly vehicleId: string;
  readonly at: string;
}

type SuggestionState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'done'; readonly suggestion: FineRentalSuggestion }
  | { readonly kind: 'failed' };

/**
 * FEAT-0596 — campo "Aluguel" do formulário da multa. Pergunta ao servidor quem estava com
 * o carro na data/hora da infração e PRÉ-SELECIONA o aluguel (e, pelo `suggested`, o
 * motorista). Tudo continua editável; a dica diz de onde a sugestão veio. Com mais de um
 * aluguel no instante (AMBIGUOUS) o usuário escolhe.
 *
 * Na edição, a primeira resposta NÃO troca o que está gravado: só uma data ou um carro
 * novos re-sugerem, como faz o servidor ("ausente mantém o vínculo").
 */
@Component({
  selector: 'app-fine-rental-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl],
  host: { class: 'block' },
  template: `
    <app-form-field
      label="Aluguel"
      controlId="fine-rental"
      [hint]="hint()"
      [control]="control()"
    >
      <select
        appFieldControl
        data-fine-rental
        [formControl]="control()"
        (change)="onPicked()"
        class="w-full bg-surface-muted border rounded-xl px-4 py-3 text-base text-fg-body
               focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors
               disabled:opacity-60"
      >
        @if (allowNone()) {
          <option value="">Sem aluguel</option>
        }
        @for (r of options(); track r.id) {
          <option [value]="r.id">{{ label(r) }}</option>
        }
      </select>
    </app-form-field>
  `,
})
export class FineRentalField {
  private readonly finesService = inject(FinesService);

  /** O `rentalId` do formulário ('' = sem aluguel). */
  readonly control = input.required<FormControl<string>>();
  readonly vehicleId = input('');
  /** Valor do `datetime-local` (yyyy-MM-ddTHH:mm). */
  readonly at = input('');
  readonly drivers = input<readonly DriverListItem[]>([]);
  /** Edição: o aluguel gravado, que entra nas opções mesmo fora da sugestão. */
  readonly current = input<FineRentalSummary | null>(null);
  readonly isEdit = input(false);

  /** A sugestão aplicada; o formulário pré-seleciona o motorista com ela. */
  readonly suggested = output<FineRentalSuggestion>();
  /** O usuário escolheu um aluguel: o motorista acompanha a escolha. */
  readonly picked = output<FineRentalSummary | null>();

  protected readonly state = signal<SuggestionState>({ kind: 'idle' });
  /** O usuário mexeu no campo: a sugestão seguinte não passa por cima. */
  private readonly touchedByUser = signal(false);
  private firstAnswer = true;

  private readonly key = computed<SuggestionKey | null>(() => {
    const vehicleId = this.vehicleId();
    const at = this.at();
    return vehicleId && at.length >= 16 ? { vehicleId, at: `${at.slice(0, 16)}:00` } : null;
  });

  protected readonly suggestion = computed(() => {
    const s = this.state();
    return s.kind === 'done' ? s.suggestion : null;
  });

  /** Candidatos da sugestão + o aluguel gravado (edição), sem repetir. */
  protected readonly options = computed<FineRentalSummary[]>(() => {
    const list = [...(this.suggestion()?.candidates ?? [])];
    const current = this.current();
    if (current && !list.some((r) => r.id === current.id)) list.unshift(current);
    return list;
  });

  /**
   * "Sem aluguel" só quando o servidor obedece: no cadastro, com UM aluguel no instante,
   * ele liga a multa a esse aluguel de qualquer jeito (rentalId ausente = pela data).
   */
  protected readonly allowNone = computed(
    () => this.isEdit() || this.suggestion()?.match !== 'SINGLE',
  );

  protected readonly hint = computed(() => {
    const s = this.state();
    if (s.kind === 'idle') return 'Escolha o veículo e a data da infração para achar o aluguel.';
    if (s.kind === 'loading') return 'Procurando quem estava com o carro na data…';
    if (s.kind === 'failed') return 'Não deu para sugerir o aluguel agora. Escolha, se souber.';
    const sug = s.suggestion;
    if (sug.match === 'AMBIGUOUS') return 'Mais de um aluguel com o carro nessa data. Escolha qual.';
    if (sug.match === 'NONE') return 'Nenhum aluguel com o carro nessa data.';
    return this.control().value === sug.rentalId
      ? 'Sugerido: o aluguel com o carro na data da infração. Dá para trocar.'
      : 'Na data, o carro estava em outro aluguel desta lista.';
  });

  constructor() {
    // Registrado ANTES do `toObservable`: ao destruir, ele completa e o `debounceTime`
    // solta o valor pendente — sem esta trava a resposta chegaria num campo já destruído.
    const destroyRef = inject(DestroyRef);
    let alive = true;
    destroyRef.onDestroy(() => (alive = false));
    toObservable(this.key)
      .pipe(
        debounceTime(250),
        filter(() => alive),
        distinctUntilChanged((a, b) => a?.vehicleId === b?.vehicleId && a?.at === b?.at),
        tap((k) => {
          // Carro ou hora novos: a escolha anterior pode nem valer mais, então re-sugere.
          this.touchedByUser.set(false);
          this.state.set(k ? { kind: 'loading' } : { kind: 'idle' });
        }),
        switchMap((k) =>
          k
            ? this.finesService.rentalSuggestion(k.vehicleId, k.at).pipe(
                catchError(() => of(null)),
              )
            : of(null),
        ),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((suggestion) => this.onAnswer(suggestion));
  }

  private onAnswer(suggestion: FineRentalSuggestion | null): void {
    if (!this.key()) {
      this.state.set({ kind: 'idle' });
      return;
    }
    if (!suggestion) {
      this.state.set({ kind: 'failed' });
      return;
    }
    this.state.set({ kind: 'done', suggestion });
    const keepSaved = this.isEdit() && this.firstAnswer;
    this.firstAnswer = false;
    if (keepSaved || this.touchedByUser()) return;
    this.control().setValue(suggestion.match === 'SINGLE' ? (suggestion.rentalId ?? '') : '');
    this.suggested.emit(suggestion);
  }

  protected onPicked(): void {
    this.touchedByUser.set(true);
    const id = this.control().value;
    this.picked.emit(this.options().find((r) => r.id === id) ?? null);
  }

  protected label(r: FineRentalSummary): string {
    const driver = this.drivers().find((d) => d.id === r.driverId);
    const name = driver ? formatPersonName(driver.name) : '';
    return name ? `Aluguel de ${rentalPeriodLabel(r)} · ${name}` : `Aluguel de ${rentalPeriodLabel(r)}`;
  }
}

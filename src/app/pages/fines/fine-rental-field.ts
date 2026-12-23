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
import { FieldBox } from '../../components/form-field/field-box';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { UiNext } from '../../services/ui-next.service';
import { FinesService } from '../../services/fines.service';
import { DriverListItem } from '../../types/driver.types';
import { FineRentalSuggestion, FineRentalSummary, FineSource } from '../../types/fine.types';
import { formatPersonName } from '../../utils/display-format';
import { isAutoFine, rentalPeriodLabel } from '../../utils/fine-display';

/** Chave do pedido de sugestão: só pergunta de novo quando o carro ou a hora mudam. */
interface SuggestionKey {
  readonly vehicleId: string;
  readonly at: string;
}

/**
 * De onde veio o valor do campo — decide o que o formulário manda ao servidor:
 * - `saved`: o vínculo gravado, intocado (edição) → nada; o servidor mantém.
 * - `server`: sem sugestão aplicável (falhou, importada só com data) → nada; o servidor
 *   liga pela data, ou desliga quando a data não tem hora.
 * - `suggested`: a sugestão do servidor → o aluguel sugerido, se houver.
 * - `user`: escolha do usuário → o aluguel escolhido, ou desfazer o vínculo.
 */
export type FineRentalMode = 'saved' | 'server' | 'suggested' | 'user';

/** Marca de "não pergunte": multa importada, editada para uma data sem hora. */
const DATE_ONLY = 'DATE_ONLY' as const;

type SuggestionState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'dateOnly' }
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
  imports: [ReactiveFormsModule, FieldBox, FormField, FieldControl],
  host: { class: 'block' },
  template: `
    <app-form-field
      label="Aluguel"
      controlId="fine-rental"
      [hint]="hint()"
      [control]="control()"
    >
      <app-field-box select>
      <select
        appFieldControl
        data-fine-rental
        [formControl]="control()"
        (change)="onPicked()"
        class="w-full bg-surface-muted border rounded-xl px-4 py-3 text-base text-fg-body
               focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors
               disabled:opacity-60"
      >
        <!-- Sempre: no cadastro, escolhido, vira noRental (FEAT-0607); na edição, unlinkRental. -->
        <option value="">Sem aluguel</option>
        @for (r of options(); track r.id) {
          <option [value]="r.id">{{ label(r) }}</option>
        }
      </select>
      </app-field-box>
    </app-form-field>
  `,
})
export class FineRentalField {
  private readonly finesService = inject(FinesService);
  private readonly next = inject(UiNext).on;

  /** O `rentalId` do formulário ('' = sem aluguel). */
  readonly control = input.required<FormControl<string>>();
  readonly vehicleId = input('');
  /** Valor do `datetime-local` (yyyy-MM-ddTHH:mm). */
  readonly at = input('');
  readonly drivers = input<readonly DriverListItem[]>([]);
  /** Edição: o aluguel gravado, que entra nas opções mesmo fora da sugestão. */
  readonly current = input<FineRentalSummary | null>(null);
  readonly isEdit = input(false);
  /** Edição: a origem gravada (V187). Importada + hora 00:00 = o servidor não religa. */
  readonly source = input<FineSource | null | undefined>(null);

  /**
   * A sugestão que passou a valer, ou `null` quando nenhuma vale (carro/hora mudaram, falha,
   * importada sem hora): o formulário troca o motorista que ELE mesmo tinha posto.
   */
  readonly suggested = output<FineRentalSuggestion | null>();
  /** O usuário escolheu um aluguel: o motorista acompanha a escolha. */
  readonly picked = output<FineRentalSummary | null>();
  /** De onde veio o valor atual (ver `FineRentalMode`). */
  readonly modeChange = output<FineRentalMode>();

  protected readonly state = signal<SuggestionState>({ kind: 'idle' });
  private readonly mode = signal<FineRentalMode>('server');
  /** O usuário mexeu no campo: a sugestão seguinte não passa por cima. */
  private readonly touchedByUser = signal(false);
  /** Edição: a primeira chave é a da multa gravada e não troca nada. */
  private savedKeyPending = true;
  /** Edição: carro e hora da multa gravada; voltar a eles devolve o vínculo gravado. */
  private savedKey: SuggestionKey | null = null;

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

  protected readonly hint = computed(() => {
    const s = this.state();
    if (s.kind === 'dateOnly') {
      return 'Multa importada só com a data, sem a hora: o aluguel não é ligado sozinho. Escolha, se souber.';
    }
    if (this.mode() === 'saved' && this.control().value) {
      if (this.next()) return '';
      return 'O aluguel gravado nesta multa. Dá para trocar.';
    }
    if (this.mode() === 'saved' && s.kind === 'done' && s.suggestion.match === 'SINGLE') {
      return 'Nenhum aluguel salvo; o sugerido está na lista.';
    }
    if (s.kind === 'idle') return 'Escolha o veículo e a data da infração para achar o aluguel.';
    if (s.kind === 'loading') return 'Procurando quem estava com o carro na data…';
    if (s.kind === 'failed') return 'Não deu para sugerir o aluguel agora. Escolha, se souber.';
    const sug = s.suggestion;
    if (sug.match === 'AMBIGUOUS') return 'Mais de um aluguel com o carro nessa data. Escolha qual.';
    if (sug.match === 'NONE') return 'Nenhum aluguel com o carro nessa data.';
    if (!this.control().value) {
      return 'Sem aluguel: a multa não fica ligada ao aluguel sugerido, que continua na lista.';
    }
    if (this.next() && this.control().value === sug.rentalId) return 'Achado pela data e pelo carro.';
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
        tap((k) => this.onKey(k)),
        switchMap((k) => {
          if (!k) return of(null);
          if (this.state().kind === 'dateOnly') return of(DATE_ONLY);
          return this.finesService
            .rentalSuggestion(k.vehicleId, k.at)
            .pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((suggestion) => this.onAnswer(suggestion));
  }

  /**
   * Carro ou hora novos. Na edição, a primeira chave é a da multa gravada: fica tudo. Depois
   * disso, a escolha anterior pode nem valer mais — o campo esvazia até a resposta, e o
   * motorista que a sugestão tinha posto sai junto.
   */
  private onKey(k: SuggestionKey | null): void {
    if (!k) {
      this.state.set({ kind: 'idle' });
      return;
    }
    if (this.isEdit() && this.savedKeyPending) {
      this.savedKeyPending = false;
      this.savedKey = k;
    }
    if (this.savedKey && k.vehicleId === this.savedKey.vehicleId && k.at === this.savedKey.at) {
      // A multa gravada (ou a volta a ela): o vínculo gravado vale e nada é mandado.
      this.touchedByUser.set(false);
      this.control().setValue(this.current()?.id ?? '');
      this.setMode('saved');
      this.state.set({ kind: 'loading' });
      return;
    }
    this.touchedByUser.set(false);
    this.control().setValue('');
    this.setMode('server');
    this.suggested.emit(null);
    const importedDateOnly = this.isEdit() && isAutoFine({ source: this.source() }) && k.at.slice(11, 16) === '00:00';
    this.state.set(importedDateOnly ? { kind: 'dateOnly' } : { kind: 'loading' });
  }

  private onAnswer(answer: FineRentalSuggestion | typeof DATE_ONLY | null): void {
    if (!this.key()) {
      this.state.set({ kind: 'idle' });
      return;
    }
    if (answer === DATE_ONLY) return;
    if (!answer) {
      this.state.set({ kind: 'failed' });
      return;
    }
    this.state.set({ kind: 'done', suggestion: answer });
    if (this.mode() === 'saved' || this.touchedByUser()) return;
    this.control().setValue(answer.match === 'SINGLE' ? (answer.rentalId ?? '') : '');
    this.setMode('suggested');
    this.suggested.emit(answer);
  }

  private setMode(mode: FineRentalMode): void {
    this.mode.set(mode);
    this.modeChange.emit(mode);
  }

  protected onPicked(): void {
    this.touchedByUser.set(true);
    this.setMode('user');
    const id = this.control().value;
    this.picked.emit(this.options().find((r) => r.id === id) ?? null);
  }

  protected label(r: FineRentalSummary): string {
    const driver = this.drivers().find((d) => d.id === r.driverId);
    const name = driver ? formatPersonName(driver.name) : '';
    // Um aluguel só: o nome já está no campo Motorista. Com dois, é o nome que os separa.
    if (this.next()) return [rentalPeriodLabel(r), this.options().length > 1 ? name : ''].filter(Boolean).join(', ');
    return name ? `Aluguel de ${rentalPeriodLabel(r)} · ${name}` : `Aluguel de ${rentalPeriodLabel(r)}`;
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { KpiCard, type KpiCardTone } from '../../components/kpi-card/kpi-card';
import { KpiGlyph, type KpiGlyphName } from '../../components/kpi-card/kpi-glyph';
import { FinesService } from '../../services/fines.service';
import { FineSummary } from '../../types/fine.types';

/**
 * Os tiles, todos filtros da lista: "Em aberto" (status), "Com o motorista" (`paidBy=DRIVER`),
 * "A decidir" (`responsibilityPending`) e "Vencem em 7 dias" (`dueWithinDays=7`).
 */
export type FineTileKey = 'open' | 'driver' | 'decide' | 'dueSoon';
type TileKey = FineTileKey;

interface FineKpiTile {
  readonly key: TileKey;
  readonly variant: 'primary' | 'emerald' | 'white';
  readonly label: string;
  readonly glyph: KpiGlyphName;
  readonly format: 'brl-cents' | 'integer';
  readonly filters: boolean;
}

/** Os quatro tiles, na ordem do canvas "Multas: redesenho (15/12)". */
const TILES: readonly FineKpiTile[] = [
  { key: 'open', variant: 'primary', label: 'Em aberto', glyph: 'receipt', format: 'brl-cents', filters: true },
  { key: 'driver', variant: 'emerald', label: 'Com o motorista', glyph: 'user', format: 'brl-cents', filters: true },
  { key: 'decide', variant: 'white', label: 'A decidir', glyph: 'clock', format: 'integer', filters: true },
  { key: 'dueSoon', variant: 'white', label: 'Vencem em 7 dias', glyph: 'alert', format: 'integer', filters: true },
];

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function fines(n: number): string {
  return n === 1 ? '1 multa' : `${n} multas`;
}

/** O número grande de cada tile: centavos nos de dinheiro, contagem nos outros. */
export function fineKpiValue(key: TileKey, s: FineSummary): number {
  switch (key) {
    case 'open':
      return s.openCents;
    case 'driver':
      return s.driverAssumedCents ?? s.passedToDriverCents;
    case 'decide':
      return s.responsibilityPendingCount ?? 0;
    case 'dueSoon':
      return s.dueSoonCount;
  }
}

/** A legenda de cada tile ("7 multas", "R$ 717,10"). */
export function fineKpiDetail(key: TileKey, s: FineSummary): string {
  switch (key) {
    case 'open':
      return fines(s.openCount);
    case 'driver': {
      const n = s.driverAssumedCount ?? s.passedToDriverCount;
      return `${fines(n)} ${n === 1 ? 'repassada' : 'repassadas'}`;
    }
    case 'decide':
      return s.responsibilityPendingCents == null || (s.responsibilityPendingCount ?? 0) === 0
        ? 'Falta decidir quem paga'
        : BRL.format(s.responsibilityPendingCents / 100);
    case 'dueSoon':
      return BRL.format(s.dueSoonCents / 100);
  }
}

/**
 * A barra de "Com o motorista": quanto do que o motorista assumiu já foi pago (0..1). Sem
 * nada assumido (ou resposta antiga, sem os campos), sem barra.
 */
export function fineDriverProgress(s: FineSummary): number | null {
  const assumed = s.driverAssumedCents ?? 0;
  // Quem não vê cobranças não recebe quanto já foi pago: sem o número, sem barra.
  if (assumed <= 0 || s.driverAssumedPaidCents == null) return null;
  return Math.min(1, s.driverAssumedPaidCents / assumed);
}

/**
 * Os quatro números da empresa inteira no topo de Multas (canvas "Multas: redesenho (15/12)"),
 * na grade de IPVA (`grid gap-3 grid-cols-2 md:grid-cols-4`): "Em aberto" laranja, "Com o
 * motorista" verde, "A decidir" e "Vencem em 7 dias" escuros, este com o número em vermelho.
 * Vêm de `GET /fines/summary`; a lista não os muda. Tocar um tile filtra a lista (o pai decide
 * o filtro) e o tile ativo ganha o anel e "Filtrando". Falha do resumo mostra "—".
 */
@Component({
  selector: 'app-fines-kpis',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard, KpiGlyph],
  host: { class: 'block' },
  template: `
    <section
      class="grid gap-3 grid-cols-2 md:grid-cols-4"
      aria-label="Resumo das multas"
      [attr.aria-busy]="state() === 'loading' ? 'true' : null"
    >
      @for (tile of view(); track tile.key; let i = $index) {
        <div
          app-kpi-card
          [attr.data-kpi]="tile.key"
          [variant]="tile.variant"
          [label]="tile.label"
          [anchored]="true"
          [loading]="state() === 'loading'"
          [numberFormat]="tile.format"
          placeholder="dash"
          [stagger]="i"
          [countTo]="tile.value"
          [tone]="tile.tone"
          [detail]="tile.detail"
          [progress]="tile.progress"
          [pressable]="tile.filters"
          [selected]="tile.key === active()"
          [ariaLabel]="tile.filters ? 'Filtrar a lista: ' + tile.label : null"
          (pressed)="press(tile.key)"
        >
          <app-kpi-glyph kpiIcon [name]="tile.glyph" />
        </div>
      }
    </section>
  `,
})
export class FinesKpis {
  private readonly service = inject(FinesService);
  private readonly destroyRef = inject(DestroyRef);

  /** O tile que está filtrando a lista agora (o pai sabe pelo filtro dela). */
  readonly active = input<FineTileKey | null>(null);
  /** Um tile que filtra foi tocado; tocar o ativo de novo é com o pai (desliga). */
  readonly selected = output<FineTileKey>();
  /** FEAT-0658 — o resumo para quem precisar dele, sem um segundo pedido. */
  readonly loaded = output<FineSummary>();

  private readonly summary = signal<FineSummary | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  protected readonly view = computed(() => {
    const s = this.state() === 'ready' ? this.summary() : null;
    return TILES.map((tile) => {
      const value = s ? fineKpiValue(tile.key, s) : null;
      const tone: KpiCardTone = tile.key === 'dueSoon' && (value ?? 0) > 0 ? 'danger' : 'default';
      const progress = s && tile.key === 'driver' ? fineDriverProgress(s) : null;
      return { ...tile, value, tone, progress, detail: s ? fineKpiDetail(tile.key, s) : null };
    });
  });

  constructor() {
    // Efeito, e não no `next`: um resumo que chega no mesmo tique da criação seria emitido
    // antes de o pai ligar `(loaded)`.
    effect(() => {
      const s = this.state() === 'ready' ? this.summary() : null;
      if (s) untracked(() => this.loaded.emit(s));
    });
    this.reload();
  }

  /** Relê o resumo (depois de excluir uma multa ou decidir quem paga). */
  reload(): void {
    this.service
      .summary()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.summary.set(s);
          this.state.set('ready');
        },
        error: () => {
          this.summary.set(null);
          this.state.set('error');
        },
      });
  }

  protected press(key: TileKey): void {
    this.selected.emit(key);
  }
}

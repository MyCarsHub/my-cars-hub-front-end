import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { FinesService } from '../../services/fines.service';
import { FineSummary } from '../../types/fine.types';
import { monthName } from './lookup/fine-lookup-usage-copy';

type TileKey = 'open' | 'dueSoon' | 'driver' | 'paidMonth';

interface FineKpiTile {
  readonly key: TileKey;
  readonly variant: 'primary' | 'emerald-dark' | 'emerald' | 'white';
  readonly label: string;
}

/** Os quatro tiles, na ordem do canvas "Padrão Vistorias (14/12)". */
const TILES: readonly FineKpiTile[] = [
  { key: 'open', variant: 'primary', label: 'Em aberto' },
  { key: 'dueSoon', variant: 'emerald-dark', label: 'Vencem em breve' },
  { key: 'driver', variant: 'emerald', label: 'Com o motorista' },
  { key: 'paidMonth', variant: 'white', label: 'Pagas no mês' },
];

function fines(n: number): string {
  return n === 1 ? '1 multa' : `${n} multas`;
}

/** Frase de cada tile a partir da contagem: "2 multas vencem em até 7 dias". */
export function fineKpiDetail(key: TileKey, s: FineSummary, month: string): string {
  switch (key) {
    case 'open':
      return fines(s.openCount);
    case 'dueSoon':
      return `${fines(s.dueSoonCount)} ${s.dueSoonCount === 1 ? 'vence' : 'vencem'} em até 7 dias`;
    case 'driver':
      return `${fines(s.passedToDriverCount)} ${s.passedToDriverCount === 1 ? 'repassada' : 'repassadas'}`;
    case 'paidMonth':
      return `${fines(s.paidThisMonthCount)} ${s.paidThisMonthCount === 1 ? 'paga' : 'pagas'} em ${month}`;
  }
}

function cents(key: TileKey, s: FineSummary): number {
  switch (key) {
    case 'open':
      return s.openCents;
    case 'dueSoon':
      return s.dueSoonCents;
    case 'driver':
      return s.passedToDriverCents;
    case 'paidMonth':
      return s.paidThisMonthCents;
  }
}

/** `yyyy-MM` de hoje, no fuso de Brasília (o mesmo do "pagas no mês" do backend). */
function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  return `${year}-${month}`;
}

/**
 * FEAT-0652 — os quatro números da empresa inteira no topo da página Multas, no padrão de
 * Vistorias (`inspections-list`, mesmos `app-kpi-card`, mesma grade `@container`). Vêm de
 * `GET /fines/summary`: o filtro da lista e o carro filtrado não os mudam. Falha do resumo
 * mostra "—" em vez de um zero que diria "nada em aberto".
 */
@Component({
  selector: 'app-fines-kpis',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard],
  host: { class: 'block' },
  template: `
    <section
      class="grid gap-3 grid-cols-2 @min-[820px]:grid-cols-4"
      aria-label="Resumo das multas"
      [attr.aria-busy]="state() === 'loading' ? 'true' : null"
    >
      @for (tile of view(); track tile.key; let i = $index) {
        <div
          app-kpi-card
          [attr.data-kpi]="tile.key"
          [variant]="tile.variant"
          [label]="tile.label"
          [loading]="state() === 'loading'"
          numberFormat="brl-cents"
          placeholder="dash"
          [stagger]="i"
          [value]="tile.value"
          [detail]="tile.detail"
        ></div>
      }
    </section>
  `,
})
export class FinesKpis {
  private readonly service = inject(FinesService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly summary = signal<FineSummary | null>(null);
  /** FEAT-0658 — a lista lê a contagem do chip "A decidir" daqui, sem um segundo pedido. */
  readonly loaded = output<FineSummary>();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly month = monthName(currentMonth());

  protected readonly view = computed(() => {
    const s = this.state() === 'ready' ? this.summary() : null;
    return TILES.map((tile) => ({
      ...tile,
      value: s ? cents(tile.key, s) : null,
      detail: s ? fineKpiDetail(tile.key, s, this.month) : null,
    }));
  });

  constructor() {
    // Efeito, e não no `next`: um resumo que chega no mesmo tique da criação seria emitido
    // antes de o pai ligar `(loaded)`.
    effect(() => {
      const s = this.state() === 'ready' ? this.summary() : null;
      if (s) untracked(() => this.loaded.emit(s));
    });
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
}

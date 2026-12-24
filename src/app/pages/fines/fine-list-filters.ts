import { computed, signal } from '@angular/core';

import type { FilterChipOption } from '../../components/filter-chip-group/filter-chip-group';
import type { ListUrl } from '../../components/lists/list-url';
import {
  FINE_SEVERITY_OPTIONS,
  FINE_SORT_OPTIONS,
  type FineFilters,
  type FineSeverity,
  type FineStatus,
} from '../../types/fine.types';
import { DUE_SOON_DAYS, FINE_TABS, type FineTab } from './fine-list-kpis';
import type { FineTileKey } from './fines-kpis';

/**
 * "A decidir" (FEAT-0658) não é um status da multa: filtra `responsibilityPending=true`.
 * Mora na mesma escolha de situação da folha Filtros e é o filtro do tile "A decidir".
 */
export const RESPONSIBILITY_PENDING_CHIP = 'RESPONSIBILITY_PENDING';
export type StatusChipValue = FineStatus | '' | typeof RESPONSIBILITY_PENDING_CHIP;

/** Situação, na folha "Filtros" (canvas 15/12: sem fileira de chips em cima da lista). */
export const STATUS_CHIPS: readonly FilterChipOption<StatusChipValue>[] = [
  { value: '', label: 'Todas' },
  { value: 'PENDING', label: 'Em aberto' },
  { value: RESPONSIBILITY_PENDING_CHIP, label: 'A decidir' },
  { value: 'PAID', label: 'Pagas' },
  { value: 'CONTESTED', label: 'Recorridas' },
  { value: 'CANCELED', label: 'Canceladas' },
];

const DEFAULT_SORT = 'infraction_date_desc';
/** "Vencem em 7 dias": em aberto, o vencimento mais perto primeiro. */
const DUE_SORT = 'due_date_asc';
/** Os filtros que os cartões ligam e que não são uma aba, como ficam no endereço. */
const CARD_FILTERS = ['decidir', 'motorista', 'vencendo'] as const;

const isDay = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text);

/** O que a folha "Filtros" escolhe. */
class SheetFilters {
  readonly status = signal<StatusChipValue>('');
  readonly vehicle = signal('');
  readonly severity = signal<FineSeverity | ''>('');
  readonly from = signal('');
  readonly to = signal('');
  readonly sort = signal<string>(DEFAULT_SORT);

  copy(other: SheetFilters): void {
    this.status.set(other.status());
    this.vehicle.set(other.vehicle());
    this.severity.set(other.severity());
    this.from.set(other.from());
    this.to.set(other.to());
    this.sort.set(other.sort());
  }

  /** O veículo travado da Gerência fica. */
  reset(car: string | undefined): void {
    this.status.set('');
    this.vehicle.set(car ?? '');
    this.severity.set('');
    this.from.set('');
    this.to.set('');
    this.sort.set(DEFAULT_SORT);
  }
}

/** Os filtros da lista de multas: a busca, as abas, os cartões e a folha, e como viram pedido e endereço. */
export class FineListFilters extends SheetFilters {
  /** Rascunho da folha: só vale no Aplicar (como em Aluguéis). */
  readonly draft = new SheetFilters();
  /** Busca no servidor (`q`): placa, modelo, motorista, infração ou auto. */
  readonly query = signal('');
  /** Os tiles cujo filtro não é a situação: `paidBy=DRIVER` e `dueWithinDays=7`. */
  private readonly tile = signal<'driver' | 'dueSoon' | null>(null);

  /** `car`: a lista está travada num veículo. */
  constructor(
    private readonly newLook: () => boolean,
    private readonly car: () => string | undefined,
  ) {
    super();
  }

  /** O tile que está filtrando, lido do próprio filtro: nada a manter em dia. */
  readonly activeTile = computed<FineTileKey | null>(() => {
    const extra = this.tile();
    if (extra) return extra;
    const status = this.status();
    if (status === RESPONSIBILITY_PENDING_CHIP) return 'decide';
    if (status !== 'PENDING') return null;
    // No visual novo o filtro dos 7 dias é só o dele: ordenar por vencimento não o liga.
    return this.sort() === DUE_SORT && !this.newLook() ? 'dueSoon' : 'open';
  });

  /** Filtros da folha que estão valendo; o veículo travado da Gerência não conta. */
  readonly activeCount = computed(
    () =>
      [
        this.status(),
        this.tile() === 'driver',
        this.vehicle() && !this.car(),
        this.severity(),
        this.from() || this.to(),
        this.sort() !== DEFAULT_SORT,
      ].filter(Boolean).length,
  );

  /** Visual novo: a situação escolhida nas abas; `null` = quem filtra é um cartão que não é aba. */
  readonly tab = computed<FineTab | null>(() => {
    const status = this.status();
    return this.tile() || status === RESPONSIBILITY_PENDING_CHIP ? null : status;
  });

  /** Visual novo: só o que está na folha e não aparece nas abas nem nos cartões. */
  readonly sheetCount = computed(
    () =>
      [
        this.vehicle() && !this.car(),
        this.severity(),
        this.from() || this.to(),
        this.sort() !== DEFAULT_SORT && this.tile() !== 'dueSoon',
      ].filter(Boolean).length,
  );

  /**
   * Algo além da aba e do carro estreita a lista: as contagens das abas mentiriam ao lado dela. O
   * carro não entra, porque os números já são dele.
   */
  readonly narrowed = computed(
    () =>
      this.query().trim() !== '' ||
      this.severity() !== '' ||
      this.from() !== '' ||
      this.to() !== '',
  );

  readonly any = computed(
    () =>
      this.narrowed() ||
      (this.vehicle() !== '' && !this.car()) ||
      this.status() !== '' ||
      this.tile() !== null,
  );

  onTab(tab: FineTab): void {
    if (this.tile() === 'dueSoon') this.sort.set(DEFAULT_SORT);
    this.tile.set(null);
    this.status.set(tab);
  }

  /** Tile tocado: filtra por ele; tocar o que já filtra volta para todas. */
  selectTile(tile: FineTileKey): void {
    if (this.activeTile() === tile) {
      this.status.set('');
      this.tile.set(null);
      if (tile === 'dueSoon') this.sort.set(DEFAULT_SORT);
      return;
    }
    this.status.set(
      tile === 'decide' ? RESPONSIBILITY_PENDING_CHIP : tile === 'driver' ? '' : 'PENDING',
    );
    this.tile.set(tile === 'driver' || tile === 'dueSoon' ? tile : null);
    this.sort.set(tile === 'dueSoon' ? DUE_SORT : this.sort() === DUE_SORT ? DEFAULT_SORT : this.sort());
  }

  /** "Limpar filtros" da lista, a busca junto. */
  clear(): void {
    this.query.set('');
    this.tile.set(null);
    this.reset(this.car());
  }

  applyDraft(): void {
    // Mudou a situação na folha: o filtro do tile ("Com o motorista", "Vencem em 7 dias") sai.
    if (this.draft.status() !== this.status()) this.tile.set(null);
    this.copy(this.draft);
    const car = this.car();
    if (car) this.vehicle.set(car);
  }

  /** A busca pode ser o nome de um motorista: fica fora do endereço. */
  read(url: ListUrl): void {
    const card = url.oneOf('cartao', CARD_FILTERS, '' as (typeof CARD_FILTERS)[number]);
    const status = url.oneOf('status', FINE_TABS.map((t) => t.value), '');
    this.status.set(
      card === 'decidir' ? RESPONSIBILITY_PENDING_CHIP : card === 'vencendo' ? 'PENDING' : card ? '' : status,
    );
    this.tile.set(card === 'motorista' ? 'driver' : card === 'vencendo' ? 'dueSoon' : null);
    if (!this.car()) this.vehicle.set(url.text('veiculo'));
    this.severity.set(url.oneOf('gravidade', FINE_SEVERITY_OPTIONS.map((o) => o.value), ''));
    if (isDay(url.text('de'))) this.from.set(url.text('de'));
    if (isDay(url.text('ate'))) this.to.set(url.text('ate'));
    this.sort.set(url.oneOf('ordem', FINE_SORT_OPTIONS.map((o) => o.value), DEFAULT_SORT));
  }

  address(): Readonly<Record<string, string>> {
    const tile = this.tile();
    const deciding = this.status() === RESPONSIBILITY_PENDING_CHIP;
    return {
      status: this.tab() ?? '',
      cartao: deciding ? 'decidir' : tile === 'driver' ? 'motorista' : tile ? 'vencendo' : '',
      veiculo: this.car() ? '' : this.vehicle(),
      gravidade: this.severity(),
      de: this.from(),
      ate: this.to(),
      ordem: this.sort() === DEFAULT_SORT ? '' : this.sort(),
    };
  }

  request(): FineFilters {
    return {
      vehicleId: this.vehicle() || undefined,
      ...this.statusParams(),
      paidBy: this.tile() === 'driver' ? 'DRIVER' : undefined,
      dueWithinDays: this.tile() === 'dueSoon' ? DUE_SOON_DAYS : undefined,
      q: this.query().trim() || undefined,
      severity: this.severity() || undefined,
      from: this.from() || undefined,
      to: this.to() || undefined,
      sort: this.sort(),
    };
  }

  /** "A decidir" vira `responsibilityPending=true`; os outros valores são o status. */
  private statusParams(): { status?: FineStatus; responsibilityPending?: true } {
    const value = this.status();
    if (value === RESPONSIBILITY_PENDING_CHIP) return { responsibilityPending: true };
    return value ? { status: value } : {};
  }
}

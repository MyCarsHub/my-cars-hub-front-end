import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import {
  FilterChipGroup,
  FilterChipOption,
} from '../../components/filter-chip-group/filter-chip-group';
import { ApiErrorService } from '../../services/api-error.service';
import { OwnerAreaService } from '../../services/owner-area.service';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerFine } from '../../types/owner-area.types';
import { isOpenFine } from '../../utils/owner-area-mapping';
import { fullDate } from '../../utils/owners-view';
import { Chip, fineChip, whoPaysLabel } from './owner-area-view';
import { OwnerPageHeader } from './owner-page-header';
import { OwnerState } from './owner-state';

type FineFilter = 'OPEN' | 'ALL';

interface FineRow {
  fine: OwnerFine;
  chip: Chip;
  amount: string;
  meta: string;
  who: string;
}

/** Multas dos carros do proprietário: valor, data, status e quem paga. Em aberto primeiro. */
@Component({
  selector: 'app-owner-fines',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListGroup, ListRow, StatusChip, FilterChipGroup, OwnerPageHeader, OwnerState],
  template: `
    <app-owner-page-header title="Multas" [subtitle]="subtitle()" />

    @if (loading()) {
      <app-owner-state kind="loading" />
    } @else if (error()) {
      <app-owner-state
        kind="error"
        message="Não conseguimos carregar as multas. Confira a conexão e tente de novo."
        (retry)="load()"
      />
    } @else if (fines().length === 0) {
      <app-owner-state
        kind="empty"
        title="Nenhuma multa"
        message="Quando chegar uma multa de um dos seus carros, ela aparece aqui com quem vai pagar."
      />
    } @else {
      <app-filter-chip-group
        class="owner-rise mb-4 block"
        ariaLabel="Mostrar multas"
        [options]="filterOptions()"
        [value]="filter()"
        (selectionChange)="filter.set($event)"
      />

      @if (rows().length === 0) {
        <app-owner-state
          kind="empty"
          title="Nada em aberto"
          message="Todas as multas dos seus carros já foram pagas, recorridas ou canceladas."
        />
      } @else {
        <app-list-group class="owner-rise" style="--i: 1">
          @for (row of rows(); track row.fine.id) {
            <div appListRow data-owner-fine>
              <span class="t">
                <b class="owner-balance">{{ row.fine.description }}</b>
                <small class="owner-num">{{ row.meta }}</small>
                <small data-owner-fine-who>{{ row.who }}</small>
              </span>
              <span class="flex flex-col items-end gap-1.5">
                <span class="v owner-num font-semibold text-fg!">{{ row.amount }}</span>
                <app-status-chip [tone]="row.chip.tone" size="sm">{{ row.chip.label }}</app-status-chip>
              </span>
            </div>
          }
        </app-list-group>
      }
    }
  `,
})
export class OwnerFines implements OnInit {
  private readonly api = inject(OwnerAreaService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly fines = signal<OwnerFine[]>([]);
  protected readonly filter = signal<FineFilter>('ALL');

  private readonly open = computed(() => this.fines().filter(isOpenFine));
  protected readonly filterOptions = computed<readonly FilterChipOption<FineFilter>[]>(() => [
    { value: 'ALL', label: 'Todas', count: this.fines().length },
    { value: 'OPEN', label: 'Em aberto', count: this.open().length },
  ]);

  /** Em aberto no topo; dentro de cada grupo, a infração mais recente primeiro. */
  protected readonly rows = computed<FineRow[]>(() => {
    const source = this.filter() === 'OPEN' ? this.open() : this.fines();
    return [...source]
      .sort(
        (a, b) =>
          Number(isOpenFine(b)) - Number(isOpenFine(a)) ||
          (b.infractionDate ?? '').localeCompare(a.infractionDate ?? ''),
      )
      .map((fine) => ({
        fine,
        chip: fineChip(fine.status),
        amount: formatBRL(fine.amountCents),
        meta: [fine.plate, fine.infractionDate ? fullDate(fine.infractionDate) : null]
          .filter(Boolean)
          .join(' · '),
        who: fine.driver
          ? `${whoPaysLabel(fine.whoPays)} · motorista: ${fine.driver.name}`
          : whoPaysLabel(fine.whoPays),
      }));
  });

  protected readonly subtitle = computed(() => {
    const open = this.open();
    if (this.loading() || this.error() || this.fines().length === 0) return 'Multas dos seus carros.';
    if (open.length === 0) return 'Nenhuma em aberto.';
    const total = formatBRL(open.reduce((sum, f) => sum + f.amountCents, 0));
    return `${open.length} em aberto · ${total}`;
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.api
      .fines()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fines) => {
          this.fines.set(fines);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }
}

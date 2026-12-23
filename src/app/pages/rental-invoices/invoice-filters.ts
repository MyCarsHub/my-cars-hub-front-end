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
} from '@angular/core';
import { Subscription } from 'rxjs';

import { FilterSheet } from '../../components/core/filter-sheet/filter-sheet';
import { FilterChipGroup } from '../../components/filter-chip-group/filter-chip-group';
import { ApiErrorService } from '../../services/api-error.service';
import { RentalInvoicesService } from '../../services/rental-invoices.service';
import {
  type InvoiceFilters,
  NO_INVOICE_FILTERS,
  filterQuery,
  firstName,
  matchesSearch,
  shortName,
} from '../../utils/rental-invoices-view';

/** Os filtros da lista. O botão diz quantas cobranças vêm, já com a busca que está na tela. */
@Component({
  selector: 'app-invoice-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilterChipGroup, FilterSheet],
  template: `
    <app-filter-sheet
      [applyLabel]="applyLabel()"
      (cleared)="change(none)"
      (applied)="applied.emit(draft())"
      (closed)="closed.emit()"
    >
      <div class="grid gap-2">
        <p class="text-sm text-fg-muted" id="invoice-filter-paid">Cobrança</p>
        <app-filter-chip-group
          ariaLabelledby="invoice-filter-paid"
          [options]="paidOptions"
          [value]="draft().paid"
          (selectionChange)="change({ paid: $event })"
        />
      </div>
      <div class="grid gap-2">
        <p class="text-sm text-fg-muted" id="invoice-filter-driver">Motorista</p>
        <app-filter-chip-group
          ariaLabelledby="invoice-filter-driver"
          [options]="driverOptions()"
          [value]="draft().driverId"
          (selectionChange)="change({ driverId: $event })"
        />
      </div>
      <div class="grid gap-2">
        <p class="text-sm text-fg-muted" id="invoice-filter-car">Dono do carro</p>
        <app-filter-chip-group
          ariaLabelledby="invoice-filter-car"
          [options]="carOptions"
          [value]="draft().car"
          (selectionChange)="change({ car: $event })"
        />
      </div>
    </app-filter-sheet>
  `,
})
export class InvoiceFilterSheet implements OnInit {
  private readonly api = inject(RentalInvoicesService);
  private readonly apiErrors = inject(ApiErrorService);

  readonly month = input.required<string>();
  /** A busca da lista: filtra aqui, nunca vai ao servidor. */
  readonly query = input('');
  readonly value = input.required<InvoiceFilters>();
  /** Quantas a lista mostra agora, com `value`. */
  readonly shown = input<number | null>(null);
  readonly drivers = input<readonly { readonly id: string; readonly name: string }[]>([]);

  readonly applied = output<InvoiceFilters>();
  readonly closed = output<void>();

  protected readonly none = NO_INVOICE_FILTERS;
  protected readonly draft = signal<InvoiceFilters>(NO_INVOICE_FILTERS);
  private readonly count = signal<number | null>(null);
  private counting = Subscription.EMPTY;

  protected readonly paidOptions = [
    { value: '' as const, label: 'Todas' },
    { value: 'pagas' as const, label: 'Pagas' },
    { value: 'vencidas' as const, label: 'Vencidas sem pagar' },
  ];
  protected readonly carOptions = [
    { value: '' as const, label: 'Todos' },
    { value: 'locadora' as const, label: 'Da locadora' },
    { value: 'terceiros' as const, label: 'De terceiros' },
  ];
  /** Só o primeiro nome; com dois iguais, o segundo nome também. */
  protected readonly driverOptions = computed(() => {
    const drivers = this.drivers();
    const twice = (name: string): boolean =>
      drivers.filter((d) => firstName(d.name) === firstName(name)).length > 1;
    return [
      { value: '', label: 'Todos' },
      ...drivers.map((d) => ({
        value: d.id,
        label: twice(d.name) ? shortName(d.name) : firstName(d.name),
      })),
    ];
  });
  protected readonly applyLabel = computed(() => {
    const count = this.count();
    if (count === null) return 'Ver cobranças';
    if (count === 0) return 'Nenhuma cobrança';
    return `Ver ${count} ${count === 1 ? 'cobrança' : 'cobranças'}`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.counting.unsubscribe());
  }

  ngOnInit(): void {
    this.draft.set(this.value());
    this.count.set(this.shown());
  }

  protected change(patch: Partial<InvoiceFilters>): void {
    this.draft.update((draft) => ({ ...draft, ...patch }));
    this.count.set(null);
    this.counting.unsubscribe();
    this.counting = this.api
      .month({ month: this.month(), ...filterQuery(this.draft()) })
      .subscribe({
        next: (page) =>
          this.count.set(page.items.filter((item) => matchesSearch(item, this.query())).length),
        // Sem a contagem o botão segue valendo, só não diz quantas.
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }
}

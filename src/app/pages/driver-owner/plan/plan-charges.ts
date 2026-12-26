import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import type { BillingInvoice } from '../../../types/billing.types';
import type { DriverLookup } from '../../../types/driver-fine.types';
import { ddmmyyyy } from '../../driver-finance/driver-finance.calc';
import { dayOf } from './plan-view';

const PAGE = 50;

const INVOICE_STATUS: Readonly<Record<string, string>> = {
  PAID: 'Paga',
  OPEN: 'Em aberto',
  VOID: 'Cancelada',
  UNCOLLECTIBLE: 'Não paga',
};

/** Everything the plan charged him: the invoices, and each paid lookup of fines, by date and amount. */
@Component({
  selector: 'app-plan-charges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlPipe, Button, Icon, ListChevron, ListGroup, ListRow, LoadFailed],
  host: { class: 'block empty:hidden' },
  template: `
    @if (bills().length) {
      <app-list-group heading="Faturas" data-plan-invoices>
        @for (bill of bills(); track bill.ref) {
          @if (bill.url; as url) {
            <a appListRow [href]="url" target="_blank" rel="noopener noreferrer">
              <app-icon name="file" [size]="24" class="shrink-0" />
              <span class="t"><b>{{ bill.day }}</b><small>{{ bill.status }}</small></span>
              <span class="v">{{ bill.amountCents | brl }}</span>
              <app-list-chevron />
            </a>
          } @else {
            <div appListRow>
              <app-icon name="file" [size]="24" class="shrink-0" />
              <span class="t"><b>{{ bill.day }}</b><small>{{ bill.status }}</small></span>
              <span class="v">{{ bill.amountCents | brl }}</span>
            </div>
          }
        }
      </app-list-group>
    }
    @if (paid().length) {
      <app-list-group heading="Buscas de multas pagas" data-plan-lookups>
        @for (item of paid(); track item.id) {
          <div appListRow>
            <app-icon name="search" [size]="24" class="shrink-0" />
            <span class="t"><b>{{ day(item) }}</b><small>Na fatura seguinte do plano</small></span>
            <span class="v">{{ item.priceCents | brl }}</span>
          </div>
        }
      </app-list-group>
      @if (more()) {
        <button type="button" appButton="neutral" class="mt-3" data-lookups-more [phase]="reading() ? 'busy' : 'idle'" (click)="read()">
          Ver mais buscas
        </button>
      }
    }
    @if (failed()) {
      <app-load-failed message="Não foi possível carregar as buscas pagas." [canGoBack]="false" (retry)="read()" />
    }
  `,
})
export class PlanCharges {
  readonly invoices = input.required<readonly BillingInvoice[]>();

  private readonly fines = inject(DriverFinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly lookups = signal<readonly DriverLookup[]>([]);
  private readonly next = signal(0);
  protected readonly more = signal(false);
  protected readonly failed = signal(false);
  protected readonly reading = signal(false);

  protected readonly paid = computed(() => this.lookups().filter((item) => item.priceCents > 0));
  protected readonly bills = computed(() =>
    this.invoices().map((bill) => {
      const day = dayOf(bill.createdAt);
      return {
        ref: bill.ref,
        day: day ? ddmmyyyy(day) : 'Fatura do plano',
        status: INVOICE_STATUS[bill.status] ?? 'Em análise',
        amountCents: bill.amountCents,
        url: bill.hostedUrl ?? bill.pdfUrl,
      };
    }),
  );

  constructor() {
    this.read();
  }

  protected day(item: DriverLookup): string {
    return ddmmyyyy(item.date);
  }

  protected read(): void {
    if (this.reading()) return;
    this.reading.set(true);
    this.failed.set(false);
    this.fines
      .lookupHistory(this.next(), PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ content, page, size, total }) => {
          this.reading.set(false);
          this.lookups.update((seen) => [...seen, ...content]);
          this.next.set(page + 1);
          this.more.set((page + 1) * size < total);
          // A page made only of free ones shows nothing: go on until a paid one or the end.
          if (!this.paid().length && this.more()) this.read();
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.reading.set(false);
          // 404: a server that has no lookup for drivers yet, so there is nothing to list.
          this.failed.set(parseApiError(err).status !== 404);
        },
      });
  }
}

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { tap } from 'rxjs';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { BillingService } from '../../../services/billing.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import type { BillingInvoice } from '../../../types/billing.types';
import type { DriverLookup } from '../../../types/driver-fine.types';
import { httpsLink } from '../../../utils/https-link';
import { serviceInvoiceNote } from '../../../utils/service-invoice-note';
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
  imports: [ActionsMenu, BrlPipe, Button, DataListMenuItem, Icon, ListGroup, ListRow, LoadFailed],
  host: { class: 'block empty:hidden' },
  template: `
    @if (bills().length) {
      <app-list-group heading="Faturas" data-plan-invoices>
        <ul class="m-0 list-none p-0">
          @for (bill of bills(); track bill.ref) {
            <li>
              <div appListRow data-bill>
                <app-icon name="file" [size]="24" class="shrink-0" />
                <span class="t">
                  <b>{{ bill.day }}</b><small>{{ bill.status }}</small>
                  @if (bill.noteText; as text) {<small data-bill-note>{{ text }}</small>}
                </span>
                <span class="v">{{ bill.amountCents | brl }}</span>
                <span class="-mr-2 grid size-11 shrink-0 place-items-center">
                  @if (bill.hasNote || bill.url) {
                    <app-actions-menu
                      [label]="'Ações: ' + bill.name"
                      [heading]="bill.name"
                      [subtitle]="bill.amountCents | brl"
                    >
                      @if (bill.hasNote) {
                        <button type="button" dataListMenuItem data-bill-open-note (click)="openNote(bill)">
                          <app-icon name="download" [size]="24" /> Baixar nota fiscal
                        </button>
                      }
                      @if (bill.url; as url) {
                        <button type="button" dataListMenuItem data-bill-open (click)="external.openExternal(url)">
                          <app-icon [name]="bill.toPay ? 'card' : 'receipt'" [size]="24" />
                          {{ bill.toPay ? 'Pagar fatura' : 'Ver fatura' }}
                        </button>
                      }
                    </app-actions-menu>
                  }
                </span>
              </div>
            </li>
          }
        </ul>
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

  private readonly billing = inject(BillingService);
  private readonly preview = inject(DocumentPreviewService);
  protected readonly external = inject(ExternalNavigationService);
  private readonly fines = inject(DriverFinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly lookups = signal<readonly DriverLookup[]>([]);
  private readonly next = signal(0);
  protected readonly more = signal(false);
  protected readonly failed = signal(false);
  protected readonly reading = signal(false);

  protected readonly paid = computed(() => this.lookups().filter((item) => item.priceCents > 0));
  /** Notes that were there when the page was read and are not anymore: cancelled meanwhile. */
  private readonly gone = signal<ReadonlySet<string>>(new Set());
  protected readonly bills = computed(() =>
    this.invoices().map((bill) => {
      const day = dayOf(bill.createdAt);
      // A note that was cancelled meanwhile: what the server said when the page opened is not true.
      const now = this.gone().has(bill.ref)
        ? { ...bill, serviceInvoiceAvailable: false, serviceInvoiceState: undefined }
        : bill;
      const payPage = httpsLink(bill.hostedUrl);
      return {
        ref: bill.ref,
        day: day ? ddmmyyyy(day) : 'Fatura do plano',
        name: day ? `Fatura de ${ddmmyyyy(day)}` : 'Fatura do plano',
        status: INVOICE_STATUS[bill.status] ?? 'Em análise',
        amountCents: bill.amountCents,
        url: payPage ?? httpsLink(bill.pdfUrl),
        toPay: bill.status === 'OPEN' && payPage !== null,
        hasNote: !!now.serviceInvoiceAvailable,
        noteText: serviceInvoiceNote(now),
      };
    }),
  );

  constructor() {
    this.read();
  }

  protected day(item: DriverLookup): string {
    return ddmmyyyy(item.date);
  }

  /** The PDF opens in the document viewer of the app, which downloads it. */
  protected openNote({ ref, day, name }: { ref: string; day: string; name: string }): void {
    this.preview.open({
      source: () =>
        this.billing.serviceInvoiceUrl(ref).pipe(
          tap({
            error: (err: unknown) => {
              if (parseApiError(err).status === 404) this.gone.update((refs) => new Set(refs).add(ref));
            },
          }),
        ),
      fileName: `nota-fiscal-${day.replace(/\W+/g, '-').toLowerCase()}.pdf`,
      title: 'Nota fiscal',
      caption: name,
      errorMessage: 'Não foi possível abrir a nota fiscal. Tente de novo.',
    });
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

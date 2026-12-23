import { HttpContext } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { LinkedFinesCard } from '../../../components/fines/linked-fines-card';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { AdjustmentsService } from '../../../services/adjustments.service';
import { isNoAccess } from '../../../services/api-error';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { FinesService } from '../../../services/fines.service';
import { InspectionsService } from '../../../services/inspections.service';
import type { Adjustment } from '../../../types/adjustment.types';
import type { RentalListItemDto, RentalResponseDto } from '../../../types/rental.types';
import { adjustmentStatusMeta } from '../../../utils/adjustments-view';
import { shortDate } from '../../../utils/owners-view';
import { periodWord, periodWordPlural } from '../../rentals/charges-flex/charges-flex';
import { progressUnits } from '../../rentals/components/rental-charges-card/rental-charge-rows';

/** `null` = o acesso da pessoa não cobre a leitura: ela não vê a linha. `'failed'` = pode tentar de novo. */
type Answer<T> = T | 'failed' | null;

interface Row {
  readonly key: string;
  readonly icon: IconName;
  readonly title: string;
  readonly detail: string;
  readonly cents?: number;
  readonly late?: boolean;
  readonly link?: readonly unknown[];
  readonly query?: Readonly<Record<string, string>>;
  /** Abre a folha com a lista, em vez de outra página. */
  readonly sheet?: 'fines' | 'adjustments';
  readonly retry?: () => void;
  readonly loading?: boolean;
}

/** A linha diz a própria falha: nenhum aviso geral por cima dela. */
const OWNED = new HttpContext().set(OWNED_HTTP_ERRORS, true);

/** Quantas multas e ajustes a página lê para contar. */
const READ = 50;

function answer<T>(source: Observable<T>): Observable<Answer<T>> {
  return source.pipe(
    map((value): Answer<T> => value),
    catchError((err: unknown) => of<Answer<T>>(isNoAccess(err) ? null : 'failed')),
  );
}

/**
 * Tudo que é do motorista, a um toque: aluguéis, pagamentos, ajustes, multas e vistorias. Cada linha
 * diz o resumo e abre a página da coisa; multas e ajustes, que não têm página por motorista, abrem
 * a lista numa folha. Um valor só aparece quando ele veio pronto do servidor.
 */
@Component({
  selector: 'app-driver-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BottomSheet, BrlPipe, Icon, LinkedFinesCard, ListChevron, ListGroup, ListRow, RouterLink, StatusChip,
  ],
  // Sem permissão em nada, não sobra um cartão só com o título.
  host: { '[class]': "rows().length ? 'block' : 'hidden'" },
  template: `
    <app-list-group heading="Histórico" headInside>
      @for (row of rows(); track row.key) {
        @if (row.loading) {
          <div appListRow [attr.data-history]="row.key" aria-busy="true">
            <span class="tile"><app-icon [name]="row.icon" [size]="20" /></span>
            <span class="t"><b>{{ row.title }}</b>
              <span class="mt-1 block h-4 w-28 rounded-lg bg-placeholder-fill animate-pulse motion-reduce:animate-none"></span>
            </span>
          </div>
        } @else if (row.link; as link) {
          <a appListRow [routerLink]="link" [queryParams]="row.query" [attr.data-history]="row.key">
            <span class="tile"><app-icon [name]="row.icon" [size]="20" /></span>
            <span class="t"><b>{{ row.title }}</b><small>{{ row.detail }}</small></span>
            @if (row.cents !== undefined) {
              <span class="v flex flex-col items-end gap-1" [class.text-fg!]="row.late"
                >{{ row.cents | brl }}
                @if (row.late) { <app-status-chip size="sm" tone="red">Atrasada</app-status-chip> }
              </span>
            }
            <app-list-chevron />
          </a>
        } @else if (row.sheet || row.retry) {
          <button type="button" appListRow [attr.data-history]="row.key" (click)="press(row)">
            <span class="tile"><app-icon [name]="row.icon" [size]="20" /></span>
            <span class="t"><b>{{ row.title }}</b><small>{{ row.detail }}</small></span>
            @if (row.retry) {
              <span class="v add">Tentar de novo</span>
            } @else {
              @if (row.cents !== undefined) {
                <span class="v flex flex-col items-end gap-1" [class.text-fg!]="row.late"
                  >{{ row.cents | brl }}
                  @if (row.late) { <app-status-chip size="sm" tone="red">Atrasada</app-status-chip> }
                </span>
              }
              <app-list-chevron />
            }
          </button>
        } @else {
          <div appListRow [attr.data-history]="row.key">
            <span class="tile"><app-icon [name]="row.icon" [size]="20" /></span>
            <span class="t"><b>{{ row.title }}</b><small>{{ row.detail }}</small></span>
          </div>
        }
      }
    </app-list-group>

    @if (sheet() === 'fines') {
      <app-bottom-sheet title="Multas" (closed)="sheet.set(null)">
        <app-linked-fines-card [driverId]="driverId()" inSheet />
      </app-bottom-sheet>
    } @else if (sheet() === 'adjustments') {
      <app-bottom-sheet title="Ajustes deste mês" (closed)="sheet.set(null)">
        <app-list-group flat>
          @for (a of monthAdjustments(); track a.id) {
            <a appListRow [routerLink]="['/ajustes', a.id]" data-adjustment>
              <span class="t"><b>{{ a.description }}</b><small>{{ due(a) }} em {{ day(a.dueDate) }}</small></span>
              <span class="v flex flex-col items-end gap-1"
                >{{ a.amountCents | brl }}
                <app-status-chip size="sm" [tone]="meta(a).tone">{{ meta(a).label }}</app-status-chip>
              </span>
              <app-list-chevron />
            </a>
          }
        </app-list-group>
      </app-bottom-sheet>
    }
  `,
})
export class DriverHistory {
  private readonly finesService = inject(FinesService);
  private readonly adjustmentsService = inject(AdjustmentsService);
  private readonly inspectionsService = inject(InspectionsService);

  readonly driverId = input.required<string>();
  /** `undefined` = lendo, `'failed'` = não deu, `null` = sem permissão. */
  readonly rentals = input.required<Answer<readonly RentalListItemDto[]> | undefined>();
  readonly rentalsTotal = input(0);
  /** O aluguel em curso (ou reservado) com as cobranças. */
  readonly detail = input<RentalResponseDto | null>(null);
  readonly today = input.required<string>();
  readonly retryRentals = output<void>();

  protected readonly sheet = signal<'fines' | 'adjustments' | null>(null);
  protected readonly day = shortDate;

  private readonly fines = rxResource({
    params: () => this.driverId(),
    stream: ({ params }) =>
      answer(this.finesService.query({ driverId: params, sort: 'infraction_date_desc', page: 0, size: READ }, OWNED)),
  });
  /** O servidor lê os ajustes por mês: a linha é a do mês corrente. */
  private readonly adjustments = rxResource({
    params: () => ({ driverId: this.driverId(), month: this.today().slice(0, 7) }),
    stream: ({ params }) =>
      answer(this.adjustmentsService.list({ ...params, status: 'ALL', q: '', page: 0, size: READ }, OWNED)),
  });
  /** O servidor não filtra vistoria por motorista: vale a última do aluguel à vista. */
  private readonly inspections = rxResource({
    params: () => this.detail()?.id,
    stream: ({ params }) =>
      answer(this.inspectionsService.peek({ rentalId: params, sort: 'date,desc', page: 0, size: 1 }, OWNED)),
  });

  protected readonly monthAdjustments = computed<readonly Adjustment[]>(() => {
    const res = this.adjustments.value();
    return res && res !== 'failed' ? (res.page?.content ?? []) : [];
  });

  protected readonly rows = computed<Row[]>(() =>
    [this.rentalsRow(), this.paymentsRow(), this.adjustmentsRow(), this.finesRow(), this.inspectionsRow()].filter(
      (row): row is Row => row !== null,
    ),
  );

  private rentalsRow(): Row | null {
    const base = { key: 'rentals', icon: 'key', title: 'Aluguéis' } as const;
    const list = this.rentals();
    if (list === undefined) return { ...base, detail: '', loading: true };
    if (list === null) return null;
    if (list === 'failed') return { ...base, detail: 'Não foi possível carregar.', retry: () => this.retryRentals.emit() };
    if (list.length === 0) return { ...base, detail: 'Este motorista ainda não teve aluguéis.' };
    const active = list.filter((r) => r.status === 'ACTIVE').length;
    const reserved = list.filter((r) => r.status === 'RESERVED').length;
    const total = Math.max(this.rentalsTotal(), list.length);
    const parts = [
      active ? `${active} ${active === 1 ? 'ativo' : 'ativos'}` : '',
      reserved ? `${reserved} ${reserved === 1 ? 'reservado' : 'reservados'}` : '',
      total > active + reserved ? `${total} no total` : '',
    ].filter(Boolean);
    return {
      ...base,
      detail: parts.join(', '),
      link: ['/alugueis'],
      query: { driverId: this.driverId() },
    };
  }

  private paymentsRow(): Row | null {
    const rental = this.detail();
    if (!rental) return null;
    const units = progressUnits((rental.charges ?? []).filter((c) => c.kind !== 'CAUCAO'));
    if (units.length === 0) return null;
    const paid = units.filter((unit) => unit.every((c) => c.status === 'PAID')).length;
    const word = paid === 1 ? periodWord(rental.billingFrequency).toLowerCase() : periodWordPlural(rental.billingFrequency);
    const end = rental.billingFrequency === 'WEEKLY' ? 'paga' : 'pago';
    return {
      key: 'payments',
      icon: 'money',
      title: 'Pagamentos',
      detail: paid === 0 ? 'Nenhum pagamento ainda' : `${paid} ${word} ${end}${paid === 1 ? '' : 's'}`,
      link: ['/alugueis', rental.id],
    };
  }

  private adjustmentsRow(): Row | null {
    const base = { key: 'adjustments', icon: 'money', title: 'Ajustes' } as const;
    if (this.adjustments.isLoading()) return { ...base, detail: '', loading: true };
    const res = this.adjustments.value();
    if (!res) return null;
    if (res === 'failed') return { ...base, detail: 'Não foi possível carregar.', retry: () => this.adjustments.reload() };
    const all = this.monthAdjustments();
    if (all.length === 0) return { ...base, detail: 'Nenhum neste mês' };
    const open = all.filter((a) => this.meta(a).open);
    const late = open.filter((a) => this.meta(a).key === 'PAST_DUE');
    const only = late.length === 1 ? late[0] : late.length === 0 && open.length === 1 ? open[0] : null;
    if (only) {
      return {
        ...base,
        detail: `${only.description}, ${late.length ? 'venceu' : 'vence'} em ${shortDate(only.dueDate)}`,
        cents: only.amountCents,
        late: late.length === 1,
        ...(all.length === 1 ? { link: ['/ajustes', only.id] } : { sheet: 'adjustments' as const }),
      };
    }
    const detail = late.length
      ? `${late.length} atrasados neste mês`
      : open.length
        ? `${open.length} em aberto neste mês`
        : `${all.length} neste mês, nada em aberto`;
    return { ...base, detail, sheet: 'adjustments' };
  }

  private finesRow(): Row | null {
    const base = { key: 'fines', icon: 'fine', title: 'Multas' } as const;
    if (this.fines.isLoading()) return { ...base, detail: '', loading: true };
    const res = this.fines.value();
    if (!res) return null;
    if (res === 'failed') return { ...base, detail: 'Não foi possível carregar.', retry: () => this.fines.reload() };
    const all = res.content ?? [];
    const total = res.total ?? all.length;
    if (total === 0) return { ...base, detail: 'Nenhuma multa ligada a este motorista.' };
    const open = all.filter((f) => f.status === 'PENDING');
    return {
      ...base,
      detail: open.length ? `${open.length} em aberto` : `${total} no total, nenhuma em aberto`,
      cents: open.length === 1 ? open[0].amountCents : undefined,
      sheet: 'fines',
    };
  }

  private inspectionsRow(): Row | null {
    const base = { key: 'inspections', icon: 'camera', title: 'Vistorias' } as const;
    if (!this.detail()) return null;
    if (this.inspections.isLoading()) return { ...base, detail: '', loading: true };
    const res = this.inspections.value();
    if (!res) return null;
    if (res === 'failed') return { ...base, detail: 'Não foi possível carregar.', retry: () => this.inspections.reload() };
    const last = res.content?.[0];
    return last
      ? { ...base, detail: `Última em ${shortDate(last.performedAt)}`, link: ['/vistorias', last.id] }
      : { ...base, detail: 'Nenhuma neste aluguel' };
  }

  protected press(row: Row): void {
    if (row.retry) row.retry();
    else this.sheet.set(row.sheet ?? null);
  }

  protected due(a: Adjustment): string {
    const { open, key } = this.meta(a);
    return !open ? 'Vencimento' : key === 'PAST_DUE' ? 'Venceu' : 'Vence';
  }

  protected meta(a: Adjustment) {
    return adjustmentStatusMeta(a.status, a.dueDate, this.today());
  }
}

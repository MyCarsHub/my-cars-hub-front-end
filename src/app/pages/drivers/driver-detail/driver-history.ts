import { HttpContext } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { LinkedFinesCard } from '../../../components/fines/linked-fines-card';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { AccessService } from '../../../services/access.service';
import { AdjustmentsService } from '../../../services/adjustments.service';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { FinesService } from '../../../services/fines.service';
import { InspectionsService } from '../../../services/inspections.service';
import type { DriverDebtDto } from '../../../types/charge-resolution.types';
import type { Adjustment } from '../../../types/adjustment.types';
import type { RentalListItemDto, RentalResponseDto } from '../../../types/rental.types';
import { adjustmentStatusMeta } from '../../../utils/adjustments-view';
import { fullDate, shortDate } from '../../../utils/owners-view';
import { rentalStatusMeta } from '../../../utils/status-maps';
import { periodWord, periodWordPlural } from '../../rentals/charges-flex/charges-flex';
import { progressUnits } from '../../rentals/components/rental-charges-card/rental-charge-rows';
import { type Answer, answer } from './answer';
import { DriverDebtSheet, debtDetail } from './driver-debt';
import { rentalCar } from './rental-car';

type Sheet = 'rentals' | 'debt' | 'fines' | 'adjustments';

interface Row {
  readonly key: string;
  readonly icon: IconName;
  readonly title: string;
  readonly detail: string;
  readonly cents?: number;
  readonly late?: boolean;
  /** O valor na cor do texto, como o que está atrasado. */
  readonly strong?: boolean;
  readonly link?: readonly unknown[];
  /** Abre a folha com a lista, em vez de outra página. */
  readonly sheet?: Sheet;
  readonly retry?: () => void;
  readonly loading?: boolean;
}

/** A linha diz a própria falha: nenhum aviso geral por cima dela. */
const OWNED = new HttpContext().set(OWNED_HTTP_ERRORS, true);

/** Quantas multas e ajustes a página lê para contar. */
const READ = 50;

/** Quantos aluguéis a folha mostra antes do "Ver todos". */
const LAST = 5;

/**
 * Tudo que é do motorista, a um toque: aluguéis, pagamentos, ajustes, multas e vistorias. Cada linha
 * diz o resumo e abre a página da coisa; aluguéis, multas e ajustes, que são vários, abrem a lista
 * numa folha. Um valor só aparece quando ele veio pronto do servidor.
 */
@Component({
  selector: 'app-driver-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BottomSheet, BrlPipe, Button, DriverDebtSheet, Icon, LinkedFinesCard, ListChevron, ListGroup, ListRow, RouterLink, StatusChip,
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
          <a appListRow [routerLink]="link" [attr.data-history]="row.key">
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
                <span class="v flex flex-col items-end gap-1" [class.text-fg!]="row.late || row.strong"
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

    @if (sheet() === 'rentals') {
      <app-bottom-sheet title="Últimos aluguéis" (closed)="sheet.set(null)">
        <app-list-group flat class="-mx-card">
          @for (r of lastRentals(); track r.id) {
            <a appListRow [routerLink]="['/alugueis', r.id]" data-last-rental>
              <span class="t"><b>{{ date(r.startDate) }} a {{ date(r.endDate) }}</b><small>{{ car(r) }}</small></span>
              <span class="v flex flex-col items-end gap-1">
                @if (r.totalAmount != null) { {{ r.totalAmount | brl }} }
                <app-status-chip size="sm" [colorClass]="status(r).chip">{{ status(r).label }}</app-status-chip>
              </span>
              <app-list-chevron />
            </a>
          }
        </app-list-group>
        <div sheetFooter>
          <a appButton="neutral" class="w-full" [routerLink]="['/alugueis']" [queryParams]="{ driverId: driverId() }"
            data-all-rentals>Ver todos</a>
        </div>
      </app-bottom-sheet>
    } @else if (sheet() === 'debt' && openDebt()) {
      <app-driver-debt-sheet [debt]="openDebt()!" [driverName]="driverName()" (closed)="sheet.set(null)" />
    } @else if (sheet() === 'fines') {
      <app-bottom-sheet title="Multas" (closed)="sheet.set(null)">
        <app-linked-fines-card [driverId]="driverId()" inSheet />
      </app-bottom-sheet>
    } @else if (sheet() === 'adjustments') {
      <app-bottom-sheet title="Ajustes deste mês" (closed)="sheet.set(null)">
        <app-list-group flat class="-mx-card">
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
  private readonly access = inject(AccessService);
  private readonly finesService = inject(FinesService);
  private readonly adjustmentsService = inject(AdjustmentsService);
  private readonly inspectionsService = inject(InspectionsService);

  readonly driverId = input.required<string>();
  /** `undefined` = lendo, `'failed'` = não deu, `null` = sem permissão. */
  readonly rentals = input.required<Answer<readonly RentalListItemDto[]> | undefined>();
  readonly rentalsTotal = input(0);
  /** O aluguel em curso, ou o reservado. */
  readonly rental = input<RentalListItemDto | null>(null);
  /** O mesmo aluguel com as cobranças. */
  readonly detail = input<Answer<RentalResponseDto>>(null);
  readonly today = input.required<string>();
  /** O que ele deve de cobranças; `null` sem acesso, sem a leitura no servidor ou sem dívida. */
  readonly debt = input<Answer<DriverDebtDto>>(null);
  readonly driverName = input('');
  readonly retryRentals = output<void>();
  readonly retryDebt = output<void>();

  protected readonly sheet = signal<Sheet | null>(null);
  protected readonly day = shortDate;
  protected readonly date = fullDate;
  protected readonly car = rentalCar;

  protected readonly lastRentals = computed<readonly RentalListItemDto[]>(() => {
    const list = this.rentals();
    return list && list !== 'failed' ? list.slice(0, LAST) : [];
  });

  private readonly fines = rxResource({
    params: () => this.driverId(),
    stream: ({ params }) =>
      answer(this.finesService.query({ driverId: params, sort: 'infraction_date_desc', page: 0, size: READ }, OWNED)),
  });
  /** O servidor lê os ajustes por mês: a linha é a do mês corrente. */
  private readonly adjustments = rxResource({
    // Without the area nothing is asked, and the row does not exist.
    params: () =>
      this.access.canSee('CHARGES') ? { driverId: this.driverId(), month: this.today().slice(0, 7) } : undefined,
    stream: ({ params }) =>
      answer(this.adjustmentsService.list({ ...params, status: 'ALL', q: '', page: 0, size: READ }, OWNED)),
  });
  /** O servidor não filtra vistoria por motorista: vale a última do aluguel à vista. */
  private readonly inspections = rxResource({
    params: () => this.rental()?.id,
    stream: ({ params }) =>
      answer(this.inspectionsService.peek({ rentalId: params, sort: 'date,desc', page: 0, size: 1 }, OWNED)),
  });

  protected readonly monthAdjustments = computed<readonly Adjustment[]>(() => {
    const res = this.adjustments.value();
    return res && res !== 'failed' ? (res.page?.content ?? []) : [];
  });

  protected readonly rows = computed<Row[]>(() =>
    [this.rentalsRow(), this.debtRow(), this.paymentsRow(), this.adjustmentsRow(), this.finesRow(), this.inspectionsRow()].filter(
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
      sheet: 'rentals',
    };
  }

  protected readonly openDebt = computed(() => {
    const debt = this.debt();
    return debt && debt !== 'failed' && debt.totalCents > 0 ? debt : null;
  });

  private debtRow(): Row | null {
    const base = { key: 'debt', icon: 'receipt', title: 'Dívida em aberto' } as const;
    if (this.debt() === 'failed') {
      return { ...base, detail: 'Não foi possível carregar.', retry: () => this.retryDebt.emit() };
    }
    const debt = this.openDebt();
    return debt && { ...base, detail: debtDetail(debt), cents: debt.totalCents, strong: true, sheet: 'debt' };
  }

  private paymentsRow(): Row | null {
    const base = { key: 'payments', icon: 'money', title: 'Pagamentos' } as const;
    const rental = this.detail();
    // Enquanto os aluguéis estão sendo lidos, a linha deles já diz que está lendo.
    if (!rental || this.rentals() === undefined) return null;
    if (rental === 'failed') return { ...base, detail: 'Não foi possível carregar.', retry: () => this.retryRentals.emit() };
    const units = progressUnits((rental.charges ?? []).filter((c) => c.kind !== 'CAUCAO'));
    if (units.length === 0) return null;
    const paid = units.filter((unit) => unit.every((c) => c.status === 'PAID')).length;
    const word = paid === 1 ? periodWord(rental.billingFrequency).toLowerCase() : periodWordPlural(rental.billingFrequency);
    const end = rental.billingFrequency === 'WEEKLY' ? 'paga' : 'pago';
    return {
      ...base,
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
    const base = { key: 'fines', icon: 'alert', title: 'Multas' } as const;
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
    if (!this.rental()) return null;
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

  protected status(rental: RentalListItemDto) {
    return rentalStatusMeta(rental.status);
  }

  protected due(a: Adjustment): string {
    const { open, key } = this.meta(a);
    return !open ? 'Vencimento' : key === 'PAST_DUE' ? 'Venceu' : 'Vence';
  }

  protected meta(a: Adjustment) {
    return adjustmentStatusMeta(a.status, a.dueDate, this.today());
  }
}

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../components/core/icon/icon';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { VehicleThumb } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import type { RentalInvoiceItem } from '../../types/rental-invoice.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import {
  NO_DRIVER,
  carLine,
  carModel,
  chargeMoment,
  chargeStateLine,
  invoiceChip,
  itemKey,
  markLine,
  periodLine,
  shortName,
} from '../../utils/rental-invoices-view';
import { mediaQuerySignal } from '../../utils/viewport';
import { invoiceFixes } from './invoice-fixes';
import type { NoteStep } from './invoice-note';

/** Com a tabela na tela e sem largura para a coluna do carro. */
const NARROW_TABLE = '(min-width: 64rem) and (max-width: 79.99rem)';

/** As cobranças do mês: cartões no celular e no tablet, tabela no computador. */
@Component({
  selector: 'app-invoice-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    Icon,
    RouterLink,
    StatusChip,
    VehicleThumb,
  ],
  host: { class: 'block' },
  templateUrl: './invoice-list.html',
})
export class InvoiceList {
  readonly rows = input.required<readonly RentalInvoiceItem[]>();
  readonly loading = input(false);
  readonly canManage = input(false);
  /** Com a nota aberta ao lado. */
  readonly beside = input(false);
  readonly selectedKey = input<string | null>(null);
  readonly opened = output<{ item: RentalInvoiceItem; step: NoteStep }>();
  readonly undo = output<RentalInvoiceItem>();

  private readonly missingNotice = invoiceFixes();
  private readonly today = todayInBusinessTz();
  private readonly narrow = mediaQuerySignal(NARROW_TABLE);
  protected readonly tight = computed(() => this.beside() || this.narrow());

  /** Tabela estreita (nota ao lado, ou janela pequena): sai a coluna do carro, e a placa vai sob o nome. */
  protected readonly columns = computed<readonly DataListColumn<RentalInvoiceItem>[]>(() => {
    const compact = this.tight();
    const all: (DataListColumn<RentalInvoiceItem> | null)[] = [
      { key: 'driver', header: 'Motorista', value: (r) => r.driver.name, primary: true },
      compact
        ? null
        : { key: 'car', header: 'Carro', value: (r) => carLine(r), card: 'below', optional: true },
      {
        key: 'charge',
        header: 'Cobrança',
        value: (r) => chargeMoment(r, this.today).main,
        card: 'none',
      },
      {
        key: 'amount',
        header: 'Valor',
        kind: 'money-cents',
        value: (r) => r.amountCents,
        end: true,
        nowrap: true,
        card: 'end',
      },
      { key: 'note', header: 'Nota', value: (r) => invoiceChip(r).label, card: 'line' },
    ];
    return all.filter((c) => c !== null);
  });
  protected readonly rowId = (r: RentalInvoiceItem): string => itemKey(r);
  protected readonly rowMenu = (): boolean => this.canManage();
  protected readonly actionsLabel = (r: RentalInvoiceItem): string =>
    `Ações da cobrança de ${shortName(r.driver.name)}`;
  protected readonly menuHeader = (r: RentalInvoiceItem): DataListMenuHeader => ({
    heading: shortName(r.driver.name),
    subtitle: carLine(r),
    photo: r.vehicle.photoUrl,
  });

  protected open(item: RentalInvoiceItem, step: NoteStep = 'note'): void {
    this.opened.emit({ item, step });
  }

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRow(row: unknown): RentalInvoiceItem {
    return row as RentalInvoiceItem;
  }

  protected nameOf(r: RentalInvoiceItem, card: boolean): string {
    return card || this.tight() ? shortName(r.driver.name) : (r.driver.name ?? NO_DRIVER);
  }

  protected moment(r: RentalInvoiceItem): { main: string; detail: string | null } {
    const { main, detail } = chargeMoment(r, this.today);
    return { main, detail: this.beside() ? null : (chargeStateLine(r) ?? detail) };
  }

  /** Embaixo do nome, na linha do celular: a nota ou a data, e o que houve com a cobrança. */
  protected cardLine(r: RentalInvoiceItem): string {
    const said = markLine(r) ?? chargeMoment(r, this.today).main;
    // Sem carro, a linha de cima já diz que a cobrança foi excluída.
    const state = r.vehicle.name ? chargeStateLine(r) : null;
    return state ? `${said}. ${state}` : said;
  }

  protected fixOf(r: RentalInvoiceItem): { label: string; link: string } | null {
    if (r.mark) return null;
    const notice = this.missingNotice(r, r.missing);
    return notice?.link ? { label: notice.action, link: notice.link } : null;
  }

  protected readonly chip = invoiceChip;
  protected readonly markOf = markLine;
  protected readonly model = carModel;
  protected readonly car = carLine;
  protected readonly period = periodLine;
}

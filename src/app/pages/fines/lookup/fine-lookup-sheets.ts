import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FineLookupNowModal } from './fine-lookup-now-modal';
import { FineLookupRenavamSheet } from './fine-lookup-renavam-sheet';
import { FineLookupSheet } from './fine-lookup-sheet';
import { FineLookupSheetsController } from './fine-lookup-sheets.controller';
import { FineLookupUsageSheet } from './fine-lookup-usage-sheet';

/**
 * As folhas da busca de multas, abertas pelo `FineLookupSheetsController` do componente pai
 * (cartão da página Multas e página do Buscador nas Integrações).
 */
@Component({
  selector: 'app-fine-lookup-sheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FineLookupSheet, FineLookupUsageSheet, FineLookupNowModal, FineLookupRenavamSheet],
  template: `
    @if (c.settings(); as s) {
      @switch (c.sheet()) {
        @case ('frequency') {
          <app-fine-lookup-sheet
            [settings]="s"
            [usage]="c.usage()"
            [startAdvanced]="c.startAdvanced()"
            (saved)="c.onSaved($event)"
            (refreshed)="c.onRefreshed($event)"
            (usageRequested)="c.requestUsage()"
            (closed)="c.onSheetClosed()"
          />
        }
        @case ('usage') {
          @if (c.usage(); as u) {
            <app-fine-lookup-usage-sheet
              [usage]="u"
              [isOwner]="c.canEdit()"
              (changeCapRequested)="c.requestAdvanced()"
              (closed)="c.onSheetClosed()"
            />
          }
        }
        @case ('now') {
          @if (c.usage(); as u) {
            <app-fine-lookup-now-modal
              [usage]="u"
              [missingIds]="c.missingIds()"
              [isOwner]="c.canEdit()"
              [platformPaid]="c.platformPaid()"
              [start]="c.nowStart()"
              (closed)="c.onNowClosed($event)"
            />
          }
        }
        @case ('renavam') {
          @if (c.missingRenavam(); as miss) {
            <app-fine-lookup-renavam-sheet [vehicleIds]="miss.ids" (closed)="c.closeSheet()" />
          }
        }
      }
    }
  `,
})
export class FineLookupSheets {
  protected readonly c = inject(FineLookupSheetsController);
}

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Button } from '../../../components/core/button/button';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { DockStore, offerDockAction } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { DataListState } from '../../../components/lists/data-list/data-list-state';
import { ListKpiCards } from '../../../components/lists/list-kpis/list-kpis';
import {
  ListFilterLabel,
  ListFilterSelect,
  ListSummary,
  ListToolbar,
} from '../../../components/lists/list-toolbar/list-toolbar';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import { NotificationService } from '../../../services/notification.service';
import type { DriverFine } from '../../../types/driver-fine.types';
import { brl } from '../../driver-finance/driver-finance.calc';
import { lookupLine } from './lookup-copy';
import { LookupDesk } from './lookup-desk';
import { LookupSheet } from './lookup-sheet';
import { OwnFinePaySheet } from './own-fine-pay-sheet';
import { OwnFineRecords } from './own-fine-records';
import { OwnFineSheet } from './own-fine-sheet';
import { FINE_ORDERS, FINE_TABS, type FineOrder, type FineTab } from './own-fines.model';
import { OwnFinesStore } from './own-fines.store';

/** "Multas" (drawing `MdoMultas`) of the driver with his own car: by hand for free, or looked up. */
@Component({
  selector: 'app-own-fines-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    Button,
    ConfirmDialog,
    DataListState,
    DefaultPageLayout,
    FilterChipGroup,
    Icon,
    ListChevron,
    ListFilterLabel,
    ListFilterSelect,
    ListGroup,
    ListKpiCards,
    ListRow,
    ListSummary,
    ListToolbar,
    LookupSheet,
    OwnFinePaySheet,
    OwnFineRecords,
    OwnFineSheet,
    RouterLink,
  ],
  providers: [LookupDesk, OwnFinesStore],
  host: { class: 'block' },
  templateUrl: './own-fines-page.html',
})
export class OwnFinesPage {
  private readonly api = inject(DriverFinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly desk = inject(LookupDesk);
  protected readonly store = inject(OwnFinesStore);
  protected readonly dock = inject(DockStore);

  protected readonly noun = ['multa', 'multas'] as const;
  protected readonly tabOptions = FINE_TABS;
  protected readonly orders = FINE_ORDERS;

  protected readonly reading = signal<DriverFine | null>(null);
  protected readonly paying = signal<DriverFine | null>(null);
  protected readonly removing = signal<DriverFine | null>(null);
  protected readonly deleting = signal(false);
  protected readonly looking = signal(false);

  protected readonly lookupText = computed(() => {
    const phase = this.desk.phase();
    if (phase === 'running') return 'Buscando agora';
    if (phase === 'waiting') return 'Busca em andamento';
    if (phase === 'lost') return 'Sem resposta. Toque para conferir';
    return lookupLine(this.desk.status());
  });
  protected readonly removeText = computed(() => {
    const fine = this.removing();
    return fine ? `${fine.description}, ${brl(fine.amountCents)}. Não dá para desfazer.` : '';
  });

  constructor() {
    this.store.load();
    this.desk.read();
    offerDockAction(
      'Lançar',
      () => this.store.state() === 'ready',
      () => void this.router.navigateByUrl('/minhas-multas/nova'),
    );
    effect(() => {
      if (this.desk.finished()) untracked(() => this.store.refresh());
    });
  }

  protected setTab(value: string): void {
    this.store.show(value as FineTab);
  }

  protected setOrder(value: string): void {
    this.store.sort(value as FineOrder);
  }

  protected payFrom(fine: DriverFine): void {
    this.reading.set(null);
    this.paying.set(fine);
  }

  protected wasPaid(): void {
    this.paying.set(null);
    this.notifications.success('Multa marcada como paga.');
    this.store.refresh();
  }

  protected remove(): void {
    const fine = this.removing();
    if (!fine || this.deleting()) return;
    this.deleting.set(true);
    this.api
      .remove(fine.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.settleRemoval();
          this.notifications.success('Multa excluída.');
        },
        error: (err: unknown) => {
          this.settleRemoval();
          this.notifications.error(this.apiErrors.messageFor(err, 'Não deu para excluir agora. Tente de novo.'));
        },
      });
  }

  private settleRemoval(): void {
    this.deleting.set(false);
    this.removing.set(null);
    this.store.refresh();
  }
}

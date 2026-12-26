import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { offerPageMenu } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { SummaryGrid } from '../../../components/core/summary-grid/summary-grid';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { CarImage } from '../../../components/vehicles/car-image/car-image';
import { carLook } from '../../../components/vehicles/car-image/car-look';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { ApiErrorService } from '../../../services/api-error.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import { OwnCarService } from '../../../services/own-car.service';
import type { DriverFinesSummary } from '../../../types/driver-fine.types';
import type { OwnCar } from '../../../types/own-car.types';
import { brl, monthStart, plural } from '../../driver-finance/driver-finance.calc';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from '../../driver-finance/driver-finance.source';
import type { DriverDashboardData } from '../../driver-finance/driver-finance.types';
import { OwnCarKmSheet } from './own-car-km-sheet';
import { carTiles, dueRows, spentOn } from './own-car-page.model';
import { carLine, carName, nameSize } from './own-car.model';

/**
 * "Meu carro" (drawing `MdoMeuCarro`): the one car of the driver with his own space, the month of the
 * car in four numbers and what expires. The numbers come from `/driver/dashboard`, the same source of
 * the start page. The drawing also has the photo, the FIPE price, maintenance and financing: the
 * server has none of them for the own car yet, so they are not drawn.
 */
@Component({
  selector: 'app-own-car-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    BrlPipe,
    Button,
    CarImage,
    DataListMenuItem,
    DefaultPageLayout,
    Icon,
    KpiCard,
    ListChevron,
    ListGroup,
    ListRow,
    LoadFailed,
    OwnCarKmSheet,
    PaintedCard,
    RouterLink,
    SummaryGrid,
  ],
  templateUrl: './own-car-page.html',
})
export class OwnCarPage {
  private readonly cars = inject(OwnCarService);
  private readonly api = inject(DriverFinesService);
  private readonly finance = inject(DriverFinanceSource);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly today = inject(DRIVER_FINANCE_TODAY)();

  protected readonly car = signal<OwnCar | null>(null);
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly failure = signal('');
  protected readonly editingKm = signal(false);
  private readonly month = signal<DriverDashboardData | null>(null);
  /** The numbers did not come: a dash in the tiles and a way to ask again. */
  protected readonly monthFailed = signal(false);
  protected readonly monthLoading = signal(true);
  private readonly licenseExpiry = signal<string | null>(null);

  private readonly fines = signal<DriverFinesSummary | null>(null);
  protected readonly finesText = computed(() => {
    const fines = this.fines();
    if (!fines) return 'Lançar, buscar e ver o que vence';
    return fines.openCount
      ? `${plural(fines.openCount, 'em aberto', 'em aberto')}, ${brl(fines.openCents)}`
      : 'Nenhuma em aberto';
  });

  protected readonly title = computed(() => {
    const car = this.car();
    return car ? carName(car) : 'Meu carro';
  });
  protected readonly titleSize = computed(() => nameSize(this.title()));
  protected readonly line = computed(() => {
    const car = this.car();
    return car ? carLine(car) : '';
  });
  protected readonly look = computed(() => {
    const car = this.car();
    return car && carLook(car);
  });
  protected readonly tiles = computed(() => {
    const car = this.car();
    return car ? carTiles(car, this.month(), this.today) : [];
  });
  protected readonly dues = computed(() => {
    const car = this.car();
    return car ? dueRows(car, this.licenseExpiry(), this.today) : [];
  });
  protected readonly fuel = computed(() => spentOn(this.month(), this.today, 'FUEL'));
  protected readonly upkeep = computed(() =>
    spentOn(this.month(), this.today, 'MAINTENANCE', 'CAR_WASH'),
  );
  /** RENAVAM and state are what the fine lookup asks for. */
  protected readonly incomplete = computed(() => {
    const car = this.car();
    return !!car && (!car.renavam || !car.plateUf);
  });

  constructor() {
    offerPageMenu(() => this.car() !== null);
    this.load();
  }

  protected load(): void {
    this.state.set('loading');
    this.cars
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (car) => {
          this.car.set(car);
          this.state.set('ready');
          if (!car) return;
          this.loadMonth();
          this.loadFines();
        },
        error: (err: unknown) => {
          this.failure.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o seu carro.'));
          this.state.set('error');
        },
      });
  }

  protected loadMonth(): void {
    this.monthFailed.set(false);
    this.monthLoading.set(true);
    this.finance
      .dashboard(monthStart(this.today), this.today, ownedErrors())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.month.set(data);
          this.monthLoading.set(false);
        },
        error: () => {
          this.monthFailed.set(true);
          this.monthLoading.set(false);
        },
      });
    this.finance
      .context(ownedErrors())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ licenseExpiry }) => this.licenseExpiry.set(licenseExpiry),
        // The CNH row is a reminder; without the answer it is just not there.
        error: () => undefined,
      });
  }

  private loadFines(): void {
    this.api
      .summary()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (summary) => this.fines.set(summary),
        // The row still opens the fines; it only does not tell how many.
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }

  protected kmSaved(car: OwnCar): void {
    this.car.set(car);
    this.editingKm.set(false);
    this.notifications.success('Quilometragem atualizada.');
  }
}

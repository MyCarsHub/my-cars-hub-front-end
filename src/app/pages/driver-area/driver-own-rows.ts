import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { ListChevron, ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { DriverPlanService } from '../../services/driver-plan.service';
import { OwnCarService } from '../../services/own-car.service';
import { todayInBusinessTz } from '../../utils/business-clock';
import { carLine, carName } from '../driver-owner/car/own-car.model';
import { planView } from '../driver-owner/plan/plan-view';

/**
 * The car and the plan of the driver with his own car, on his profile. Each row opens its page. A
 * read that failed leaves the row without details: it never becomes "no car" or "no plan".
 */
@Component({
  selector: 'app-driver-own-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListChevron, ListGroup, ListRow, RouterLink, StatusChip],
  host: { class: 'block min-w-0' },
  template: `
    <app-list-group heading="Seu carro e seu plano" class="enter-up">
      <a appListRow [routerLink]="car() === null ? '/meu-carro/novo' : '/meu-carro'" data-own-car>
        @if (car(); as own) {
          <span class="t"><b>{{ own.name }}</b><small class="tabular-nums">{{ own.line }}</small></span>
        } @else if (car() === null) {
          <span class="t"><b>Cadastre o seu carro</b><small>Para ver o custo por km e o que vence</small></span>
        } @else {
          <span class="t"><b>Meu carro</b></span>
        }
        <app-list-chevron />
      </a>
      <a appListRow routerLink="/meu-plano" data-own-plan>
        <span class="t"><b>Plano</b>@if (plan()?.bar; as line) {<small>{{ line }}</small>}</span>
        @if (plan()?.chip; as chip) {
          <app-status-chip [tone]="chip === 'Ativo' ? 'green' : chip === 'Pagamento recusado' ? 'red' : 'neutral'">{{ chip }}</app-status-chip>
        }
        <app-list-chevron />
      </a>
    </app-list-group>
  `,
})
export class DriverOwnRows {
  private readonly ownCar = toSignal(
    inject(OwnCarService)
      .get()
      .pipe(catchError(() => of(undefined))),
  );
  private readonly ownPlan = toSignal(
    inject(DriverPlanService)
      .get()
      .pipe(catchError(() => of(undefined))),
  );

  protected readonly car = computed(() => {
    const car = this.ownCar();
    return car && { name: carName(car), line: carLine(car) };
  });
  protected readonly plan = computed(() => {
    const plan = this.ownPlan();
    return plan && planView(plan, todayInBusinessTz());
  });
}

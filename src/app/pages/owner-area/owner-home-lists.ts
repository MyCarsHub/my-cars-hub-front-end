import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ListGroup, ListRow } from '../../components/core/list-group/list-group';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { formatBRL } from '../../types/dashboard.types';
import { OwnerCar, OwnerFine } from '../../types/owner-area.types';
import { shortDate } from '../../utils/owners-view';
import { Chip, carChip, whoPaysLabel } from './owner-area-view';

/** Quantas linhas cada prévia mostra; o resto fica a um toque, na aba. */
export const HOME_PREVIEW_ROWS = 3;

interface CarLine {
  id: string;
  plate: string;
  line: string;
  chip: Chip;
}

interface FineLine {
  id: string;
  title: string;
  line: string;
  amount: string;
}

/**
 * As duas prévias do Início: os carros (com quem está cada um) e as multas em aberto (com
 * quem paga). Cor de status só no chip; "Ver todos" leva à aba. Sem carro, o vazio explica de
 * onde eles vêm; sem multa em aberto, a prévia de multas some (o cartão do topo já diz "Nada
 * pendente").
 */
@Component({
  selector: 'app-owner-home-lists',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ListGroup, ListRow, StatusChip],
  host: { class: 'grid gap-x-4 lg:grid-cols-2' },
  template: `
    <app-list-group heading="Seus carros" class="owner-rise" style="--i: 4" data-owner-home-cars>
      <a
        groupNote
        routerLink="/proprietario/carros"
        class="owner-press inline-flex min-h-11 items-center rounded-lg px-1.5 text-sm font-semibold
               text-primary-700 dark:text-primary-400 focus-visible:outline-none focus-visible:ring-2
               focus-visible:ring-primary-500"
        >Ver todos</a
      >
      @for (c of carLines(); track c.id) {
        <a appListRow routerLink="/proprietario/carros" class="owner-press" data-owner-home-car>
          <span class="t">
            <b class="owner-num">{{ c.plate }}</b>
            <small>{{ c.line }}</small>
          </span>
          <app-status-chip [tone]="c.chip.tone" size="sm">{{ c.chip.label }}</app-status-chip>
        </a>
      } @empty {
        <div appListRow data-owner-home-cars-empty>
          <span class="t">
            <b>Nenhum carro ainda</b>
            <small>Quando a locadora ligar um carro ao seu cadastro, ele aparece aqui.</small>
          </span>
        </div>
      }
    </app-list-group>

    @if (fineLines().length > 0) {
      <app-list-group
        heading="Multas em aberto"
        class="owner-rise"
        style="--i: 5"
        data-owner-home-fines
      >
        <a
          groupNote
          routerLink="/proprietario/multas"
          class="owner-press inline-flex min-h-11 items-center rounded-lg px-1.5 text-sm font-semibold
                 text-primary-700 dark:text-primary-400 focus-visible:outline-none focus-visible:ring-2
                 focus-visible:ring-primary-500"
          >Ver todas</a
        >
        @for (f of fineLines(); track f.id) {
          <a appListRow routerLink="/proprietario/multas" class="owner-press" data-owner-home-fine>
            <span class="t">
              <b class="owner-balance">{{ f.title }}</b>
              <small class="owner-num">{{ f.line }}</small>
            </span>
            <span class="v owner-num font-semibold text-fg!">{{ f.amount }}</span>
          </a>
        }
      </app-list-group>
    }
  `,
})
export class OwnerHomeLists {
  readonly cars = input<readonly OwnerCar[]>([]);
  readonly openFines = input<readonly OwnerFine[]>([]);

  /** Alugados primeiro: é o carro que está rendendo que o dono quer ver. */
  protected readonly carLines = computed<CarLine[]>(() =>
    [...this.cars()]
      .sort((a, b) => Number(b.rental !== null) - Number(a.rental !== null))
      .slice(0, HOME_PREVIEW_ROWS)
      .map((car) => ({
        id: car.id,
        plate: car.plate,
        line: car.rental
          ? `${car.title} · com ${car.rental.driver?.name ?? 'um motorista'}`
          : `${car.title} · sem aluguel agora`,
        chip: carChip(car.status),
      })),
  );

  protected readonly fineLines = computed<FineLine[]>(() =>
    [...this.openFines()]
      .sort((a, b) => (b.infractionDate ?? '').localeCompare(a.infractionDate ?? ''))
      .slice(0, HOME_PREVIEW_ROWS)
      .map((fine) => ({
        id: fine.id,
        title: fine.description,
        line: [
          fine.plate,
          fine.infractionDate ? shortDate(fine.infractionDate) : null,
          whoPaysLabel(fine.whoPays),
        ]
          .filter((v): v is string => !!v)
          .join(' · '),
        amount: formatBRL(fine.amountCents),
      })),
  );
}

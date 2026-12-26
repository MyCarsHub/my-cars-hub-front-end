import { ChangeDetectionStrategy, Component, Signal, computed, effect, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { DockStore } from '../../../../components/core/dock/dock.store';
import { LEGACY_ICONS } from '../../../../components/core/icon/legacy-icons';
import { StickyActionBar } from '../../../../components/core/sticky-action-bar/sticky-action-bar';
import { AccessService } from '../../../../services/access.service';
import { ROUTE_ACCESS } from '../../../../services/route-access';
import { PER_PERIOD, VehicleHero } from '../../vehicle-page.model';
import { VehicleIconName } from '../vehicle-icon/vehicle-icon';

/** A ação principal do estado do carro: o que a barra do celular e o herói do computador oferecem. */
export interface VehicleMainAction {
  /** Linha pequena de cima: "Semanal · devolve 24/12", "No pátio". */
  readonly caption: string;
  /** Linha forte de baixo: "R$ 650,00", "3 dias". */
  readonly value: string;
  readonly label: string;
  readonly icon: VehicleIconName;
  readonly link: readonly string[];
  readonly query: Readonly<Record<string, string>> | null;
}

/** Os rótulos do valor do período no cartão do aluguel ("por semana", "por mês"…). */
const PERIOD_LABELS: readonly string[] = Object.values(PER_PERIOD);

/**
 * Lê o cartão pintado que a página já monta: Ver aluguel, Ver reserva, Novo aluguel ou Ver
 * manutenções. Carro vendido não tem ação principal (VdEstados), nem o estado sem ação
 * (inativo, sinistro sem aluguel).
 */
export function vehicleMainAction(
  hero: VehicleHero | null,
  sold: boolean,
): VehicleMainAction | null {
  if (!hero || sold) return null;
  if (hero.kind === 'rented') {
    const stat = (label: string) => hero.stats.find((s) => s.label === label)?.value;
    const caption = [stat('frequência'), `devolve ${stat('devolução') ?? '—'}`]
      .filter(Boolean)
      .join(' · ');
    return {
      caption,
      value: hero.stats.find((s) => PERIOD_LABELS.includes(s.label))?.value ?? hero.driver,
      label: 'Ver aluguel',
      icon: 'key',
      link: ['/alugueis', hero.rentalId],
      query: null,
    };
  }
  if (!hero.action) return null;
  return {
    caption: hero.label,
    value: hero.big,
    label: hero.action.label,
    icon: hero.action.icon,
    link: hero.action.link,
    query: hero.action.query,
  };
}

/** The main action this access may take: "Novo aluguel" asks for the form of rentals. */
export function allowedMainAction(
  hero: () => VehicleHero | null,
  sold: () => boolean,
): Signal<VehicleMainAction | null> {
  const access = inject(AccessService);
  return computed(() => {
    const action = vehicleMainAction(hero(), sold());
    const creates = action?.link.join('/') === '/alugueis/novo';
    return creates && !access.admits(ROUTE_ACCESS.rentalForm) ? null : action;
  });
}

/**
 * A barra presa ao rodapé, só abaixo de `lg` (VdCel, 19/12). A ação é um botão que navega:
 * `app-sticky-action-bar` não leva query string, e "Novo aluguel" precisa de `?vehicleId=`.
 */
@Component({
  selector: 'app-vehicle-main-action-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StickyActionBar],
  host: { class: 'contents' },
  template: `
    <!-- No visual novo, a barra de baixo do celular é quem mostra a ação. -->
    @if (shown(); as a) {
      <app-sticky-action-bar
        class="-mx-4 sm:-mx-6 mt-6 px-4 sm:px-6"
        data-main-action-bar
        [actionLabel]="a.label"
        (actionClick)="go(a)"
      >
        <span class="text-xs text-fg-muted">{{ a.caption }}</span>
        <b class="text-base font-semibold tabular-nums">{{ a.value }}</b>
      </app-sticky-action-bar>
    }
  `,
})
export class VehicleMainActionBar {
  private readonly router = inject(Router);

  readonly hero = input<VehicleHero | null>(null);
  readonly sold = input(false);

  private readonly dock = inject(DockStore);
  private readonly action = allowedMainAction(this.hero, this.sold);
  protected readonly shown = computed(() =>
    this.dock.head() === 'detail' ? null : this.action(),
  );

  constructor() {
    effect((onCleanup) => {
      const a = this.action();
      if (!a) return;
      onCleanup(
        this.dock.take({ label: () => a.label, icon: () => LEGACY_ICONS.vehicle[a.icon], run: () => this.go(a) }),
      );
    });
  }

  protected go(a: VehicleMainAction): void {
    void this.router.navigate([...a.link], { queryParams: a.query ?? {} });
  }
}

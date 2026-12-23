import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  PaintedAction,
  PaintedCard,
  PaintedRing,
  PaintedStats,
} from '../../../../components/core/painted-card/painted-card';
import { UiNext } from '../../../../services/ui-next.service';
import { VehicleHero } from '../../vehicle-page.model';
import { VehicleIcon } from '../vehicle-icon/vehicle-icon';
import { vehicleMainAction } from '../vehicle-main-action/vehicle-main-action';
import { withCommas } from '../vehicle-sections/vehicle-sections-next';

/** O que está acontecendo com o carro agora; no computador, com a ação principal. */
@Component({
  selector: 'app-vehicle-rental-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0 h-full' },
  imports: [RouterLink, PaintedCard, PaintedRing, PaintedStats, PaintedAction, VehicleIcon],
  template: `
    @let h = hero();
    <app-painted-card class="h-full" [tone]="tone()" data-rental-hero>
      @if (h.kind === 'rented') {
        <div class="flex items-center next:items-start justify-between gap-4">
          <div class="flex flex-col gap-1.5 min-w-0">
            <span class="text-xs uppercase tracking-wide text-white/80 next:text-sm next:font-medium next:normal-case next:tracking-normal next:text-white">Aluguel em curso</span>
            <span
              data-hero-driver
              class="text-2xl next:lg:text-3xl font-semibold tracking-tight leading-tight [overflow-wrap:anywhere]"
            >{{ h.driver }}</span>
            @if (line(); as text) {
              <span data-hero-line class="text-xs text-white/85 leading-snug next:text-base next:text-white">{{ text }}</span>
            }
          </div>
          <app-painted-ring
            class="next:size-26"
            [tone]="h.tone"
            [percent]="h.ring.percent"
            [value]="'' + h.ring.days"
            [unit]="h.ring.unit"
            [ariaLabel]="h.ring.aria"
          />
        </div>
        <!-- Dois a dois; os quatro numa linha só quando o cartão tem largura para o dinheiro inteiro. -->
        <div class="@container next:mt-2">
          <dl appPaintedStats class="next:grid-cols-2! next:@md:grid-cols-4!" [stats]="stats()"></dl>
        </div>
      } @else {
        <div class="flex flex-col gap-1.5 min-w-0">
          <span class="text-xs uppercase tracking-wide text-white/80 next:text-sm next:font-medium next:normal-case next:tracking-normal next:text-white">{{ h.label }}</span>
          <span
            data-hero-big
            class="text-2xl next:lg:text-3xl font-semibold tracking-tight leading-tight tabular-nums
                   [overflow-wrap:anywhere]"
          >{{ h.big }}</span>
          @if (h.quote) {
            <span data-hero-quote class="text-sm font-medium leading-snug text-white [overflow-wrap:anywhere]"
              >“{{ h.quote }}”</span
            >
          }
          <span data-hero-line class="text-xs text-white/85 leading-snug next:text-base next:text-white">{{ h.line }}</span>
        </div>
      }
      <!-- A ação principal (VdDesk): no cartão só a partir de lg; no celular ela mora na barra
           do rodapé (VdCel), e o cartão fica sem botão. -->
      @if (action(); as a) {
        <div class="hidden lg:flex items-center justify-between gap-3 next:mt-auto" data-hero-action>
          <span class="flex min-w-0 flex-col next:hidden" data-hero-action-caption>
            <span class="text-xs text-white/85">{{ a.caption }}</span>
            <b class="text-base font-semibold tabular-nums">{{ a.value }}</b>
          </span>
          <a appPaintedAction [tone]="tone()" [routerLink]="a.link" [queryParams]="a.query">
            <app-vehicle-icon [name]="a.icon" [strokeWidth]="2.2" />
            {{ a.label }}
          </a>
        </div>
      }
    </app-painted-card>
  `,
})
export class VehicleRentalHero {
  private readonly next = inject(UiNext).on;
  readonly hero = input.required<VehicleHero>();
  /** Vendido não tem ação principal (VdEstados). */
  readonly sold = input(false);

  protected readonly action = computed(() => vehicleMainAction(this.hero(), this.sold()));

  protected readonly line = computed(() =>
    this.next() ? withCommas(this.hero().line) : this.hero().line,
  );

  /** No visual novo o nome do dado começa com maiúscula: "Início", "Por semana". */
  protected readonly stats = computed(() => {
    const h = this.hero();
    if (h.kind !== 'rented') return [];
    if (!this.next()) return h.stats;
    return h.stats.map((s) => ({ ...s, label: s.label.charAt(0).toUpperCase() + s.label.slice(1) }));
  });

  protected readonly tone = computed(() => {
    const h = this.hero();
    return h.kind === 'rented' ? h.tone : 'orange';
  });
}

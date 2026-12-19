import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  PaintedAction,
  PaintedCard,
  PaintedRing,
  PaintedStats,
} from '../../../../components/core/painted-card/painted-card';
import { VehicleHero } from '../../vehicle-page.model';
import { VehicleIcon } from '../vehicle-icon/vehicle-icon';
import { vehicleMainAction } from '../vehicle-main-action/vehicle-main-action';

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
        <div class="flex items-center justify-between gap-4">
          <div class="flex flex-col gap-1.5 min-w-0">
            <span class="text-xs uppercase tracking-wide text-white/80">Aluguel em curso</span>
            <span
              data-hero-driver
              class="text-2xl font-semibold tracking-tight leading-tight [overflow-wrap:anywhere]"
            >{{ h.driver }}</span>
            <span data-hero-line class="text-xs text-white/85 leading-snug">{{ h.line }}</span>
          </div>
          <app-painted-ring
            [tone]="h.tone"
            [percent]="h.ring.percent"
            [value]="'' + h.ring.days"
            [unit]="h.ring.unit"
            [ariaLabel]="h.ring.aria"
          />
        </div>
        <dl appPaintedStats [stats]="h.stats"></dl>
      } @else {
        <div class="flex flex-col gap-1.5 min-w-0">
          <span class="text-xs uppercase tracking-wide text-white/80">{{ h.label }}</span>
          <span
            data-hero-big
            class="text-2xl font-semibold tracking-tight leading-tight tabular-nums
                   [overflow-wrap:anywhere]"
          >{{ h.big }}</span>
          @if (h.quote) {
            <span data-hero-quote class="text-sm font-medium leading-snug text-white [overflow-wrap:anywhere]"
              >“{{ h.quote }}”</span
            >
          }
          <span data-hero-line class="text-xs text-white/85 leading-snug">{{ h.line }}</span>
        </div>
      }
      <!-- A ação principal (VdDesk): no cartão só a partir de lg; no celular ela mora na barra
           do rodapé (VdCel), e o cartão fica sem botão. -->
      @if (action(); as a) {
        <div class="hidden lg:flex items-center justify-between gap-3" data-hero-action>
          <span class="flex min-w-0 flex-col" data-hero-action-caption>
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
  readonly hero = input.required<VehicleHero>();
  /** Vendido não tem ação principal (VdEstados). */
  readonly sold = input(false);

  protected readonly action = computed(() => vehicleMainAction(this.hero(), this.sold()));

  protected readonly tone = computed(() => {
    const h = this.hero();
    return h.kind === 'rented' ? h.tone : 'orange';
  });
}

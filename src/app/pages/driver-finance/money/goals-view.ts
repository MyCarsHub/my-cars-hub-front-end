import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PaintedCard, PaintedRing } from '../../../components/core/painted-card/painted-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import type { LoadState, DriverGoalsState } from '../driver-finance.types';
import { DayBars } from '../home/day-bars';
import { goalCards, goalHero, goalWeekBars, goalWeeks } from './goals.model';
import { MoneyNav } from './money-nav';

/** Everything Metas draws. The page owns the read, the form and the save; this only shows and asks. */
export interface GoalsViewData {
  readonly state: LoadState;
  readonly goals: DriverGoalsState | null;
  readonly daily: string;
  readonly days: number;
  readonly dailyError: string | null;
  readonly saving: boolean;
  readonly saveError: string | null;
  /** The save got no answer: offer to check. */
  readonly lost: boolean;
  readonly preview: { readonly week: string; readonly month: string };
}

/** Metas in the new look. */
@Component({
  selector: 'app-goals-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BannerInView,
    Button,
    DayBars,
    DefaultPageLayout,
    FieldBox,
    FieldControl,
    FilterChipGroup,
    FormField,
    Icon,
    ListGroup,
    ListRow,
    LoadFailed,
    MoneyNav,
    PageCard,
    PaintedCard,
    PaintedRing,
    StatusChip,
  ],
  host: { class: 'block' },
  templateUrl: './goals-view.html',
})
export class GoalsView {
  readonly view = input.required<GoalsViewData>();

  readonly daily = output<Event>();
  readonly days = output<number>();
  readonly save = output<void>();
  readonly check = output<void>();
  readonly retry = output<void>();

  protected readonly dayOptions = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    value: n,
    label: String(n),
    testId: `days-${n}`,
  }));

  /** The seven days in equal parts on one line; under 380px, two lines keep 44px of touch. */
  protected readonly dayGrid =
    'block [&>[role=radiogroup]]:grid! max-sm:-mx-2 [&>[role=radiogroup]]:max-w-120 [&>[role=radiogroup]]:gap-1! ' +
    '[&>[role=radiogroup]]:grid-cols-4! min-[380px]:[&>[role=radiogroup]]:grid-cols-7! [&_button]:justify-center [&_button]:px-0! ' +
    '[&_[aria-checked=false]]:bg-surface-strong! [&_[aria-checked=false]]:text-fg!';

  protected readonly hero = computed(() => goalHero(this.view().goals));
  /** 44px, as drawn, where the amount fits beside the ring; it never breaks nor leaves the card. */
  protected readonly heroSize = computed(() =>
    this.hero().value.length <= 8
      ? 'text-4xl/11 @[19.5rem]:text-[2.75rem]/13'
      : 'text-3xl/10 @[18rem]:text-4xl/11 @[25rem]:text-[2.75rem]/13',
  );
  protected readonly cards = computed(() => goalCards(this.view().goals));
  protected readonly weeks = computed(() => goalWeekBars(this.view().goals));
  protected readonly closed = computed(() => goalWeeks(this.view().goals));
}

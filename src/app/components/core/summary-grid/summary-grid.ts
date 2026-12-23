import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/*
 * The column rules shared by more than one page or needed by the new look, so those pages only
 * swap their wrapper. Not every grid of the app is here: one with its own gap or breakpoint (admin
 * home, notifications) stays by hand until its screen is migrated. Two columns on the phone in all
 * of them. Whole class strings: Tailwind finds a utility by scanning the source.
 */
const LAYOUTS = {
  /** The rule for a list: four equal cards, side by side from the tablet up. */
  '4': 'md:grid-cols-4',
  /** Four, but only beside the sidebar (longer labels). */
  '4-lg': 'lg:grid-cols-4',
  '4-xl': 'xl:grid-cols-4',
  '3': 'sm:grid-cols-3',
  '3-lg': 'lg:grid-cols-3',
  /** Five beside the sidebar of a small laptop leave a card with no room for money: three there. */
  '5': 'lg:grid-cols-5 next:lg:max-xl:grid-cols-3',
  /** Six (Dashboard): in the new look, two rows of three until a sixth of the page fits money. */
  '6': 'md:grid-cols-3 xl:grid-cols-6 next:xl:max-[1500px]:grid-cols-3',
  '6-lg': 'lg:grid-cols-6 next:lg:max-[1500px]:grid-cols-3',
} as const;

export type SummaryLayout = keyof typeof LAYOUTS;

/**
 * The summary at the top of a page: the `app-kpi-card`s of a list, a detail or a dashboard, side
 * by side. In the new look every card has the SAME size, in every row: `KpiCard` brings that rule,
 * for a grid that holds only cards. Anything else put in here keeps its own height.
 *
 * An attribute, not an element, like the card itself: the page keeps its own `section`, with its
 * `aria-label`, `aria-busy`, `data-*` and outer margin. A card that takes the whole line on the
 * phone (an odd one out) keeps its own `col-span-2 lg:col-span-1`.
 *
 * ```html
 * <section app-summary-grid aria-label="Resumo dos aluguéis" [attr.aria-busy]="loading()">
 *   <div app-kpi-card variant="primary" …></div>  ×4
 * </section>
 * ```
 */
@Component({
  selector: 'section[app-summary-grid], div[app-summary-grid]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClass()' },
  template: `<ng-content />`,
})
export class SummaryGrid {
  readonly layout = input<SummaryLayout>('4');

  protected readonly hostClass = computed(
    () => `grid grid-cols-2 gap-3 ${LAYOUTS[this.layout()]}`,
  );
}

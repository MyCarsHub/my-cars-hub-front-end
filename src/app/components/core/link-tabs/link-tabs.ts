import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface LinkTab {
  readonly label: string;
  readonly route: string;
}

const TAB =
  'flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold ' +
  'transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ' +
  'focus-visible:ring-primary-400 motion-reduce:transition-none next:rounded-full';

/**
 * Two pages shown as the tabs of one: each tab is a LINK to its own address, so favourites and the
 * browser's Back keep working. The current one has `aria-current="page"`. To swap a view inside one
 * page use `app-segmented-tabs`.
 */
@Component({
  selector: 'app-link-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: { class: 'block' },
  template: `
    <nav
      [attr.aria-label]="ariaLabel()"
      class="grid w-full max-w-sm grid-cols-2 rounded-xl bg-surface-sunken p-1 next:rounded-full next:bg-surface"
    >
      @for (tab of tabs(); track tab.route) {
        <a
          [routerLink]="tab.route"
          [attr.aria-current]="tab.route === active() ? 'page' : null"
          [class]="tab.route === active() ? current : other"
        >
          {{ tab.label }}
        </a>
      }
    </nav>
  `,
})
export class LinkTabs {
  readonly tabs = input.required<readonly [LinkTab, LinkTab]>();
  /** The `route` of the page on screen. */
  readonly active = input.required<string>();
  readonly ariaLabel = input.required<string>();

  protected readonly current = `${TAB} bg-primary-500 text-white next:bg-fg next:text-canvas`;
  protected readonly other = `${TAB} text-fg-muted hover:text-fg`;
}

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { Icon } from '../../components/core/icon/icon';
import { LEGACY_ICONS } from '../../components/core/icon/legacy-icons';
import { UiNext } from '../../services/ui-next.service';
import { OwnerNavIcon as IconName } from './owner-area-nav';

/**
 * Ícones de traço (24px, 1.8) das abas da área do proprietário. Decorativos: o rótulo é o texto. No
 * visual novo é o `app-icon` com outro nome (ver `legacy-icons.ts`).
 */
@Component({
  selector: 'app-owner-nav-icon',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (ui.on()) {
      <app-icon [name]="names[name()]" [size]="24" />
    } @else {
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="size-6 shrink-0"
    >
      @switch (name()) {
        @case ('home') {
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        }
        @case ('cars') {
          <path d="M5 17h14v-4.2a2 2 0 0 0-.2-.9L17 8.2A2 2 0 0 0 15.2 7H8.8A2 2 0 0 0 7 8.2l-1.8 3.7a2 2 0 0 0-.2.9V17Z" />
          <path d="M5 17v2M19 17v2M5 12.5h14" />
          <circle cx="8" cy="14.8" r=".6" />
          <circle cx="16" cy="14.8" r=".6" />
        }
        @case ('fines') {
          <path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
          <path d="M14 3v5h5M9.5 13h6M9.5 17h4" />
        }
        @case ('payouts') {
          <rect x="3" y="6" width="18" height="13" rx="2.5" />
          <path d="M3 10h18M7 15h3" />
        }
      }
    </svg>
    }
  `,
})
export class OwnerNavIcon {
  protected readonly ui = inject(UiNext);
  protected readonly names = LEGACY_ICONS.ownerNav;

  readonly name = input.required<IconName>();
}

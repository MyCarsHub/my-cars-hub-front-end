import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import { LEGACY_ICONS, nearestIconSize } from '../../../components/core/icon/legacy-icons';
import { UiNext } from '../../../services/ui-next.service';

export type MembersIconName =
  | 'kebab'
  | 'resend'
  | 'userMinus'
  | 'userPlus'
  | 'users'
  | 'mail'
  | 'check'
  | 'clock'
  | 'x'
  | 'xCircle'
  | 'briefcase'
  | 'car'
  | 'key'
  | 'chevR'
  | 'arrowR'
  | 'info'
  | 'link'
  | 'message';

/**
 * Stroke icons of the Members page (stroke 2, currentColor, always decorative). In the new look it
 * is `app-icon` under another name (see `legacy-icons.ts`).
 */
@Component({
  selector: 'app-members-icon',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', 'aria-hidden': 'true' },
  template: `
    @if (ui.on()) {
      <app-icon [name]="names[name()]" [size]="snap(size())" />
    } @else {
    <svg xmlns="http://www.w3.org/2000/svg" [attr.width]="size()" [attr.height]="size()"
      viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      @switch (name()) {
        @case ('kebab') {
          <circle cx="12" cy="5" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="12" cy="19" r="1.5" />
        }
        @case ('resend') {
          <path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" />
        }
        @case ('userMinus') {
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="22" y1="11" x2="16" y2="11" />
        }
        @case ('userPlus') {
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="19" y1="8" x2="19" y2="14" /><line x1="22" y1="11" x2="16" y2="11" />
        }
        @case ('users') {
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
        }
        @case ('mail') {
          <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 5L2 7" />
        }
        @case ('check') {
          <polyline points="20 6 9 17 4 12" />
        }
        @case ('clock') {
          <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
        }
        @case ('x') {
          <path d="M18 6 6 18" /><path d="m6 6 12 12" />
        }
        @case ('xCircle') {
          <circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" />
        }
        @case ('briefcase') {
          <rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        }
        @case ('car') {
          <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2.7-3.6A2 2 0 0 0 13.7 6H7.3a2 2 0 0 0-1.6.8L3 10.5 1.5 11C.7 11.3 0 12.1 0 13v3c0 .6.4 1 1 1h2" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" />
        }
        @case ('key') {
          <!-- The Proprietários icon of the menu (sidebar.ts ICON_OWNERS). -->
          <circle cx="7.5" cy="15.5" r="5.5" /><path d="m21 2-9.6 9.6" /><path d="m15.5 7.5 3 3L22 7l-3-3" />
        }
        @case ('chevR') {
          <polyline points="9 18 15 12 9 6" />
        }
        @case ('arrowR') {
          <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
        }
        @case ('link') {
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        }
        @case ('message') {
          <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" />
        }
      }
    </svg>
    }
  `,
})
export class MembersIcon {
  protected readonly ui = inject(UiNext);
  protected readonly names = LEGACY_ICONS.members;
  protected readonly snap = nearestIconSize;

  readonly name = input.required<MembersIconName>();
  readonly size = input(20);
}

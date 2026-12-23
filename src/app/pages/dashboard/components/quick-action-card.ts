import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';

/** New look: the action is a painted card; the colour is per action, always the same one. */
export interface QuickActionFace {
    readonly icon: IconName;
    readonly paint: 'orange' | 'blue' | 'white' | 'plain';
}

const PAINT: Readonly<Record<QuickActionFace['paint'], { card: string; note: string }>> = {
    orange: { card: 'bg-primary-500 text-white', note: 'text-white' },
    blue: { card: 'bg-brand-blue text-on-brand-blue', note: '' },
    white: { card: 'bg-white text-black', note: 'text-neutral-600' },
    plain: { card: 'bg-surface text-fg', note: 'text-fg-muted' },
};

@Component({
    selector: 'app-quick-action-card',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [Icon, RouterLink],
    template: `
        @if (face(); as f) {
        <a
            [routerLink]="route()"
            class="press flex min-h-33 min-w-0 flex-col rounded-card p-4.5 focus-visible:outline-2
                   focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            [class]="paint[f.paint].card"
        >
            <span class="flex items-start justify-between">
                <app-icon [name]="f.icon" [size]="28" />
                <app-icon name="plus" [size]="24" />
            </span>
            <span class="mt-auto pt-3 text-bar/5.5">{{ label() }}</span>
            @if (description(); as d) {
                <span class="mt-0.5 text-sm/4.5" [class]="paint[f.paint].note">{{ d }}</span>
            }
        </a>
        } @else {
        <a
            [routerLink]="route()"
            class="group flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3 p-3 rounded-xl bg-surface-muted
                   hover:bg-surface-sunken transition-colors min-h-[64px]
                   focus:outline-none focus:ring-2 focus:ring-primary-400"
        >
            <span
                class="w-11 h-11 shrink-0 rounded-xl bg-primary-500 text-white flex items-center justify-center"
                aria-hidden="true"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path [attr.d]="icon()" />
                </svg>
            </span>
            <span class="w-full min-w-0 sm:w-auto sm:flex-1">
                <span class="block text-sm font-semibold text-gray-900 dark:text-fg truncate" [attr.title]="label()">{{ label() }}</span>
                @if (description(); as d) {
                    <span class="block text-xs text-gray-500 dark:text-fg-subtle truncate">{{ d }}</span>
                }
            </span>
        </a>
        }
    `,
})
export class QuickActionCard {
    protected readonly paint = PAINT;
    readonly face = input<QuickActionFace | null>(null);
    readonly route = input.required<string>();
    readonly label = input.required<string>();
    readonly icon = input.required<string>();
    readonly description = input<string | null>(null);
}

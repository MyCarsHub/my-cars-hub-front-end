import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import { IconName } from '../../../components/core/icon/icon-set';

/** `quiet` upload · `done` signed or ready · `wait` still to sign. */
export type PaperBadge = 'quiet' | 'done' | 'wait';

const BADGE: Record<PaperBadge, string> = {
  quiet: 'bg-surface-strong text-fg ring-canvas',
  done: 'bg-emerald-500 text-black ring-white',
  wait: 'bg-neutral-800 text-white ring-brand-blue',
};
const ICON: Record<PaperBadge, IconName> = { quiet: 'upload', done: 'check', wait: 'edit' };

/** The drawn sheet of the contract: lines of text and a badge that says what is missing. */
@Component({
  selector: 'app-contract-paper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { 'aria-hidden': 'true', class: 'relative block h-28 w-23 flex-none' },
  template: `
    <div
      class="flex h-full flex-col gap-2.5 rounded-xl bg-white p-3.5 pt-5 shadow-lg"
      [class.rotate-6]="badge() !== 'quiet'"
    >
      <span class="h-1.5 w-2/3 rounded-full bg-neutral-300"></span>
      <span class="h-1.5 w-full rounded-full bg-neutral-300"></span>
      <span class="h-1.5 w-1/2 rounded-full bg-emerald-400"></span>
      <span class="h-1.5 w-full rounded-full bg-neutral-300"></span>
      <span class="h-1.5 w-2/3 rounded-full bg-brand-blue"></span>
    </div>
    <span
      class="absolute -right-3 -bottom-3 grid size-13 place-items-center rounded-full ring-5"
      [class]="badgeClass()"
    >
      <app-icon [name]="icon()" [size]="24" />
    </span>
  `,
})
export class ContractPaper {
  readonly badge = input.required<PaperBadge>();

  protected readonly badgeClass = computed(() => BADGE[this.badge()]);
  protected readonly icon = computed(() => ICON[this.badge()]);
}

import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { SwitchRow } from '../../../../components/access-row/switch-row';
import { Icon } from '../../../../components/core/icon/icon';
import { SegmentedToggle } from '../../../../components/segmented-toggle/segmented-toggle';
import type { AccessLevel, AccessOption } from '../../../../types/staff-access-options.types';
import { prefersReducedMotion } from '../../../../utils/spring';
import { AccessDisc } from './access-disc';
import type { AccessDraft } from './access-draft';
import { BLOCK, FOCUS, areaIcon, limitOf } from './access-look';
import {
  actIsOpen,
  actsOf,
  areaLine,
  countLevels,
  countLine,
  levelOf,
  levelWord,
  looseActs,
  type AccessGroup,
} from './access-set';

/**
 * The areas in two groups, each with its level in words and in colour. With `editable`, a tap on an
 * area opens the levels the server allows and, only at "pode mexer", the acts that have a key of
 * their own. Without it, the same list tells what the person may do.
 */
@Component({
  selector: 'app-access-areas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AccessDisc, Icon, SegmentedToggle, SwitchRow],
  // The second group is the tall one: the rest stays under the first, and not below both.
  host: {
    '[class]':
      "wide() ? 'grid grid-cols-2 grid-rows-[auto_auto_1fr] items-start gap-3' : 'grid gap-3'",
  },
  template: `
    @for (group of draft().groups; track group.title) {
      <section
        #section
        class="scroll-my-4"
        [class]="wide() && !$first ? block + ' col-start-2 row-span-3 row-start-1' : block"
        [attr.aria-label]="group.title"
        [attr.data-access-group]="group.title"
      >
        @if (wide()) {
          <div class="px-4 pt-4 pb-1">
            <p class="text-base text-fg">{{ group.title }}</p>
            <p class="text-sm text-fg-muted">{{ lineOf(group) }}</p>
          </div>
        } @else {
          <button
            type="button"
            class="block w-full rounded-3xl p-4 text-left"
            [class]="focus"
            [attr.aria-expanded]="isOpen(group)"
            (click)="toggleGroup(group, section)"
          >
            <span class="flex items-start gap-3">
              <span class="min-w-0 flex-1">
                <span class="block text-base text-fg">{{ group.title }}</span>
                <span class="block text-sm text-fg-muted">{{ lineOf(group) }}</span>
              </span>
              <app-icon
                name="chevron-down"
                [size]="20"
                [class]="chevron"
                [class.rotate-180]="isOpen(group)"
              />
            </span>
            @if (!isOpen(group)) {
              <span class="mt-2.5 grid max-w-73.75 grid-cols-7 gap-1.5">
                @for (area of group.areas; track area.key) {
                  <app-access-disc fluid [icon]="icon(area.key)" [level]="level(area)" />
                }
              </span>
            }
          </button>
        }
        @if (isOpen(group)) {
          <ul class="px-2 pb-2" [class.enter-up]="!wide()">
            @for (area of group.areas; track area.key) {
              <li
                #row
                class="scroll-my-4 rounded-2xl"
                [class]="openArea() === area.key ? 'bg-fg/[0.06]' : ''"
                [attr.data-access-area]="area.key"
              >
                @if (editable()) {
                  <button
                    type="button"
                    class="flex min-h-14 w-full items-center gap-3 rounded-2xl p-2 text-left"
                    [class]="focus"
                    [attr.aria-expanded]="openArea() === area.key"
                    (click)="toggleArea(area, row)"
                  >
                    <app-access-disc [icon]="icon(area.key)" [level]="level(area)" />
                    <span class="min-w-0 flex-1">
                      <span class="block text-base leading-tight text-fg">{{ area.name }}</span>
                      <span class="block text-sm text-fg-muted">{{ line(area) }}</span>
                    </span>
                    <app-icon
                      name="chevron-down"
                      [size]="20"
                      [class]="chevron"
                      [class.rotate-180]="openArea() === area.key"
                    />
                  </button>
                } @else {
                  <div class="flex min-h-14 items-center gap-3 p-2">
                    <app-access-disc [icon]="icon(area.key)" [level]="level(area)" />
                    <div class="min-w-0">
                      <p class="text-base leading-tight text-fg">{{ area.name }}</p>
                      <p class="text-sm text-fg-muted">{{ line(area) }}</p>
                    </div>
                  </div>
                }
                @if (openArea() === area.key) {
                  <div class="enter-up space-y-1 px-2 pb-2">
                    <app-segmented-toggle
                      field
                      class="block"
                      textClass="text-sm"
                      [ariaLabel]="'O que a pessoa pode em ' + area.name"
                      [options]="choices()"
                      [value]="level(area)"
                      (selectionChange)="draft().choose(area, $event)"
                    />
                    @if (level(area) === 'MANAGE') {
                      @for (act of acts(area); track act.key) {
                        <app-switch-row
                          [label]="act.name"
                          [checked]="level(act) === 'ON'"
                          (checkedChange)="draft().toggle(act, $event)"
                          [attr.data-access-act]="act.key"
                        />
                      }
                    }
                    @if (limit(area); as text) {
                      <p class="px-1 pt-1 text-sm text-fg-muted text-pretty">{{ text }}</p>
                    }
                  </div>
                }
              </li>
            }
          </ul>
        }
      </section>
    }
    @if (editable()) {
      @for (act of loose(); track act.key) {
        <div class="flex items-center gap-3 px-4 py-2" [class]="block">
          <app-access-disc icon="trash" [level]="level(act)" />
          <app-switch-row
            class="min-w-0 flex-1"
            [label]="act.name"
            hint="Só nas áreas em que pode mexer"
            [checked]="level(act) === 'ON'"
            [disabled]="!canTurnOn(act)"
            (checkedChange)="draft().toggle(act, $event)"
            [attr.data-access-act]="act.key"
          />
        </div>
      }
    } @else if (allowedLoose(); as names) {
      <p class="px-4 text-sm text-fg-muted">Também pode: {{ names }}.</p>
    }
    <p class="px-4 text-sm text-fg-muted empty:hidden" aria-live="polite">{{ draft().along() }}</p>
  `,
})
export class AccessAreas {
  readonly draft = input.required<AccessDraft>();
  readonly editable = input(false, { transform: booleanAttribute });
  /** Two columns with everything open, on a computer. */
  readonly wide = input(false);

  protected readonly block = BLOCK;
  protected readonly focus = FOCUS;
  protected readonly chevron =
    'text-fg-subtle transition-transform duration-change ease-ios motion-reduce:transition-none';
  protected readonly icon = areaIcon;
  protected readonly openArea = signal<string | null>(null);
  private readonly openGroups = signal<ReadonlySet<string>>(new Set());
  private readonly injector = inject(Injector);

  protected readonly loose = computed(() => looseActs(this.draft().permissions));
  protected readonly allowedLoose = computed(() =>
    this.loose()
      .filter((act) => this.level(act) === 'ON')
      .map((act) => act.name.toLowerCase())
      .join(', '),
  );
  /** The levels of the open area. Stable while it is open, so the control keeps the focus. */
  protected readonly choices = computed(() => {
    const area = this.draft().areas.find((o) => o.key === this.openArea());
    return (area?.levels ?? []).map((value) => ({ value, label: levelWord(value) }));
  });

  protected level(option: AccessOption): AccessLevel {
    return levelOf(option, this.draft().set());
  }

  protected line(area: AccessOption): string {
    return areaLine(this.draft().permissions, this.draft().set(), area);
  }

  protected lineOf(group: AccessGroup): string {
    return countLine(countLevels(group.areas, this.draft().set()));
  }

  protected acts(area: AccessOption): AccessOption[] {
    return actsOf(this.draft().permissions, area.key);
  }

  protected limit(area: AccessOption): string {
    return limitOf(area.key, this.draft().set());
  }

  protected canTurnOn(act: AccessOption): boolean {
    return actIsOpen(this.draft().permissions, this.draft().set(), act);
  }

  protected isOpen(group: AccessGroup): boolean {
    return this.wide() || this.openGroups().has(group.title);
  }

  protected toggleGroup(group: AccessGroup, section: HTMLElement): void {
    this.openArea.set(null);
    this.openGroups.update((open) => {
      const next = new Set(open);
      if (!next.delete(group.title)) next.add(group.title);
      return next;
    });
    if (this.isOpen(group)) this.show(section);
  }

  protected toggleArea(area: AccessOption, row: HTMLElement): void {
    this.openArea.update((open) => (open === area.key ? null : area.key));
    if (this.openArea() === area.key) this.show(row);
  }

  /** What opened grows downwards, and may be under the end of the sheet. */
  private show(opened: HTMLElement): void {
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    afterNextRender(
      // jsdom has no `scrollIntoView`.
      () => opened.scrollIntoView?.({ block: 'nearest', behavior }),
      { injector: this.injector },
    );
  }
}

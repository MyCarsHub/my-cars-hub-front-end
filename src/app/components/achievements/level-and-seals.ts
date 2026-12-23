import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { CompanyAchievements, SealCode } from '../../types/achievements.types';
import { Icon } from '../core/icon/icon';
import type { IconName } from '../core/icon/icon-set';
import { LEVEL_COPY, LEVEL_ORDER, SEAL_COPY, nextLevelMissing, orderedSeals } from './achievements-copy';

/** Icon and paint of an earned seal; a seal still to earn is the same icon in a dashed circle. */
const SEAL_FACE: Readonly<Record<SealCode, { icon: IconName; paint: string }>> = {
  FIRST_VEHICLE: { icon: 'car', paint: 'bg-primary-500 text-white' },
  AUTO_CHARGE: { icon: 'money', paint: 'bg-emerald-600 text-white' },
  FIRST_RENTAL: { icon: 'key', paint: 'bg-brand-blue text-on-brand-blue' },
  TEN_RENTALS: { icon: 'note', paint: 'bg-primary-500 text-white' },
  INSPECTIONS_ON_TIME: { icon: 'camera', paint: 'bg-emerald-600 text-white' },
  MONTH_NO_OVERDUE: { icon: 'calendar', paint: 'bg-brand-blue text-on-brand-blue' },
};
/** The card is white in both themes: what goes inside reads the light values of these tokens. */
const ON_WHITE =
  '[--color-fg:var(--color-black)] [--color-fg-body:var(--color-neutral-700)] ' +
  '[--color-fg-muted:var(--color-neutral-600)] [--color-canvas:var(--color-neutral-100)]';
const TO_EARN = 'border-[1.5px] border-dashed border-rule-contrast text-fg-muted';

/**
 * New look of the level and the seals of the rental company (Dashboard, drawing of 22/12/2026):
 * the level is one white card with its ring, the seals are painted circles. What the page puts
 * inside (the next step of the checklist, the reminders) goes at the foot of the level card.
 */
@Component({
  selector: 'app-level-and-seals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  host: { class: 'grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]' },
  template: `
    <section
      class="flex min-w-0 flex-col justify-center gap-4 rounded-card bg-white p-4 text-black lg:p-5"
      [class]="onWhite"
      aria-labelledby="dash-level-title"
      data-company-level
    >
      <div class="flex min-w-0 items-center gap-4">
        <span class="grid size-17 shrink-0 place-items-center rounded-full bg-primary-500 text-black" aria-hidden="true">
          <app-icon name="building" [size]="28" />
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="text-xl/7 tracking-tight" id="dash-level-title">{{ name() }}</h2>
          <p class="mt-0.5 text-sm/5 text-fg-muted" data-next-level>
            Nível {{ number() }} de {{ levels }}.
            @if (data().level.next; as following) {
              {{ missing() }}<span class="sr-only"> Próximo nível: {{ following.name }}.</span>
            }
          </p>
        </div>
        <span class="relative grid size-18 shrink-0 place-items-center text-base tabular-nums" aria-hidden="true">
          <svg viewBox="0 0 72 72" class="absolute inset-0 size-full -rotate-90" fill="none" stroke-width="5">
            <circle cx="36" cy="36" r="33.5" class="stroke-black/15" />
            <circle
              cx="36"
              cy="36"
              r="33.5"
              pathLength="100"
              stroke-linecap="round"
              class="stroke-primary-500"
              [attr.stroke-dasharray]="(number() / levels) * 100 + ' 100'"
            />
          </svg>
          {{ number() }}/{{ levels }}
        </span>
      </div>
      <ng-content />
    </section>

    <section class="min-w-0 rounded-card bg-surface p-5 lg:p-6" aria-labelledby="dash-seals-title" data-seal-strip>
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="text-lg/6 text-fg" id="dash-seals-title">Selos</h2>
          <p class="mt-1 text-sm/5 text-fg-muted">{{ earned() }} de {{ seals().length }}</p>
        </div>
        @if (canSeeAll()) {
          <a
            class="-my-2.5 inline-flex min-h-11 items-center rounded-field text-sm text-primary-700 dark:text-primary-400"
            routerLink="/configuracoes"
            fragment="selos"
            >Ver todos</a
          >
        }
      </div>
      <ul class="mt-5 grid grid-cols-3 gap-x-2 gap-y-5 md:grid-cols-6" aria-labelledby="dash-seals-title">
        @for (seal of seals(); track seal.code) {
          <li
            class="flex min-w-0 flex-col items-center gap-2 text-center text-sm/4.5"
            [class]="seal.earned ? 'text-fg' : 'text-fg-muted'"
            [attr.data-seal]="seal.code"
          >
            <span class="grid size-16 place-items-center rounded-full" [class]="seal.paint" aria-hidden="true">
              <app-icon [name]="seal.icon" [size]="28" />
            </span>
            <span>{{ seal.name }}<span class="sr-only">{{ seal.earned ? '' : ', ainda não conquistado' }}</span></span>
          </li>
        }
      </ul>
    </section>
  `,
})
export class LevelAndSeals {
  readonly data = input.required<CompanyAchievements>();
  readonly canSeeAll = input(true);

  protected readonly onWhite = ON_WHITE;
  protected readonly levels = LEVEL_ORDER.length;
  protected readonly number = computed(() => LEVEL_COPY[this.data().level.code]?.number ?? 1);
  protected readonly name = computed(
    () => this.data().level.name || LEVEL_COPY[this.data().level.code]?.name || '',
  );
  protected readonly missing = computed(() => {
    const seals = this.data().level.next?.missingSeals ?? [];
    const names = seals.map((code) => SEAL_COPY[code as SealCode]?.name).filter((n) => !!n);
    return names.length && this.data().level.next?.code !== 'ACTIVE'
      ? `Falta: ${names.join(', ')}`
      : nextLevelMissing(this.data());
  });
  protected readonly seals = computed(() =>
    orderedSeals(this.data()).map((s) => ({
      code: s.code,
      earned: s.earned,
      name: SEAL_COPY[s.code].name,
      icon: SEAL_FACE[s.code].icon,
      paint: s.earned ? SEAL_FACE[s.code].paint : TO_EARN,
    })),
  );
  protected readonly earned = computed(() => this.seals().filter((s) => s.earned).length);
}

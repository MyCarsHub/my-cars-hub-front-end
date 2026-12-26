import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../components/core/icon/icon';
import { PaintedCard, type PaintedTone } from '../../components/core/painted-card/painted-card';
import { UnitBlocks } from '../../components/core/unit-blocks/unit-blocks';
import type { PublicStatus } from '../../types/status.types';
import { measuredDays, overallUptime, type Summary, type Tone } from './status.copy';

const PAINT: Record<Tone, PaintedTone> = {
  ok: 'green',
  slow: 'orange',
  down: 'orange',
  unknown: 'dark',
};

/**
 * O bloco pintado do topo: o estado numa frase, o tempo no ar e quantas partes funcionam.
 * Sobre o laranja o branco só passa no contraste em letra grande, então o que é pequeno mora
 * numa pílula preta.
 */
@Component({
  selector: 'app-status-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, PaintedCard, UnitBlocks],
  host: { class: 'block' },
  template: `
    <app-painted-card
      data-summary
      [attr.data-state]="summary().tone"
      [tone]="paint()"
      class="min-h-80 justify-between p-6! sm:p-8! lg:grid! lg:grid-cols-2 lg:gap-x-12 lg:p-10!"
    >
      <div class="flex flex-col items-start gap-5 lg:h-full lg:justify-between">
        <p
          data-summary-title
          class="text-4xl leading-tight tracking-tight text-balance sm:text-5xl sm:leading-tight xl:text-6xl xl:leading-tight"
        >
          {{ summary().title }}
        </p>
        @if (checkedAt(); as time) {
          <p data-updated aria-live="off" [class]="pill">
            <app-icon name="clock" [size]="16" />Conferido às {{ time }}
          </p>
        }
      </div>

      @if (counted()) {
        <div class="flex flex-col gap-5 lg:items-end lg:justify-between">
          @if (uptime(); as value) {
            <p class="lg:text-right">
              <span data-overall-uptime [class]="figure"
                >{{ value.slice(0, -1) }}<span class="text-unit">%</span></span
              >
              <span data-uptime-label class="mt-2 block text-2xl">{{ uptimeLabel() }}</span>
            </p>
          } @else {
            <p data-working class="lg:text-right">
              <span [class]="figure"
                >{{ working() }} <span class="text-unit tracking-normal">de</span>
                {{ total() }}</span
              >
              &ngsp;<span class="mt-2 block text-2xl">partes funcionando</span>
            </p>
          }
          <div class="flex w-full flex-col items-start gap-3 lg:max-w-md lg:items-end">
            <app-unit-blocks class="h-8 w-full" [total]="total()" [on]="working()" />
            @if (uptime()) {
              <p data-working [class]="pill">{{ working() }} de {{ total() }} partes funcionando</p>
            }
          </div>
        </div>
      } @else if (failed()) {
        <div class="flex flex-col items-start gap-6 lg:justify-between">
          <p class="text-lg text-fg-muted">{{ summary().body }}</p>
          <button
            type="button"
            data-retry
            (click)="retry.emit()"
            class="press inline-flex min-h-action items-center gap-2 rounded-button bg-white px-6 text-base font-semibold
                   text-black focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-blue"
          >
            <app-icon name="refresh" [size]="20" />Tentar de novo
          </button>
        </div>
      } @else if (loading()) {
        <div
          aria-hidden="true"
          class="flex animate-pulse flex-col gap-4 motion-reduce:animate-none"
        >
          <span class="h-18 w-3/5 rounded-inner bg-fg/[0.07]"></span>
          <span class="h-8 rounded-inner bg-fg/[0.07]"></span>
        </div>
      }
    </app-painted-card>
  `,
})
export class StatusHero {
  readonly summary = input.required<Summary>();
  readonly status = input.required<PublicStatus | null>();
  readonly range = input.required<number>();
  readonly checkedAt = input.required<string | null>();
  readonly failed = input(false);
  readonly loading = input(false);
  readonly retry = output<void>();

  protected readonly figure =
    'block text-7xl leading-none tracking-tighter tabular-nums sm:text-8xl xl:text-9xl';
  protected readonly pill =
    'inline-flex min-h-9 items-center gap-2 rounded-full bg-black px-4 text-sm text-white tabular-nums';

  protected readonly paint = computed(() => PAINT[this.summary().tone]);
  protected readonly total = computed(() => this.status()?.components.length ?? 0);
  /** A mesma conta dos chips: só o que diz «Funcionando». */
  protected readonly working = computed(
    () => this.status()?.components.filter((c) => c.status === 'OPERATIONAL').length ?? 0,
  );
  /** Sem nenhuma parte conferida, «0 de 6» soaria como tudo fora do ar. */
  protected readonly counted = computed(
    () => this.status()?.components.some((c) => c.status !== 'UNKNOWN') ?? false,
  );
  /** Só com tudo funcionando: 99,8% ao lado de «fora do ar» diria que está quase tudo bem. */
  protected readonly uptime = computed(() =>
    this.summary().tone === 'ok'
      ? overallUptime(this.status()?.components ?? [], this.range())
      : null,
  );
  protected readonly uptimeLabel = computed(() => {
    const days = measuredDays(this.status()?.components ?? [], this.range());
    return `no ar em ${days} ${days === 1 ? 'dia' : 'dias'}, na média das partes`;
  });
}

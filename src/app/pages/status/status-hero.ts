import { IMAGE_LOADER, NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { HERO_CAR, heroCarFile } from '../../components/vehicles/car-image/hero-car';
import { Icon } from '../../components/core/icon/icon';
import type { IconName } from '../../components/core/icon/icon-set';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import type { PublicStatus, StatusLevel } from '../../types/status.types';
import {
  daysWithoutFailure,
  measuredDays,
  measuredLabel,
  overallUptime,
  percent,
  troubleFor,
  type Summary,
} from './status.copy';

/** Uma parte no cartão escuro: o mesmo ícone e a mesma ordem dos cartões de baixo. */
export interface PartBlock {
  readonly key: string;
  readonly icon: IconName;
  readonly level: StatusLevel;
}

/** Bloco cheio = funcionando. Vazio com contorno = a parte com problema. */
export const BLOCK: Record<StatusLevel, string> = {
  OPERATIONAL: 'bg-emerald-700 text-white',
  SLOW: 'ring-2 ring-inset ring-amber-300 text-amber-300',
  DOWN: 'ring-2 ring-inset ring-rose-400 text-rose-300',
  UNKNOWN: 'bg-surface-strong text-fg-muted',
};

/**
 * A abertura, como a do Painel: o laranja da marca diz o estado numa frase, com o carro da entrada,
 * e três cartões menores trazem os números. O laranja é sempre laranja, então quem avisa da queda
 * são a frase, o selo, o bloco vazio e o cartão branco no lugar da média.
 */
@Component({
  selector: 'app-status-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, KpiCard, NgOptimizedImage],
  providers: [{ provide: IMAGE_LOADER, useValue: heroCarFile }],
  host: { class: 'grid grid-cols-2 gap-3 lg:grid-cols-4 lg:grid-rows-2 lg:gap-6' },
  template: `
    <section
      data-summary
      [attr.data-state]="summary().tone"
      class="enter-up relative isolate col-span-2 flex min-h-104 flex-col items-start gap-4 overflow-hidden rounded-card
             bg-primary-500 p-6 text-white md:min-h-112 md:p-8 lg:row-span-2 lg:min-h-120"
      [class.lg:col-span-4]="failed()"
    >
      <!-- Mudou o estado: o leitor de tela diz a mensagem inteira, sem a hora, que muda a cada minuto. -->
      <div aria-live="polite" aria-atomic="true" class="flex flex-col items-start gap-4">
        @if (badge(); as words) {
          <p
            data-badge
            class="inline-flex min-h-9 items-center gap-2 rounded-full bg-white px-4 text-base font-semibold text-rose-700"
          >
            <app-icon name="alert" [size]="20" />{{ words }}
          </p>
        }
        <p data-summary-title [class]="title()">{{ summary().title }}</p>
        @if (summary().tone !== 'ok') {
          <p data-summary-body class="sr-only">{{ summary().body }}</p>
        }
      </div>
      @if (checkedAt(); as time) {
        <p
          data-updated
          class="mt-auto inline-flex min-h-9 items-center gap-2 rounded-full bg-black px-4 text-sm text-white tabular-nums"
        >
          <app-icon name="clock" [size]="16" />Conferido às {{ time }}
        </p>
      }
      @if (failed()) {
        <button
          type="button"
          data-retry
          (click)="retry.emit()"
          class="press mt-auto inline-flex min-h-action items-center gap-2 rounded-button bg-black px-6 text-base
                 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <app-icon name="refresh" [size]="20" />Tentar de novo
        </button>
      }
      <img
        [ngSrc]="car"
        ngSrcset="960w, 1536w, 1900w"
        sizes="(min-width: 1024px) 40vw, (min-width: 768px) 77vw, 112vw"
        width="1900"
        height="933"
        priority
        alt=""
        class="pointer-events-none absolute -right-[14%] bottom-14 -z-10 h-auto w-[112%] max-w-3xl md:-right-[4%] md:bottom-8 md:w-4/5"
        [class.invisible]="!carReady()"
        [class.drive-in]="carReady()"
        (load)="carReady.set(true)"
      />
    </section>

    @if (status(); as s) {
      @if (trouble(); as t) {
        <div
          app-kpi-card
          data-trouble
          variant="light"
          icon="alert"
          [plainIcon]="true"
          [label]="t.label"
          [anchored]="true"
          [stagger]="1"
          [value]="t.value"
          [detail]="t.detail"
        ></div>
      } @else {
        <!-- O anel arredonda para inteiro: «99%» ao lado de «99,9%» pareceria outra conta. Aqui ele só desenha. -->
        <div
          app-kpi-card
          data-overall-uptime
          class="[&_[data-kpi-ring]_span]:hidden"
          variant="emerald"
          icon="gauge"
          label="Média no ar"
          placeholder="dash"
          drawing="ring"
          [anchored]="true"
          [stagger]="1"
          [countTo]="uptime()"
          [format]="percentText"
          [parts]="uptimeParts()"
          [detail]="uptimeDetail()"
        ></div>
      }
      <div
        app-kpi-card
        data-days-without-failure
        variant="blue"
        icon="calendar"
        label="Sem queda"
        placeholder="dash"
        [anchored]="true"
        [stagger]="2"
        [countTo]="calm().days"
        [suffix]="calm().days === 1 ? ' dia' : ' dias'"
        [detail]="calm().detail"
      ></div>
      <section
        data-working
        class="enter-up col-span-2 flex min-h-39 flex-col justify-between gap-4 rounded-card bg-surface p-card lg:min-h-46"
        style="--stagger-i: 3"
      >
        <div class="flex items-baseline justify-between gap-4">
          <h2 class="text-base/5">Partes funcionando</h2>
          <p class="text-figure font-semibold tabular-nums">
            {{ counted() ? working() : '—' }}&ngsp;<span
              class="text-unit font-medium tracking-normal"
              >de {{ blocks().length }}</span
            >
          </p>
        </div>
        <div aria-hidden="true" class="grid grid-cols-6 gap-2 lg:gap-3">
          @for (block of blocks(); track block.key) {
            <span
              data-block
              [attr.data-level]="block.level"
              class="grid h-14 place-items-center rounded-xl lg:h-18"
              [class]="paint[block.level]"
            >
              <app-icon [name]="block.icon" [size]="24" />
            </span>
          }
        </div>
      </section>
    } @else if (loading()) {
      @for (tile of skeleton; track $index) {
        <div aria-hidden="true" [class]="tile">
          <div
            class="h-full animate-pulse rounded-inner bg-fg/[0.07] motion-reduce:animate-none"
          ></div>
        </div>
      }
    }
  `,
})
export class StatusHero {
  readonly summary = input.required<Summary>();
  readonly status = input.required<PublicStatus | null>();
  readonly blocks = input.required<readonly PartBlock[]>();
  readonly range = input.required<number>();
  readonly checkedAt = input.required<string | null>();
  readonly failed = input(false);
  readonly loading = input(false);
  readonly retry = output<void>();

  protected readonly car = HERO_CAR;
  /** Entra quando o arquivo chega: antes disso não há o que mover. */
  protected readonly carReady = signal(false);
  protected readonly paint = BLOCK;
  protected readonly percentText = percent;
  private readonly tile = 'h-39 rounded-card bg-surface p-card lg:h-auto lg:min-h-46';
  protected readonly skeleton = [this.tile, this.tile, `${this.tile} col-span-2`];

  /** Uma frase curta é grande; a da queda traz a parte e a hora, e o carro ainda precisa caber. */
  protected readonly title = computed(
    () =>
      'max-w-xl leading-tight tracking-tight text-balance ' +
      (this.summary().title.length > 24 ? 'text-3xl xl:text-4xl' : 'text-5xl xl:text-6xl'),
  );
  protected readonly badge = computed(() => {
    const tone = this.summary().tone;
    return tone === 'down' ? 'Fora do ar' : tone === 'slow' ? 'Lento' : null;
  });
  /** A mesma conta dos selos: só o que diz «Funcionando». */
  protected readonly working = computed(
    () => this.blocks().filter((b) => b.level === 'OPERATIONAL').length,
  );
  /** Sem nenhuma parte conferida, «0 de 6» soaria como tudo fora do ar. */
  protected readonly counted = computed(() => this.blocks().some((b) => b.level !== 'UNKNOWN'));

  /** No lugar da média quando algo falha: 99,8% ao lado de «fora do ar» diria que está quase bem. */
  protected readonly trouble = computed(() => {
    const s = this.status();
    const tone = this.summary().tone;
    if (!s || (tone !== 'down' && tone !== 'slow')) return null;
    const level = tone === 'down' ? 'DOWN' : 'SLOW';
    const hit = s.components.filter((c) => c.status === level).length;
    const parts = hit === 1 ? '1 parte' : `${hit} partes`;
    const lasting = troubleFor(s, level);
    return {
      label: tone === 'down' ? 'Fora do ar' : 'Lento',
      value: lasting ?? 'Agora',
      detail: tone === 'down' ? `${parts} com queda` : `${parts} com lentidão`,
    };
  });

  /** Vale também enquanto o estado de agora ainda está sendo conferido: o histórico já existe. */
  protected readonly uptime = computed(() =>
    this.trouble() ? null : overallUptime(this.status()?.components ?? [], this.range()),
  );
  protected readonly uptimeParts = computed(() => {
    const done = this.uptime();
    return done === null ? null : { done, of: 100 };
  });
  protected readonly uptimeDetail = computed(() =>
    this.uptime() === null
      ? 'Histórico indisponível'
      : measuredLabel(measuredDays(this.status()?.components ?? [], this.range())),
  );
  protected readonly calm = computed(() => {
    const s = this.status();
    return s ? daysWithoutFailure(s) : { days: null, detail: '' };
  });
}

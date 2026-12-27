import { NgOptimizedImage, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { timeout } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Icon } from '../../components/core/icon/icon';
import type { IconName } from '../../components/core/icon/icon-set';
import { StatusChip, type StatusChipTone } from '../../components/core/status-chip/status-chip';
import {
  SegmentedToggle,
  type SegmentedToggleOption,
} from '../../components/segmented-toggle/segmented-toggle';
import { holdDarkWhileAlive } from '../../services/theme.service';
import { UiNext } from '../../services/ui-next.service';
import type { PublicStatus, StatusComponentKey, StatusLevel } from '../../types/status.types';
import { nowHhMmInBusinessTz } from '../../utils/business-clock';
import { DAY_BAR, StatusDays } from './status-days';
import { BLOCK, StatusHero } from './status-hero';
import {
  CHECKING,
  COMPONENT_LABEL,
  incidentView,
  levelLabel,
  quietHistory,
  summaryOf,
  uptimeOf,
} from './status.copy';
import { StatusService } from './status.service';

/** A página só atualiza sozinha 1x por minuto — o servidor já guarda a resposta por 60 s. */
export const STATUS_REFRESH_MS = 60_000;

/** Servidor calado por este tempo é falha: um «Tudo funcionando» velho não pode ficar na tela. */
export const STATUS_TIMEOUT_MS = 10_000;

type Range = 30 | 90;

const PART_ICON: Record<StatusComponentKey, IconName> = {
  AUTH: 'key',
  RENTALS: 'car',
  PAYMENTS: 'money',
  EMAIL: 'mail',
  SIGNATURE: 'edit',
  DRIVER_APP: 'steering-wheel',
};

const LEVEL_TONE: Record<StatusLevel, StatusChipTone> = {
  OPERATIONAL: 'green',
  SLOW: 'amber',
  DOWN: 'red',
  UNKNOWN: 'neutral',
};

/** As cores da marca no disco do ícone, para as seis partes não parecerem uma só repetida. */
const DISC: Record<StatusComponentKey, string> = {
  AUTH: 'bg-primary-500 text-white',
  RENTALS: 'bg-brand-blue text-on-brand-blue',
  PAYMENTS: 'bg-emerald-700 text-white',
  EMAIL: 'bg-brand-blue text-on-brand-blue',
  SIGNATURE: 'bg-primary-500 text-white',
  DRIVER_APP: 'bg-white text-black',
};

/** Quem está com problema vem primeiro. */
const URGENCY: Record<StatusLevel, number> = { DOWN: 0, SLOW: 1, UNKNOWN: 2, OPERATIONAL: 2 };

const LEGEND: readonly { readonly level: StatusLevel; readonly label: string }[] = [
  { level: 'OPERATIONAL', label: 'Funcionou' },
  { level: 'SLOW', label: 'Lentidão' },
  { level: 'DOWN', label: 'Queda' },
  { level: 'UNKNOWN', label: 'Sem registro' },
];

/**
 * Página pública «MyCarsHub Status» (`/status`). Sempre escura, como o login (ver
 * `theme-scope.ts`), mobile-first, sem jargão. Se a API não responde, NÃO afirma que está
 * tudo bem: mostra «Não conseguimos verificar agora».
 *
 * `ui-next` aqui vale só para esta tela: o serviço `UiNext` é das cascas com login. A classe traz os
 * tokens (cantos, respiro, letra) e o `UiNext` local, ligado, os cartões e seletores do visual novo.
 */
@Component({
  selector: 'app-status-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ui-next dark block min-h-dvh bg-canvas font-body text-fg antialiased' },
  providers: [{ provide: UiNext, useValue: { on: signal(true).asReadonly() } }],
  imports: [
    Icon,
    NgOptimizedImage,
    RouterLink,
    SegmentedToggle,
    StatusChip,
    StatusDays,
    StatusHero,
  ],
  template: `
    <header
      class="flex items-center justify-between gap-3 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 md:px-8 xl:px-12"
    >
      <a routerLink="/" aria-label="MyCarsHub, início" [class]="link">
        <img
          ngSrc="svg/logo-my-cars-hub-complete.svg"
          width="173"
          height="23"
          priority
          disableOptimizedSrcset
          alt=""
          class="h-5 w-auto brightness-0 invert"
        />
      </a>
      <a routerLink="/" [class]="link"><app-icon name="arrow-left" [size]="20" />Voltar ao site</a>
    </header>

    <main class="flex flex-col gap-12 px-5 pt-4 pb-12 md:px-8 lg:gap-16 xl:px-12">
      <div class="flex flex-col gap-5">
        <h1 class="text-2xl tracking-tight lg:text-3xl">Status do MyCarsHub</h1>
        <app-status-hero
          [summary]="summary()"
          [status]="status()"
          [blocks]="parts()"
          [range]="range()"
          [checkedAt]="updatedAt()"
          [failed]="failed()"
          [loading]="loading()"
          (retry)="load()"
        />
        @if (summary().tone !== 'ok') {
          <!-- O leitor de tela já ouviu esta frase no aviso de cima. -->
          <p aria-hidden="true" class="text-lg text-fg-muted">{{ summary().body }}</p>
        }
      </div>

      @if (status()) {
        <section aria-labelledby="partes" class="flex flex-col gap-5">
          <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
            <h2 id="partes" class="text-2xl tracking-tight lg:text-3xl">Como está cada parte</h2>
            <app-segmented-toggle
              ariaLabel="Período do histórico"
              [options]="ranges"
              [value]="range()"
              (selectionChange)="range.set($event)"
            />
          </div>

          <ul class="grid gap-3 md:grid-cols-2 xl:grid-cols-3 xl:gap-6">
            @for (c of parts(); track c.key; let i = $index) {
              <li
                data-component
                [attr.data-key]="c.key"
                class="enter-up flex min-w-0 flex-col rounded-card bg-surface p-card"
                [style.--stagger-i]="i + 3"
              >
                <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3">
                  <span
                    aria-hidden="true"
                    class="grid size-12 place-items-center rounded-full"
                    [class]="c.disc"
                  >
                    <app-icon [name]="c.icon" [size]="24" />
                  </span>
                  <div class="min-w-0">
                    <h3 data-name class="text-base/5">{{ c.name }}</h3>
                    <app-status-chip class="mt-1.5" size="sm" [tone]="c.tone">{{
                      c.state
                    }}</app-status-chip>
                  </div>
                  <p class="text-right">
                    @if (c.uptime; as value) {
                      <span data-uptime class="text-3xl tracking-tight tabular-nums"
                        >{{ value.slice(0, -1)
                        }}<span class="text-base tracking-normal">%</span></span
                      >
                      <span class="block text-sm text-fg-muted">no ar</span>
                    } @else {
                      <span class="text-sm text-fg-muted">Sem histórico</span>
                    }
                  </p>
                </div>
                <app-status-days class="mt-auto pt-2" [days]="c.days" [name]="c.name" />
              </li>
            }
          </ul>

          <ul aria-label="Legenda" class="flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg-muted">
            @for (item of legend; track item.level) {
              <li class="flex items-end gap-2">
                <span aria-hidden="true" class="flex h-7 w-1 items-end">
                  <span class="w-full rounded-full" [class]="bar[item.level]"></span>
                </span>
                {{ item.label }}
              </li>
            }
            <li class="w-full self-end sm:ml-auto sm:w-auto">
              De {{ range() }} dias atrás até hoje
            </li>
          </ul>
        </section>

        <section aria-labelledby="incidentes" class="flex flex-col gap-5">
          <h2 id="incidentes" class="text-2xl tracking-tight lg:text-3xl">
            O que aconteceu recentemente
          </h2>
          @if (incidents().length === 0) {
            @if (quiet(); as words) {
              <p data-no-incidents [class]="note">
                <app-icon name="check-circle" [size]="28" class="text-success-500" />{{ words }}
              </p>
            } @else {
              <p data-no-history [class]="note">
                <app-icon name="clock" [size]="28" class="text-fg-muted" />Histórico indisponível
                agora.
              </p>
            }
          } @else {
            <ul class="flex flex-col gap-7 rounded-card bg-surface p-card lg:p-8">
              @for (i of incidents(); track i.startedAt + i.parts) {
                <li
                  data-incident
                  class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 md:grid-cols-[auto_minmax(0,1fr)_auto_8rem] md:items-center"
                >
                  <p
                    data-day-tile
                    aria-hidden="true"
                    class="flex size-16 flex-col items-center justify-center rounded-xl bg-brand-blue text-on-brand-blue"
                  >
                    <span class="text-2xl leading-none tracking-tight tabular-nums">{{
                      i.day
                    }}</span>
                    <span class="mt-1 text-sm leading-none">{{ i.month }}</span>
                  </p>
                  <div class="min-w-0">
                    <h3 class="text-lg leading-6">{{ i.parts }}</h3>
                    <p class="mt-1 text-base text-fg-muted">{{ i.start }}. {{ i.note }}</p>
                  </div>
                  <div class="col-start-2 flex items-center justify-between gap-4 md:contents">
                    <app-status-chip [tone]="i.kind === 'DOWN' ? 'red' : 'amber'">{{
                      i.kindLabel
                    }}</app-status-chip>
                    <p class="text-right text-2xl tracking-tight whitespace-nowrap tabular-nums">
                      @if (i.length) {
                        <span class="sr-only">Durou </span>{{ i.length }}
                      } @else {
                        Agora
                      }
                    </p>
                  </div>
                </li>
              }
            </ul>
          }
        </section>
      } @else if (loading()) {
        <div
          data-loading
          aria-hidden="true"
          class="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-6"
        >
          @for (key of skeleton; track key) {
            <div class="h-36 rounded-card bg-surface p-card">
              <div
                class="flex h-full animate-pulse flex-col justify-between motion-reduce:animate-none"
              >
                <span class="size-12 rounded-full bg-fg/[0.07]"></span>
                <span class="h-8 rounded-inner bg-fg/[0.07]"></span>
              </div>
            </div>
          }
        </div>
      }

      <footer class="text-base text-fg-muted">
        <p>Esta página se atualiza sozinha a cada minuto.</p>
        @if (whatsappUrl) {
          <p class="flex flex-wrap items-center gap-x-2">
            Algo não funciona e não aparece aqui?
            <a
              [href]="whatsappUrl"
              [class]="link + ' text-fg underline underline-offset-4'"
              rel="noopener"
              target="_blank"
              >Fale com o suporte</a
            >
          </p>
        }
      </footer>
    </main>
  `,
})
export class StatusPage implements OnInit {
  private readonly service = inject(StatusService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly status = signal<PublicStatus | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly range = signal<Range>(90);
  protected readonly updatedAt = signal<string | null>(null);

  protected readonly link =
    'inline-flex min-h-11 min-w-11 items-center gap-2 rounded-lg text-base focus-visible:outline-2 ' +
    'focus-visible:outline-offset-2 focus-visible:outline-brand-blue';
  protected readonly note = 'flex items-center gap-4 rounded-card bg-surface p-5 text-lg lg:p-6';
  protected readonly bar = DAY_BAR;
  protected readonly legend = LEGEND;
  protected readonly skeleton = Object.keys(PART_ICON);
  protected readonly ranges: readonly SegmentedToggleOption<Range>[] = [
    { value: 30, label: '30 dias' },
    { value: 90, label: '90 dias' },
  ];

  protected readonly whatsappUrl = environment.supportWhatsapp
    ? `https://wa.me/${environment.supportWhatsapp}`
    : null;

  protected readonly summary = computed(() =>
    this.loading() ? CHECKING : summaryOf(this.status()),
  );
  protected readonly parts = computed(() =>
    [...(this.status()?.components ?? [])]
      .sort((a, b) => URGENCY[a.status] - URGENCY[b.status])
      .map((c) => ({
        key: c.key,
        name: COMPONENT_LABEL[c.key],
        icon: PART_ICON[c.key],
        // Com problema, o disco repete o bloco vazio de cima: verde ao lado de «Fora do ar» confunde.
        disc: c.status === 'DOWN' || c.status === 'SLOW' ? BLOCK[c.status] : DISC[c.key],
        level: c.status,
        tone: LEVEL_TONE[c.status],
        state: levelLabel(c.status),
        uptime: uptimeOf(c, this.range()),
        days: c.days.slice(-this.range()),
      })),
  );
  protected readonly incidents = computed(() =>
    (this.status()?.incidents ?? []).slice(0, 15).map((i) => incidentView(i)),
  );
  protected readonly quiet = computed(() => {
    const s = this.status();
    return s && quietHistory(s);
  });

  constructor() {
    holdDarkWhileAlive();
  }

  ngOnInit(): void {
    this.load();
    if (isPlatformBrowser(this.platformId)) {
      const timer = setInterval(() => this.load(), STATUS_REFRESH_MS);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    }
  }

  protected load(): void {
    this.service
      .get()
      .pipe(timeout(STATUS_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.status.set(s);
          this.failed.set(false);
          this.loading.set(false);
          this.updatedAt.set(nowHhMmInBusinessTz(new Date(s.generatedAt)));
        },
        error: () => {
          // Nunca deixa a última resposta boa «morrer» como se fosse atual.
          this.status.set(null);
          this.failed.set(true);
          this.loading.set(false);
          this.updatedAt.set(null);
        },
      });
  }
}

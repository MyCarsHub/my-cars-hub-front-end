import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  output,
} from '@angular/core';

import { CarImage } from '../../vehicles/car-image/car-image';
import { VehicleThumb, VehicleThumbSource } from '../../vehicles/vehicle-thumb/vehicle-thumb';
import { Icon } from '../icon/icon';
import { Initials } from '../initials/initials';
import type { IconName } from '../icon/icon-set';
import { playsOnce } from './plays-once';

/** Uma linha de "o que acontece agora". */
export interface ResultStep {
  readonly icon: IconName;
  readonly title: string;
  readonly detail?: string;
}

/** Verde é dinheiro que entrou ou saiu; o resto é azul. */
export type ResultTone = 'blue' | 'green';

const TONE: Record<ResultTone, Record<'top' | 'text' | 'disc' | 'ring' | 'check' | 'close', string>> = {
  blue: {
    top: 'bg-brand-blue',
    text: 'text-on-brand-blue',
    disc: 'bg-black border-brand-blue',
    ring: 'text-black',
    check: 'text-white',
    close: 'before:bg-white/50',
  },
  // Branco neste verde passa dos 3:1 do texto GRANDE: aqui em cima só vai o título.
  green: {
    top: 'bg-emerald-600',
    text: 'text-white',
    disc: 'bg-white border-emerald-600',
    ring: 'text-white',
    check: 'text-emerald-600',
    close: 'before:bg-white/22',
  },
};

/**
 * Deu certo, como nas pranchas `LuxoMultaPaga` (celular) e `LuxoCriadoTab`/`Desk`: a cor em cima e,
 * embaixo, um cartão BRANCO nos dois temas com o que acontece agora. Por dentro do cartão os tokens
 * de texto valem os do claro, então o conteúdo de quem usa (`ng-content`) também lê bem.
 *
 * A entrada, uma vez só e em menos de 900ms: a cor desce do alto, o retrato (o carro do registro ou
 * as iniciais da pessoa) salta, o anel fecha e vira disco, o certo se risca, e o cartão branco sobe
 * com os passos em cascata. As ações são da folha e não esperam nada.
 */
@Component({
  selector: 'app-result-success',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CarImage, Icon, Initials, VehicleThumb],
  // O cartão que sobe não aumenta o que a folha rola, e só some atrás das ações.
  host: { class: 'flex grow flex-col overflow-clip' },
  styles: `
    /* Um quadro: o carro de antes está parado em cima deste, igual, até sair. */
    .park-in { animation: park-in 1ms linear 450ms backwards; }
    @keyframes park-in { from { opacity: 0; } }
  `,
  template: `
    <header
      [class]="look().text"
      class="relative isolate px-6 pt-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] pb-15 touch-none md:min-h-82 md:touch-auto md:overflow-hidden md:p-9"
      data-sheet-handle
    >
      <span
        class="absolute inset-0 -z-10"
        [class]="look().top"
        [class.drop-in]="playing() && !carParked()"
        aria-hidden="true"
        data-testid="result-colour"
      ></span>
      <button
        type="button"
        aria-label="Fechar"
        data-testid="bottom-sheet-close"
        (click)="dismissed.emit()"
        [class]="look().close"
        class="press absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-10 grid size-11 place-items-center rounded-full
               before:absolute before:inset-1 before:-z-10 before:rounded-full
               focus:outline-none focus-visible:ring-2 focus-visible:ring-current
               md:top-4 md:right-4 md:left-auto md:text-black md:before:bg-white"
      >
        <app-icon name="close" />
      </button>

      <div class="relative" [class]="portrait() ? 'size-28' : 'size-20'">
        @if (vehicle(); as source) {
          <app-vehicle-thumb
            [vehicle]="source"
            sizes="112px"
            class="size-full! rounded-full! bg-white! text-black! [--enter-at:170ms] [--pop-peak:1.06]"
            [class.pop]="playing()"
          />
        } @else if (person()) {
          <app-initials
            [name]="person()"
            class="size-full! bg-white! pr-1 text-4xl! font-light! tracking-tight text-black! [--enter-at:170ms] [--pop-peak:1.06]"
            [class.pop]="playing()"
          />
        } @else if (photo(); as src) {
          <img
            [src]="src"
            [alt]="photoAlt()"
            class="size-full rounded-full bg-white/30 object-cover [--enter-at:260ms] [--pop-peak:1.04]"
            [class.pop]="playing()"
          />
        }
        <span
          class="absolute grid place-items-center"
          [class]="portrait() ? '-right-2.5 -bottom-1.5 size-13.5' : 'inset-0'"
          aria-hidden="true"
          data-testid="result-badge"
        >
          <span
            class="absolute inset-0 rounded-full [--enter-at:420ms] [--pop-peak:1.06]"
            [class]="look().disc + (portrait() ? ' border-5' : '')"
            [class.pop]="playing()"
          ></span>
          @if (playing()) {
            <svg
              viewBox="0 0 100 100"
              fill="none"
              stroke="currentColor"
              stroke-width="7"
              class="absolute -rotate-90"
              [class]="look().ring + (portrait() ? ' size-11' : ' size-full')"
            >
              <circle
                cx="50"
                cy="50"
                r="46.5"
                pathLength="100"
                class="stroke-in [--enter-at:260ms]"
              />
            </svg>
          }
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.7"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="relative"
            [class]="look().check + (portrait() ? ' size-6' : ' size-7')"
          >
            <path
              d="M4.55 12.65l5 4.9 9.75-10.8"
              pathLength="100"
              class="[--enter-at:560ms]"
              [class.stroke-in]="playing()"
            />
          </svg>
        </span>
      </div>

      <h2
        [id]="titleId()"
        class="mt-5 max-w-[17ch] text-4xl leading-[1.1] tracking-tighter text-balance [--enter-at:260ms] lg:text-5xl"
        [class.enter-up]="playing()"
      >
        @if (lead()) {
          <span class="block font-light">{{ lead() }}</span>{{ ' ' }}
        }
        <span class="font-semibold">{{ title() }}</span>
      </h2>

      @if (car()) {
        <app-car-image
          tone="light"
          sizes="448px"
          class="pointer-events-none absolute -right-6 bottom-0 hidden w-md [--enter-at:260ms] md:block lg:w-139"
          [class.drive-in]="playing() && !carParked()"
          [class.park-in]="playing() && carParked()"
        />
      }
    </header>

    <div
      [class.enter-up]="playing()"
      class="relative mx-2 -mt-9 flex flex-col gap-5 rounded-[2.125rem] bg-white p-5.5 text-fg empty:hidden
             [--color-chip-neutral:var(--color-neutral-100)] [--color-fg-body:var(--color-neutral-800)]
             [--color-fg-muted:var(--color-neutral-600)] [--color-fg-soft:var(--color-neutral-700)]
             [--color-fg-subtle:var(--color-neutral-600)] [--color-fg:var(--color-neutral-900)]
             [--color-surface:var(--color-white)] [--color-surface-muted:var(--color-neutral-50)]
             [--enter-at:230ms] [--enter-opacity:1] [--enter-y:18rem] [--enter-ms:350ms] *:[--enter-ms:260ms] *:[--enter-opacity:0]
             *:[--enter-y:0.75rem] md:animate-none!
             md:mx-0 md:mt-0 md:rounded-none md:px-9 md:pt-8.5 md:pb-0"
    >
      @if (message()) {
        <p class="text-base leading-snug text-pretty text-fg-body [--enter-at:440ms]" [class.enter-up]="playing()">{{ message() }}</p>
      }
      @if (steps().length) {
        <section>
          @if (stepsTitle()) {
            <h3 class="mb-3.5 text-base text-fg-muted [--enter-at:440ms]" [class.enter-up]="playing()">{{ stepsTitle() }}</h3>
          }
          <ul class="flex flex-col gap-3 md:grid md:auto-cols-fr md:grid-flow-col md:gap-5.5">
            @for (step of steps(); track $index) {
              <li
                class="flex items-center gap-3.5 [--enter-at:480ms] md:flex-col md:items-start md:gap-3"
                [class.enter-up]="playing()"
                [style.--stagger-i]="$index"
              >
                <span class="grid size-11 shrink-0 place-items-center rounded-full bg-chip-neutral">
                  <app-icon [name]="step.icon" [size]="24" />
                </span>
                <span class="min-w-0">
                  <b class="block text-base leading-snug font-semibold">{{ step.title }}</b>
                  @if (step.detail) {
                    <small class="block text-sm text-fg-muted">{{ step.detail }}</small>
                  }
                </span>
              </li>
            }
          </ul>
        </section>
      }
      <ng-content />
    </div>
  `,
})
export class ResultSuccess {
  readonly titleId = input.required<string>();
  readonly lead = input('');
  readonly title = input.required<string>();
  readonly message = input('');
  readonly tone = input<ResultTone>('blue');
  readonly photo = input<string | null>(null);
  readonly photoAlt = input('');
  /** O carro do registro: a foto enviada ou o desenho do modelo, no lugar de `photo`. */
  readonly vehicle = input<VehicleThumbSource | null>(null);
  /** De quem é o acontecimento: as iniciais no retrato. */
  readonly person = input('');
  readonly car = input(false, { transform: booleanAttribute });
  /** O carro já estava neste lugar: só aparece, quando o de antes sai. */
  readonly carParked = input(false);
  readonly stepsTitle = input('');
  readonly steps = input<readonly ResultStep[]>([]);

  readonly dismissed = output<void>();

  protected readonly playing = playsOnce();
  protected readonly portrait = computed(() => !!this.vehicle() || !!this.person() || !!this.photo());
  protected readonly look = computed(() => TONE[this.tone()]);
}

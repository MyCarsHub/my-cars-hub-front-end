import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';
import { CarImage } from '../../../components/vehicles/car-image/car-image';
import { carLook } from '../../../components/vehicles/car-image/car-look';
import type { OwnCar } from '../../../types/own-car.types';
import { formatPlate } from '../../../utils/display-format';
import { carName } from '../../driver-owner/car/own-car.model';

interface Later {
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
  readonly route: string;
}

const GOAL: Later = {
  icon: 'target',
  title: 'Definir sua meta',
  text: 'Quanto você quer ganhar por dia.',
  route: '/meu-painel/metas',
};
const COSTS: Later = {
  icon: 'wallet',
  title: 'Custos do carro',
  text: 'Combustível, lavagem e manutenção.',
  route: '/meu-painel/custos',
};
const FINES: Later = {
  icon: 'alert',
  title: 'Lançar uma multa',
  text: 'Para não perder o desconto de quem paga no prazo.',
  route: '/minhas-multas/nova',
};
const CAR: Later = {
  icon: 'car',
  title: 'Cadastrar o seu carro',
  text: 'Para ver o custo por km e o que vence.',
  route: '/meu-carro/novo',
};

/**
 * "Tudo pronto" (drawing `MdoPronto`): the ring closes and the check appears, once. It only tells what
 * really happened: without a car there is no "1º carro", and the goal is one of the next steps.
 */
@Component({
  selector: 'app-driver-ready',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, CarImage, Icon],
  host: { class: 'flex flex-col gap-4' },
  styles: `
    .ring {
      stroke-dasharray: 126;
      stroke-dashoffset: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      .drive {
        animation: ready-drive 900ms var(--ease-ios) both;
      }
      .ring {
        animation: ready-ring 700ms var(--ease-ios) 400ms both;
      }
      .tick {
        animation: ready-tick 320ms var(--ease-ios) 1000ms both;
      }
    }
    @keyframes ready-drive {
      from {
        opacity: 0;
        transform: translateX(-40%);
      }
    }
    @keyframes ready-ring {
      from {
        stroke-dashoffset: 126;
      }
    }
    @keyframes ready-tick {
      from {
        opacity: 0;
        transform: scale(0.4);
      }
    }
  `,
  template: `
    <div class="grid gap-4" [class]="car() ? 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : ''">
      <section class="flex flex-col rounded-card bg-primary-500 p-card text-white lg:p-9">
        <div class="flex items-start justify-between gap-4">
          <h2 class="m-0 text-5xl font-normal tracking-tight focus:outline-none lg:text-6xl" tabindex="-1">
            Tudo <span class="block font-semibold">pronto</span>
          </h2>
          <span class="relative grid size-24 shrink-0 place-items-center lg:size-30" aria-hidden="true">
            <svg viewBox="0 0 44 44" class="absolute inset-0 size-full -rotate-90" fill="none" stroke="currentColor" stroke-width="3">
              <circle class="ring" cx="22" cy="22" r="20" />
            </svg>
            <app-icon class="tick scale-140" name="check" [size]="40" />
          </span>
        </div>
        <p class="m-0 mt-4 text-lg/6">Lance o primeiro ganho e veja quanto sobra.</p>
        <ul class="m-0 mt-auto grid list-none grid-cols-2 gap-2.5 p-0 pt-6">
          @for (pill of pills(); track pill.title) {
            <li
              class="flex min-h-15 min-w-0 items-center gap-2 rounded-full border border-dashed border-white/60 bg-white/15 px-3 lg:gap-2.5 lg:px-4"
            >
              <span class="grid size-6 shrink-0 place-items-center rounded-full bg-white text-primary-500 lg:size-7" aria-hidden="true">
                <app-icon name="check" [size]="16" />
              </span>
              <span class="min-w-0 text-base/5 whitespace-nowrap"
                >{{ pill.title }}<small class="block truncate text-sm/4">{{ pill.text }}</small></span
              >
            </li>
          }
        </ul>
      </section>

      @if (car(); as own) {
        <section class="relative overflow-hidden rounded-card bg-brand-blue p-3 text-on-brand-blue" data-ready-car>
          <p class="m-0 inline-flex min-h-14 max-w-full items-center gap-3 rounded-full bg-white py-1.5 pr-5 pl-1.5 text-base text-black">
            <span class="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white" aria-hidden="true">
              <app-icon name="check" [size]="20" />
            </span>
            {{ title() }}
          </p>
          @if (look(); as art) {
            <app-car-image class="drive mx-auto mt-4 max-w-md" [body]="art.body" [color]="art.color" tone="light" sizes="(min-width: 640px) 448px, 80vw" />
          }
        </section>
      }
    </div>

    <section aria-labelledby="ready-later">
      <h3 class="m-0 mb-2 px-1.5 text-sm text-fg-muted lg:sr-only" id="ready-later">Quando puder</h3>
      <ul class="m-0 grid list-none overflow-hidden rounded-card bg-surface p-0 py-1.5 lg:grid-cols-3 lg:gap-4 lg:bg-transparent lg:py-0">
        @for (item of later(); track item.route) {
          <li class="contents">
            <button
              type="button"
              class="press flex w-full items-center gap-4 px-card py-3 text-left lg:flex-col lg:items-start lg:gap-5 lg:rounded-card lg:bg-surface lg:p-7
                     focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-400"
              [attr.data-later]="item.route"
              (click)="go(item.route)"
            >
              <span class="grid shrink-0 place-items-center lg:size-12 lg:rounded-full lg:bg-chip-neutral" aria-hidden="true">
                <app-icon [name]="item.icon" [size]="24" />
              </span>
              <span class="min-w-0 flex-1 text-base text-fg lg:text-lg"
                >{{ item.title }}<small class="block text-sm text-fg-muted lg:mt-1 lg:text-base">{{ item.text }}</small></span
              >
              <app-icon name="chevron-right" [size]="20" class="shrink-0 text-fg-faint lg:hidden!" />
            </button>
          </li>
        }
      </ul>
    </section>

    <div
      class="sticky bottom-0 z-10 mt-auto bg-linear-to-t from-canvas from-70% to-transparent pt-6
             pb-[max(1rem,env(safe-area-inset-bottom))] lg:static lg:mt-2 lg:max-w-sm lg:bg-none lg:p-0 lg:pb-12"
    >
      <button type="button" appButton full data-signup-start (click)="go('/meu-painel/ganhos')">
        Lançar o primeiro ganho
      </button>
    </div>
  `,
})
export class DriverReady {
  private readonly router = inject(Router);

  readonly name = input.required<string>();
  readonly category = input.required<string>();
  /** The car of the server's answer; `null` = "Agora não". */
  readonly car = input.required<OwnCar | null>();

  protected readonly pills = computed(() => {
    const car = this.car();
    return [
      { title: 'Conta criada', text: this.name().split(/\s+/)[0] },
      ...(car ? [{ title: '1º carro', text: formatPlate(car.plate) }] : []),
      { title: 'Sua CNH', text: `Categoria ${this.category()}` },
      { title: 'Grátis', text: 'Para 1 carro' },
    ];
  });
  protected readonly title = computed(() => {
    const car = this.car();
    return car ? `${carName(car)}, ${car.yearModel}` : '';
  });
  protected readonly look = computed(() => {
    const car = this.car();
    return car && carLook(car);
  });
  protected readonly later = computed(() => (this.car() ? [GOAL, FINES, COSTS] : [CAR, GOAL, COSTS]));

  protected go(route: string): void {
    void this.router.navigateByUrl(route, { replaceUrl: true });
  }
}

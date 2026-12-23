import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Button } from '../../../components/core/button/button';
import { DockStore } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PaintedCard, type PaintedTone } from '../../../components/core/painted-card/painted-card';
import { DriverPix } from './driver-pix';
import { DriverPixCode } from './driver-pix-code';
import type { PaidPeriods } from './driver-rental-next.model';
import { withCommas } from './driver-rental-next.model';
import type { Hero, HeroTone } from './driver-rental-view';

const TONE: Record<HeroTone, PaintedTone> = {
  overdue: 'orange',
  next: 'orange',
  clear: 'green',
  ended: 'white',
};

/**
 * What the driver has to pay now, new look: the amount, the day and how far the rental is, with the
 * Pix of that charge already open below. On the phone "Copiar código Pix" is the button of the bar.
 * With nothing to pay from here (paid up, ended, agreed outside, read-only support) there is no Pix.
 */
@Component({
  selector: 'app-driver-pay-now',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, DriverPixCode, Icon, PageCard, PaintedCard],
  providers: [DriverPix],
  host: { class: 'block space-y-stack' },
  template: `
    <app-painted-card [tone]="tone()" [attr.data-hero]="hero().tone">
      <div>
        <h2 class="m-0 text-base/6 font-normal">{{ label() }}</h2>
        <p class="m-0 text-5xl/13 font-medium tabular-nums wrap-anywhere" data-hero-value>
          {{ hero().value }}
        </p>
        <p class="mt-1 mb-0 text-base/6 text-pretty" data-hero-sub>{{ sub() }}</p>
      </div>
      @if (progress(); as p) {
        <div data-hero-progress>
          <div
            class="h-2 overflow-hidden rounded-full"
            [class]="ink() ? 'bg-black/15' : 'bg-white/30'"
            aria-hidden="true"
          >
            <i
              class="block h-full rounded-full"
              [class]="ink() ? 'bg-black' : 'bg-white'"
              [style.width.%]="p.percent"
            ></i>
          </div>
          <p class="mt-2 mb-0 text-base/6 tabular-nums">{{ p.text }}</p>
        </div>
      }
      @if (payable(); as charge) {
        <div class="flex flex-wrap gap-2">
          @if (!dock.visible() && pix.payload()) {
            <button type="button" appButton="black" (click)="pix.copy()" data-hero-copy>
              <app-icon name="copy" [size]="20" /> Copiar código Pix
            </button>
          }
          @if (charge.checkoutUrl; as url) {
            <button
              type="button"
              appButton="black"
              [disabled]="pix.linkLocked()"
              (click)="pix.openInvoice(url)"
              data-invoice
            >
              <app-icon name="receipt" [size]="20" /> Ver fatura
            </button>
          }
        </div>
      }
    </app-painted-card>

    @if (payable()) {
      <app-page-card title="Pagar por Pix" data-pix-card>
        <div
          class="flex flex-col gap-5 px-card pb-card sm:px-6 sm:flex-row sm:items-center [&_img]:mx-0 [&_img]:shrink-0"
        >
          <div class="contents"><app-driver-pix-code /></div>
        </div>
        <p class="m-0 px-card pb-card sm:px-6 text-sm/5 text-fg-muted">
          Confirmamos em até 1 minuto. Pagou por fora? Avise a locadora.
        </p>
      </app-page-card>
    }
  `,
})
export class DriverPayNow {
  readonly rentalId = input.required<string>();
  readonly hero = input.required<Hero>();
  readonly label = input.required<string>();
  readonly progress = input<PaidPeriods | null>(null);
  /** Support looking around: nothing to pay is offered. */
  readonly readOnly = input(false);

  protected readonly pix = inject(DriverPix);
  protected readonly dock = inject(DockStore);

  protected readonly tone = computed(() => TONE[this.hero().tone]);
  protected readonly ink = computed(() => this.tone() === 'white');
  protected readonly sub = computed(() => withCommas(this.hero().sub));
  protected readonly payable = computed(() => (this.readOnly() ? null : this.hero().payCharge));
  /** By id: the quiet refresh brings a new object for the same charge, and its code is still good. */
  private readonly payableId = computed(() => this.payable()?.id ?? null);

  constructor() {
    effect(() => {
      this.payableId();
      const rentalId = this.rentalId();
      untracked(() => this.pix.ask(rentalId, this.payable()));
    });
    effect((onCleanup) => {
      if (!this.pix.payload()) return;
      onCleanup(
        this.dock.take({
          label: () => 'Copiar código Pix',
          icon: () => 'copy',
          quiet: () => true,
          run: () => void this.pix.copy(),
        }),
      );
    });
  }
}

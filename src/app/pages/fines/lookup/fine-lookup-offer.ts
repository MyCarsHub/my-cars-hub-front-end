import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { UnitBlocks } from '../../../components/core/unit-blocks/unit-blocks';
import { splitFigure } from '../../../components/kpi-card/kpi-figure';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import { brlFromCents } from '../../../utils/fine-display';
import { FineLookupRenavamRow } from './fine-lookup-renavam-row';
import { estimateVehicles, unitPrice, vehiclesLabel } from './fine-lookup-pricing-copy';
import { estimateNote, lookupBill } from './fine-lookup-turn-on-copy';

/** Cada parte some no esqueleto, que guarda o mesmo lugar. */
const SHADE = 'block rounded-full bg-placeholder-fill animate-pulse motion-reduce:animate-none';

/**
 * O bloco que abre a página Multas de quem pode ligar a busca automática (prancha `MultasTela`):
 * branco no escuro e preto no claro, com a conta inteira do mês e a única ação laranja da página.
 * Sem `settings` desenha o esqueleto, do mesmo tamanho.
 */
@Component({
  selector: 'app-fine-lookup-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FineLookupRenavamRow, Icon, UnitBlocks],
  host: { class: '@container block' },
  template: `
    @if (settings(); as s) {
      <section
        class="enter-up frame bg-black text-white dark:bg-white dark:text-black"
        aria-labelledby="lookup-offer-title"
        data-lookup-offer
      >
        <div class="lead">
          <div class="flex min-h-11 items-center justify-between gap-2.5">
            <p class="text-base leading-5.5 @min-[40rem]:text-bar">Busca automática de multas</p>
            <div class="tools flex shrink-0 items-center gap-1">
              @if (canLookupNow()) {
                <button
                  type="button"
                  class="press grid size-11 place-items-center rounded-full bg-white text-black dark:bg-black dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  aria-label="Buscar multas agora"
                  aria-haspopup="dialog"
                  data-lookup-now
                  (click)="lookupNow.emit()"
                ><app-icon name="search" [size]="20" /></button>
              }
              <span class="-mr-2 inline-flex"><ng-content select="app-actions-menu" /></span>
            </div>
          </div>
          <h2 id="lookup-offer-title" class="title">Multa nova entra aqui <b>sem você digitar</b></h2>
        </div>

        <div class="bill">
          @if (vehicles(); as n) {
            <app-unit-blocks class="mb-4 h-6.5" [total]="n" />
          }
          @if (figure(); as f) {
            <p class="price tabular-nums" data-lookup-price>
              <small>R$ </small><b>{{ f.main }}</b><small>{{ f.cents }}</small>
              <span class="ml-1.5 text-base font-normal tracking-normal">{{ f.unit }}</span>
            </p>
          }
          <p class="mt-1.5 text-sm leading-5.25 text-pretty opacity-80 tabular-nums" data-lookup-math>{{ math() }}</p>
          @if (missing(); as m) {
            <app-fine-lookup-renavam-row class="mt-3.5" [strong]="true" [count]="m.count" [ids]="m.ids" (complete)="complete.emit($event)" />
          }
        </div>

        <div class="act">
          <button type="button" appButton class="w-full min-h-14 @min-[40rem]:w-auto @min-[40rem]:px-7" aria-haspopup="dialog" data-lookup-turn-on-open (click)="turnOn.emit()">Ligar busca automática</button>
          <p class="mt-2.5 text-center text-sm leading-4.75 opacity-70 @min-[40rem]:text-left">Você escolhe o dia e confirma antes.</p>
        </div>
      </section>
    } @else {
      <div class="frame bg-surface" role="status" aria-label="Lendo a busca automática de multas" data-lookup-loading>
        <div class="lead">
          <span class="${SHADE} my-3 h-5 w-52"></span>
          <span class="title grid gap-2"><span class="${SHADE} h-7 w-4/5"></span><span class="${SHADE} h-7 w-3/5"></span></span>
        </div>
        <div class="bill">
          <span class="${SHADE} mb-4 h-6.5 w-full"></span>
          <span class="${SHADE} h-9 w-44"></span>
          <span class="${SHADE} mt-3 h-4 w-full"></span>
          <span class="${SHADE} mt-2 h-4 w-3/4"></span>
        </div>
        <div class="act"><span class="${SHADE} h-14 w-full @min-[40rem]:w-60"></span><span class="block h-7.25"></span></div>
      </div>
    }
  `,
  styles: `
    .frame { display: grid; border-radius: 2rem; padding: 1.25rem 1.25rem 1.25rem; }
    .title { margin-top: 0.25rem; font-size: 1.8125rem; line-height: 2.125rem; font-weight: 300; letter-spacing: -0.03em; }
    .title b { font-weight: 600; }
    h2.title b { display: block; }
    .bill { margin-top: 1.25rem; }
    .act { margin-top: 1.125rem; }
    .price { font-size: 2.25rem; line-height: 2.625rem; letter-spacing: -0.035em; }
    .price b { font-weight: 600; }
    .price small { font-size: 1.125rem; letter-spacing: 0; font-weight: 500; }
    @container (min-width: 40rem) {
      .frame { grid-template-columns: 1.1fr 1fr; column-gap: 2.5rem; align-items: end; padding: 1.625rem 1.75rem; }
      .lead { grid-area: 1 / 1; align-self: start; }
      .act { grid-area: 2 / 1; }
      .bill { grid-area: 1 / 2 / span 2; margin-top: 0; }
      .title { font-size: 2rem; line-height: 2.375rem; }
      section.frame { position: relative; }
      .tools { position: absolute; top: 1.25rem; right: 1.75rem; }
    }
    @container (min-width: 60rem) {
      .frame { column-gap: 4rem; padding: 1.875rem 2rem; }
      .title { font-size: 2.5rem; line-height: 2.875rem; }
      .tools { top: 1.5rem; right: 2rem; }
    }
  `,
})
export class FineLookupOffer {
  /** `null` = ainda lendo. */
  readonly settings = input.required<FineLookupSettings | null>();
  readonly canLookupNow = input(false);
  readonly turnOn = output<void>();
  readonly lookupNow = output<void>();
  readonly complete = output<readonly string[]>();

  private readonly bill = computed(() => {
    const s = this.settings();
    return s ? lookupBill(s, 'MONTHLY') : null;
  });
  protected readonly vehicles = computed(() => {
    const s = this.settings();
    return s && this.bill()?.isTotal ? estimateVehicles(s) : null;
  });
  protected readonly figure = computed(() => {
    const bill = this.bill();
    if (!bill) return null;
    const { main, tail } = splitFigure(brlFromCents(bill.cents));
    return { main, cents: tail.trim(), unit: bill.isTotal ? 'por mês' : bill.sub };
  });
  protected readonly math = computed(() => {
    const s = this.settings();
    if (!s) return '';
    const unit = unitPrice(s, 'MONTHLY');
    const n = this.vehicles();
    if (!n || unit === null) return estimateNote(s);
    return `${brlFromCents(unit)} por veículo × ${vehiclesLabel(n)}, uma busca por mês. Conta com os alugados no mês passado.`;
  });
  protected readonly missing = computed(() => {
    const miss = missingRenavam(this.settings());
    return miss && miss.count > 0 ? miss : null;
  });
}

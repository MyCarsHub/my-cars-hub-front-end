import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatPtBrMoney } from '../../../utils/ptbr-number';
import type { LandingContent, LandingStartLink } from '../landing-content';
import { LandingStart } from './landing-start';

/** Um plano só, sem cupom: o preço grande e o botão. */
@Component({
  selector: 'app-landing-single-price',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingStart],
  template: `
    <section id="planos" tabindex="-1" aria-labelledby="planos-titulo">
      <h2 id="planos-titulo">{{ price().title }}</h2>
      <div class="card">
        <div>
          <p class="price">
            <small>R$</small>{{ amount().whole }}<small>,{{ amount().decimals }}</small>
          </p>
          <p>{{ price().text }}</p>
        </div>
        <app-landing-start cta="planos" tone="black" [link]="start()" />
      </div>
    </section>
  `,
  styleUrl: './heading.css',
  styles: `
    :host {
      display: block;
    }
    section {
      padding: 88px var(--x) 0;
    }
    /* Só recebe o foco para a leitura continuar daqui: contorno é para o que se aciona. */
    section:focus-visible {
      outline: none;
    }
    h2 {
      font-size: 42px;
    }
    .card {
      display: grid;
      gap: 22px;
      margin-top: 24px;
      padding: 30px 24px;
      border-radius: 36px;
      background: white;
    }
    p {
      font-size: 18px;
    }
    .price {
      font-size: min(84px, 21.5cqi);
      font-weight: 500;
      letter-spacing: -0.045em;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    small {
      font-size: 0.42em;
      font-weight: 400;
      letter-spacing: -0.02em;
    }
    small:first-child {
      margin-right: 0.2em;
    }
    @container lp (min-width: 700px) {
      h2 {
        font-size: 56px;
      }
      .card {
        grid-template-columns: 1fr auto;
        align-items: center;
        padding: 44px;
      }
      .price {
        font-size: 120px;
      }
    }
    @container lp (min-width: 1100px) {
      section {
        padding-top: 140px;
      }
      h2 {
        font-size: 76px;
      }
      .card {
        margin-top: 44px;
        padding: 64px 72px;
        border-radius: 44px;
      }
      .price {
        font-size: 190px;
      }
      p:not(.price) {
        max-width: 15em;
        font-size: 24px;
      }
    }
  `,
})
export class LandingSinglePrice {
  readonly price = input.required<NonNullable<LandingContent['singlePrice']>>();
  readonly start = input.required<LandingStartLink>();

  protected readonly amount = computed(() => {
    const [whole, decimals] = formatPtBrMoney(this.price().monthlyCents).split(',');
    return { whole, decimals };
  });
}

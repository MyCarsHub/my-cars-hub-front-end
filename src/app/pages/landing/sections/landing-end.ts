import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { COMPANY_IDENTITY } from '../../../components/public-footer/company-identity';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { DRIVER_LANDING_OPEN, DRIVER_LANDING_PATH } from '../driver-landing-open';

/** Rodapé de uma linha. O e-mail é o mesmo do rodapé do blog (`public-footer.html`). */
@Component({
  selector: 'app-landing-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <footer>
      <img
        src="svg/logo-my-cars-hub-complete.svg"
        alt="MyCarsHub"
        width="113"
        height="15"
        loading="lazy"
      />
      @if (driverPageOpen) {
        <a [routerLink]="driverPage">Motorista com carro próprio</a>
      }
      <a routerLink="/termos-de-uso">Termos de Uso</a>
      <a routerLink="/politica-de-privacidade">Privacidade</a>
      <a routerLink="/blog">Blog</a>
      <a href="mailto:mycarshubcompany@gmail.com">Contato</a>
      <span
        >© {{ year }} MyCarsHub.
        @if (identity; as company) {
          CNPJ {{ company.cnpj }}
        }
      </span>
    </footer>
  `,
  styles: `
    :host {
      display: block;
    }
    footer {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 22px;
      align-items: center;
      padding: 28px var(--x) 34px;
      font-size: 15px;
      color: var(--color-fg-muted);
    }
    img {
      width: auto;
      height: 15px;
      margin-right: auto;
    }
    a {
      display: flex;
      align-items: center;
      min-height: 44px;
    }
    span {
      width: 100%;
    }
    @container lp (min-width: 1100px) {
      img {
        margin-right: 24px;
      }
      span {
        width: auto;
        margin-left: auto;
      }
    }
  `,
})
export class LandingEnd {
  protected readonly year = todayInBusinessTz().slice(0, 4);
  protected readonly identity = inject(COMPANY_IDENTITY);
  protected readonly driverPageOpen = DRIVER_LANDING_OPEN;
  protected readonly driverPage = DRIVER_LANDING_PATH;
}

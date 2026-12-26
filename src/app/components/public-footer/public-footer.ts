import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterModule } from '@angular/router';

import { SIGNUP_QUERY } from '../../pages/google-login/login-mode';
import { todayInBusinessTz } from '../../utils/business-clock';
import { COMPANY_IDENTITY } from './company-identity';

/** Rodapé do blog e das páginas legais. A página inicial tem o seu, mais curto. */
@Component({
  selector: 'app-public-footer',
  imports: [RouterModule],
  templateUrl: './public-footer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicFooter {
  protected readonly year = todayInBusinessTz().slice(0, 4);
  protected readonly signup = SIGNUP_QUERY;

  /**
   * Identidade legal da empresa. Hoje só o CNPJ real; razão social e endereço
   * saem quando o dono fornecer. `null` esconde o bloco inteiro. Ver
   * `company-identity.ts`: inventar um CNPJ seria publicar documento falso.
   */
  protected readonly identity = inject(COMPANY_IDENTITY);
}

import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { LegalLang } from '../legal-lang';

/** Política, seção 2.5: quem, dentro da locadora, vê o histórico e os dados (FEAT-0912). */
@Component({
  selector: 'app-company-access-privacy',
  template: `
    @if (lang() === 'pt') {
      <p>
        <strong>Dentro da locadora</strong>, o Dono e o Gerenciador veem o histórico da empresa: o
        que cada pessoa fez e quando, inclusive o suporte do MyCarsHub. O histórico não mostra o
        código do IP nem o aparelho. As outras pessoas da equipe veem dados de motoristas e de
        aluguéis conforme o acesso que receberam.
      </p>
    } @else {
      <p>
        <strong>Inside the rental company</strong>, the Owner and the Manager see the company
        history: what each person did and when, including MyCarsHub support. The history does not
        show the IP code or the device. Other team members see driver and rental data according to
        the access they were given.
      </p>
    }
  `,
  styleUrl: '../legal-part.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanyAccessPrivacy {
  readonly lang = input.required<LegalLang>();
}

import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { LegalLang } from '../legal-lang';

/**
 * Política, seção 2.9: os dados do motorista com carro próprio (FEAT-0858).
 * O código do CPF é o da tabela `driver_plan_trials` (V223), que fica depois da exclusão da conta.
 */
@Component({
  selector: 'app-driver-car-privacy',
  template: `
    @if (lang() === 'pt') {
      <h3 id="motorista-com-carro-proprio">2.9 Motorista com carro próprio</h3>
      <p>Do motorista que usa o MyCarsHub com o próprio carro, sem locadora, guardamos:</p>
      <ul>
        <li>Nome, CPF, e-mail, telefone e a CNH: número, categoria e validade.</li>
        <li>
          Os dados do carro que ele preencher, como placa, modelo, ano, quilometragem, RENAVAM,
          chassi, licenciamento, IPVA e valor de compra.
        </li>
        <li>O que ele lança: ganhos, custos, metas e multas.</li>
        <li>
          Se assinar o plano, o <strong>endereço completo</strong>, usado na nota fiscal do plano. O
          número do cartão é digitado na página do Stripe e não passa pelo MyCarsHub.
        </li>
      </ul>
      <p>
        <strong>Código do CPF.</strong> O teste grátis do plano vale uma vez por CPF. Para saber
        disso, guardamos um código calculado a partir do CPF, que não mostra o número. Esse código
        <strong>continua guardado depois que a conta é excluída</strong>, só para o teste não se
        repetir.
      </p>
      <p>Na busca de multas vale a seção 2.7: o provedor recebe só a placa e o RENAVAM do carro.</p>
    } @else {
      <h3 id="motorista-com-carro-proprio">2.9 Drivers with their own car</h3>
      <p>For a driver who uses MyCarsHub with their own car, with no rental company, we keep:</p>
      <ul>
        <li>Name, CPF, email, phone and driver's license: number, category and expiration date.</li>
        <li>
          The car data they fill in, such as plate, model, year, mileage, RENAVAM, chassis number,
          licensing, IPVA (vehicle tax) and purchase price.
        </li>
        <li>What they record: earnings, costs, goals and fines.</li>
        <li>
          If they subscribe to the plan, the <strong>full address</strong>, used on the plan's
          service invoice. The card number is typed on Stripe's page and does not go through
          MyCarsHub.
        </li>
      </ul>
      <p>
        <strong>CPF code.</strong> The plan's free trial is valid once per CPF. To know that, we
        keep a code computed from the CPF, which does not show the number. This code
        <strong>is kept after the account is deleted</strong>, only so that the trial is not
        repeated.
      </p>
      <p>
        For the traffic-fine lookup, section 2.7 applies: the provider receives only the car's plate
        and RENAVAM.
      </p>
    }
  `,
  styleUrl: '../legal-part.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverCarPrivacy {
  readonly lang = input.required<LegalLang>();
}

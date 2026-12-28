import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';

export interface InvitePoint {
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
}

export const MANAGER_POINTS: readonly InvitePoint[] = [
  { icon: 'car', title: 'Cuidar da frota', text: 'Veículos, manutenções, multas e vistorias' },
  { icon: 'key', title: 'Fechar aluguéis', text: 'Contratos, cobranças e devoluções' },
  { icon: 'user', title: 'Cadastrar motoristas', text: 'O convite sai junto com o cadastro' },
];

export const VEHICLE_OWNER_POINTS: readonly InvitePoint[] = [
  { icon: 'car', title: 'Seus carros', text: 'Com quem está cada um, agora' },
  { icon: 'money', title: 'Seus repasses', text: 'O valor de cada mês, carro a carro' },
  { icon: 'alert', title: 'Suas multas', text: 'E quem vai pagar cada uma' },
];

/** A short list of what the person gets or agrees to: icon, name and one line. */
@Component({
  selector: 'app-invite-points',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <ul class="iv-list" [attr.aria-label]="label() || null">
      @for (point of points(); track point.title) {
        <li>
          <span class="iv-ic"><app-icon [name]="point.icon" [size]="24" /></span>
          <span class="min-w-0">
            <b>{{ point.title }}</b>
            <small>{{ point.text }}</small>
          </span>
        </li>
      }
    </ul>
  `,
})
export class InvitePoints {
  readonly points = input.required<readonly InvitePoint[]>();
  readonly label = input('');
}

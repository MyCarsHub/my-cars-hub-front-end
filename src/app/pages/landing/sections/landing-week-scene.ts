import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { CAR_ALT, type WeekScene } from '../landing-content';
import { LandingImage } from '../landing-image';

/**
 * O desenho de cada dia da semana. É ilustração, com nomes e valores de exemplo: o leitor de tela
 * fica com o título e a frase do cartão.
 */
@Component({
  selector: 'app-landing-week-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingImage],
  templateUrl: './landing-week-scene.html',
  styleUrl: './landing-week-scene.css',
})
export class LandingWeekScene {
  readonly scene = input.required<WeekScene>();

  protected readonly restAlt = `${CAR_ALT} visto de trás`;

  protected readonly charges = [
    { name: 'Carlos Andrade', amount: 'R$ 650,00' },
    { name: 'Beatriz Lima', amount: 'R$ 700,00' },
    { name: 'Rafael Nunes', amount: 'R$ 650,00' },
  ];
  protected readonly deadlines = [
    { name: 'Seguro', when: 'em 8 dias' },
    { name: 'CNH', when: 'em 21 dias' },
    { name: 'IPVA', when: 'em 30 dias' },
  ];
  protected readonly payout = [
    { name: 'Aluguel', amount: '2.600,00' },
    { name: 'Taxa de 15%', amount: '− 390,00' },
    { name: 'Despesas', amount: '− 255,33' },
  ];
}

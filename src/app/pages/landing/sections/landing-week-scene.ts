import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';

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
  styleUrls: ['./landing-week-scene.css', './landing-week-motion.css'],
  host: {
    '[class.moving]': "motion() !== 'still'",
    '[class.waiting]': "motion() === 'waiting'",
  },
})
export class LandingWeekScene {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly scene = input.required<WeekScene>();

  /** `still` é o desenho pronto. Ver `landing-week-motion.css`. */
  protected readonly motion = signal<'still' | 'waiting' | 'playing'>('still');

  constructor() {
    afterNextRender(() => this.playWhenSeen());
  }

  /** Toca uma vez, quando o desenho entra na tela. Quem já o vê ao abrir a página fica com ele. */
  private playWhenSeen(): void {
    // O host é `display: contents`: quem tem tamanho na tela é o desenho dentro dele.
    const drawing = this.host.nativeElement.firstElementChild;
    const Observer = drawing?.ownerDocument.defaultView?.IntersectionObserver;
    if (!drawing || !Observer) return;

    const observer = new Observer(
      ([entry]) => {
        const firstReport = this.motion() === 'still';
        const seen = firstReport ? entry.intersectionRatio > 0 : entry.isIntersecting;
        if (seen) observer.disconnect();
        if (firstReport && !seen) this.motion.set('waiting');
        if (!firstReport && seen) this.motion.set('playing');
      },
      { threshold: 0.35 },
    );
    observer.observe(drawing);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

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

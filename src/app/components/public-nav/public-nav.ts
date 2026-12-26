import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterModule } from '@angular/router';

/** Cabeçalho do blog. A página inicial tem o seu, dentro do banner. */
@Component({
  selector: 'app-public-nav',
  imports: [RouterModule],
  templateUrl: './public-nav.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:scroll)': 'onScroll()' },
})
export class PublicNav {
  protected readonly scrolled = signal(false);

  /**
   * Seções da página inicial, com a barra na frente: daqui, um `#planos` sozinho não acharia
   * nada. `landing-page.spec.ts` confere que as duas existem lá.
   */
  readonly links = [
    { href: '/#planos', label: 'Planos' },
    { href: '/#duvidas', label: 'Dúvidas' },
  ];

  protected onScroll(): void {
    this.scrolled.set(window.scrollY > 12);
  }
}

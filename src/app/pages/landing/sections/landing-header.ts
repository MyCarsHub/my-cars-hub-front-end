import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Logo e atalhos, por cima do banner preto. */
@Component({
  selector: 'app-landing-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <header>
      <a class="logo" [routerLink]="path()" aria-label="MyCarsHub, início">
        <img src="svg/logo-my-cars-hub-complete-dark.svg" alt="" width="173" height="23" />
      </a>
      <nav aria-label="Principal">
        @for (link of links; track link.id) {
          <a class="wide" [href]="path() + '#' + link.id" (click)="jump($event, link.id)">{{
            link.label
          }}</a>
        }
        <a routerLink="/login">Entrar</a>
      </nav>
    </header>
  `,
  styles: `
    :host {
      display: block;
    }
    header,
    nav,
    a {
      display: flex;
      align-items: center;
    }
    header {
      justify-content: space-between;
      padding: 12px var(--x);
    }
    nav {
      gap: 30px;
      font-size: 16px;
    }
    a {
      min-height: 44px;
    }
    .logo img {
      height: 19px;
      width: auto;
    }
    .wide {
      display: none;
    }
    @container lp (min-width: 1100px) {
      header {
        padding-block: 20px;
      }
      .logo img {
        height: 23px;
      }
      .wide {
        display: flex;
      }
    }
  `,
})
export class LandingHeader {
  private readonly document = inject(DOCUMENT);

  readonly path = input.required<string>();

  protected readonly links = [
    { id: 'planos', label: 'Planos' },
    { id: 'duvidas', label: 'Dúvidas' },
  ];

  /** Rola sem recarregar: com `?utm_…` no endereço, `/#planos` seria outra página. */
  protected jump(event: MouseEvent, id: string): void {
    const section = this.document.getElementById(id);
    if (!section || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    section.scrollIntoView();
    section.focus({ preventScroll: true });
  }
}

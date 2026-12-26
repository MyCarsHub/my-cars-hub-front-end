import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SIGNUP_QUERY } from '../../google-login/login-mode';

/** O botão que leva ao cadastro. `cta` é o nome do lugar na medição de cliques. */
@Component({
  selector: 'app-landing-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <a
      routerLink="/login"
      [queryParams]="signup"
      [attr.data-cta]="cta()"
      [class.black]="tone() === 'black'"
    >
      {{ label() }}
      <span aria-hidden="true">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </span>
    </a>
  `,
  styles: `
    :host {
      display: block;
    }
    a {
      display: inline-flex;
      align-items: center;
      gap: min(22px, 5.6cqi);
      min-height: 60px;
      padding: 6px 6px 6px min(26px, 6.6cqi);
      border-radius: 30px;
      background: white;
      color: black;
      font-size: min(18px, 4.9cqi);
      font-weight: 500;
      letter-spacing: -0.02em;
      white-space: nowrap;
      transition: transform 0.16s;
    }
    a:active {
      transform: scale(0.98);
    }
    span {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: black;
      color: white;
    }
    .black {
      background: black;
      color: white;
    }
    .black span {
      background: var(--lp-green);
    }
    @media (prefers-reduced-motion: reduce) {
      a {
        transition: none;
      }
      a:active {
        transform: none;
      }
    }
  `,
})
export class LandingStart {
  readonly cta = input.required<string>();
  readonly label = input.required<string>();
  /** `black` é para fundo claro. */
  readonly tone = input<'white' | 'black'>('white');

  protected readonly signup = SIGNUP_QUERY;
}

import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { LandingQuestion } from '../landing-content';

/** Perguntas e respostas, abertas. A mesma lista vai para o `FAQPage` do JSON-LD. */
@Component({
  selector: 'app-landing-questions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="duvidas" tabindex="-1" aria-labelledby="duvidas-titulo">
      <h2 id="duvidas-titulo">Dúvidas</h2>
      <ul>
        @for (question of questions(); track question.title) {
          <li>
            <h3>{{ question.title }}</h3>
            <p>{{ question.answer }}</p>
          </li>
        }
      </ul>
    </section>
  `,
  styleUrl: './heading.css',
  styles: `
    :host {
      display: block;
    }
    section {
      padding: 88px var(--x) 0;
    }
    /* Só recebe o foco para a leitura continuar daqui: contorno é para o que se aciona. */
    section:focus-visible {
      outline: none;
    }
    h2 {
      font-size: 42px;
    }
    ul {
      margin-top: 20px;
    }
    li {
      padding: 16px 0;
    }
    h3 {
      font-size: 21px;
      line-height: 1.25;
    }
    p {
      margin-top: 6px;
      max-width: 34em;
      color: var(--color-fg-muted);
    }
    @container lp (min-width: 700px) {
      h2 {
        font-size: 56px;
      }
    }
    @container lp (min-width: 1100px) {
      section {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 60px;
        padding-top: 140px;
      }
      h2 {
        font-size: 76px;
      }
      ul {
        margin: 0;
      }
      li {
        padding: 0 0 34px;
      }
      h3 {
        font-size: 26px;
      }
      p {
        font-size: 19px;
      }
    }
  `,
})
export class LandingQuestions {
  readonly questions = input.required<readonly LandingQuestion[]>();
}

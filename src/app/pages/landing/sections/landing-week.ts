import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { type LandingContent, WEEK_DAYS } from '../landing-content';
import { LandingWeekScene } from './landing-week-scene';

/** A cor e a largura na tela larga (de 24 colunas) são do dia, não do assunto. */
const DAY_LOOKS = [
  { tone: 'orange', span: 9 },
  { tone: 'white', span: 7 },
  { tone: 'blue', span: 8 },
  { tone: 'white', span: 7 },
  { tone: 'dark', span: 8 },
  { tone: 'orange', span: 9 },
] as const;

/** A semana, dia por dia: lista que rola de lado no celular e vira grade nas telas largas. */
@Component({
  selector: 'app-landing-week',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LandingWeekScene],
  template: `
    <h2>O MyCarsHub está com você em cada problema da semana.</h2>
    <ul tabindex="0" aria-label="A semana, dia por dia">
      @for (card of cards(); track card.day) {
        <li [class]="card.tone" [style.--span]="card.span">
          <span>{{ card.day }}</span>
          <h3>{{ card.name }}</h3>
          <p>{{ card.text }}</p>
          <app-landing-week-scene [scene]="card.scene" />
        </li>
      }
    </ul>
  `,
  styleUrls: ['./heading.css', './landing-week.css'],
})
export class LandingWeek {
  readonly week = input.required<NonNullable<LandingContent['week']>>();

  protected readonly cards = computed(() =>
    this.week().map((card, i) => ({ ...card, ...DAY_LOOKS[i], day: WEEK_DAYS[i] })),
  );
}

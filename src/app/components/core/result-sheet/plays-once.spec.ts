import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ComponentFixture } from '@angular/core/testing';
import { AtRule, parse } from 'postcss';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderNext } from '../../../services/ui-next.testing';
import { stubMedia } from '../bottom-sheet/sheet.testing';
import { ENTRANCE_OVER_MS } from './plays-once';
import { ResultSheet } from './result-sheet';

const MOVES = ['enter-up', 'pop', 'stroke-in', 'drive-in'];
const MOVING = MOVES.map((name) => `.${name}`).join(',');

const CREATED = {
  kind: 'success',
  lead: 'Aluguel criado',
  title: 'Joana retira o TST-0K20',
  message: 'Perto de 15/07 a gente te avisa.',
  car: true,
  stepsTitle: 'O que acontece agora',
  steps: [{ icon: 'edit', title: 'Joana assina o contrato' }],
  actionLabel: 'Abrir o aluguel',
};
const OFFLINE = {
  kind: 'error',
  title: 'Nada foi perdido',
  message: 'Nada foi criado ainda.',
  actionLabel: 'Tentar agora',
};

describe('a entrada do fim de uma ação', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const root = (f: ComponentFixture<ResultSheet>): HTMLElement => f.nativeElement;
  const moving = (f: ComponentFixture<ResultSheet>): Element[] => [
    ...root(f).querySelectorAll(MOVING),
  ];
  const afterEntrance = (f: ComponentFixture<ResultSheet>): void => {
    vi.advanceTimersByTime(ENTRANCE_OVER_MS);
    f.detectChanges();
  };

  it('deu certo: anel, disco, certo, título, carro e passos se movem; as ações não esperam', () => {
    const fixture = renderNext(ResultSheet, CREATED);
    const badge = root(fixture).querySelector('[data-testid="result-badge"]')!;
    expect(badge.querySelectorAll('.stroke-in')).toHaveLength(2);
    expect(badge.querySelectorAll('.pop')).toHaveLength(1);
    expect(root(fixture).querySelector('h2')!.classList).toContain('enter-up');
    expect(root(fixture).querySelector('app-car-image')!.classList).toContain('drive-in');
    expect(root(fixture).querySelector('li')!.classList).toContain('enter-up');
    expect(root(fixture).querySelector('footer')!.closest(MOVING)).toBeNull();
    expect(root(fixture).querySelector(`footer :is(${MOVING})`)).toBeNull();
  });

  it('toca uma vez: depois do fim nada mais se move, nem com dado novo', () => {
    const fixture = renderNext(ResultSheet, CREATED);
    const step = root(fixture).querySelector('li');
    afterEntrance(fixture);
    expect(moving(fixture)).toEqual([]);

    fixture.componentRef.setInput('steps', [{ icon: 'bell', title: 'Outro passo' }]);
    fixture.componentRef.setInput('photo', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    fixture.detectChanges();
    expect(root(fixture).querySelector('li')).toBe(step);
    expect(moving(fixture)).toEqual([]);
  });

  it('erro: o anel fecha e o texto sobe, uma vez; tentando de novo, o anel gira', () => {
    const fixture = renderNext(ResultSheet, OFFLINE);
    const ring = root(fixture).querySelector('[data-testid="result-ring"]')!;
    expect(ring.querySelectorAll('.stroke-in')).toHaveLength(1);
    expect(root(fixture).querySelector('h2')!.classList).toContain('enter-up');
    afterEntrance(fixture);
    expect(moving(fixture)).toEqual([]);

    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(root(fixture).querySelector('[data-testid="result-ring-busy"]')).not.toBeNull();
    fixture.componentRef.setInput('busy', false);
    fixture.detectChanges();
    expect(moving(fixture)).toEqual([]);
  });

  it('a mesma folha que passa de erro para sucesso toca a entrada do sucesso', () => {
    const fixture = renderNext(ResultSheet, OFFLINE);
    afterEntrance(fixture);
    fixture.componentRef.setInput('kind', 'success');
    fixture.detectChanges();
    expect(moving(fixture).length).toBeGreaterThan(0);
  });

  it.each([CREATED, OFFLINE])('movimento reduzido: já nasce no estado final ($kind)', (inputs) => {
    stubMedia('prefers-reduced-motion: reduce');
    expect(moving(renderNext(ResultSheet, inputs))).toEqual([]);
  });

  it('movimento reduzido: a folha de estilo também desliga cada movimento', () => {
    const sheet = parse(readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8'));
    const still = new Set<string>();
    sheet.walkAtRules('media', (media: AtRule) => {
      if (!media.params.includes('prefers-reduced-motion: reduce')) return;
      media.walkRules((rule) => {
        if (rule.nodes.some((n) => n.type === 'decl' && n.prop === 'animation' && n.value === 'none'))
          rule.selectors.forEach((selector) => still.add(selector));
      });
    });
    for (const selector of [...MOVES.map((name) => `.${name}`), '.run-bar::before']) {
      expect(still).toContain(selector);
    }
  });
});

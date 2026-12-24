import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { AtRule, Root, Rule, parse } from 'postcss';
import { compile } from 'tailwindcss';
import { beforeAll, describe, expect, it } from 'vitest';

import { TRACKING_EM, UNIT_FLOOR_REM, UNIT_RATIO } from './components/kpi-card/kpi-figure';

/**
 * O contrato do visual novo na folha GERADA, não no arquivo: é o Tailwind que decide a ordem e o
 * que cada nome vira, e uma versão nova pode mudar os dois. Toda onda do visual novo se apoia em
 * três coisas: `next:` vence o visual de hoje, sem a classe `ui-next` nada casa, e trocar uma
 * classe pelo token dela não muda nada para quem está no visual de hoje.
 */
const root = process.cwd();
const stylesheet = readFileSync(join(root, 'src/styles.css'), 'utf8');
const tailwind = readFileSync(
  createRequire(join(root, 'package.json')).resolve('tailwindcss/index.css'),
  'utf8',
);

const SCOPE = '&:is(.ui-next, .ui-next *):not(:where(.theme-paper, .theme-paper *))';

/** Do que perde para o que vence, no mesmo elemento e na mesma propriedade. */
const WEAKEST_TO_STRONGEST = [
  'p-1',
  'hover:p-1',
  'disabled:p-1',
  'aria-selected:p-1',
  'sm:p-1',
  'lg:p-1',
  'dark:p-1',
  'dark:lg:p-1',
  'next:p-1',
  'next:hover:p-1',
  'next:sm:p-1',
  'next:lg:p-1',
  'next:dark:p-1',
  'next:dark:lg:p-1',
];

/** Utilitário novo, a variável que ele lê e o valor de hoje (o da classe que ele substitui). */
const TWO_VALUES: readonly (readonly [utility: string, token: string, today: string])[] = [
  ['rounded-card', '--radius-card', '1rem'],
  ['rounded-inner', '--radius-inner', '0.75rem'],
  ['rounded-field', '--radius-field', '0.75rem'],
  ['rounded-button', '--radius-button', '0.75rem'],
  ['rounded-t-sheet', '--radius-sheet', '1.75rem'],
  ['space-y-stack', '--spacing-stack', '1rem'],
  ['p-card', '--spacing-card', '1rem'],
  ['min-h-action', '--spacing-action', '3rem'],
  ['text-figure', '--text-figure', '1.25rem'],
  ['text-figure-sm', '--text-figure-sm', '1rem'],
  ['leading-figure', '--leading-figure', '1.35'],
  ['tracking-figure', '--tracking-figure', '0em'],
  ['text-unit', '--text-unit', '1em'],
  [
    'shadow-card',
    '--elevation-card',
    '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
  ],
  ['shadow-group', '--elevation-group', '0 1px 2px rgb(16 16 16 / 0.05)'],
];

const ONE_VALUE = [
  'bg-brand-blue',
  'text-on-brand-blue',
  'bg-brand-blue-soft',
  'text-brand-blue-strong',
  'ease-ios',
  'duration-tap',
  'duration-change',
  'duration-enter',
];

/** Classes de hoje que mudam de valor sozinhas, e a variável que as leva. */
const ALREADY_IN_USE: readonly (readonly [utility: string, token: string])[] = [
  ['rounded-2xl', '--radius-2xl'],
  ['font-medium', '--font-weight-medium'],
  ['font-semibold', '--font-weight-semibold'],
  ['font-bold', '--font-weight-bold'],
  ['ease-out', '--ease-out'],
  ['transition', '--default-transition-timing-function'],
];

/** O número do cartão já cresce no `sm` hoje; os utilitários novos têm de crescer junto. */
const GROWS_ON_SM: readonly (readonly [token: string, today: string])[] = [
  ['--text-figure', '1.5rem'],
  ['--text-figure-sm', '1.125rem'],
];

const PAPER = '.ui-next .theme-paper';
const SM = '(min-width: 640px)';

/**
 * As cores de hoje, que os dois visuais compartilham no escuro e que o papel usa sempre. Mudar
 * uma delas muda o app inteiro para todo cliente: não pode ir de carona numa onda do visual novo.
 */
const TODAY_COLORS: readonly (readonly [token: string, light: string, dark: string])[] = [
  ['--color-canvas', 'var(--color-gray-50)', '#000000'],
  ['--color-surface', 'var(--color-white)', '#0E0E0E'],
  ['--color-surface-muted', 'var(--color-neutral-50)', '#0E0E0E'],
  ['--color-surface-sunken', 'var(--color-neutral-100)', '#0E0E0E'],
  ['--color-surface-strong', 'var(--color-neutral-200)', '#323237'],
  ['--color-edge-faint', 'var(--color-neutral-50)', 'transparent'],
  ['--color-edge-soft', 'var(--color-neutral-100)', 'transparent'],
  ['--color-edge', 'var(--color-neutral-200)', 'transparent'],
  ['--color-edge-strong', 'var(--color-neutral-300)', '#6E6E78'],
  ['--color-edge-field', 'var(--color-neutral-200)', '#75757E'],
  ['--color-placeholder-fill', 'var(--color-neutral-100)', 'rgba(255, 255, 255, 0.07)'],
  ['--color-chip-neutral', 'var(--color-neutral-100)', '#323237'],
  ['--color-fg-strong', 'var(--color-neutral-950)', '#FAFAFA'],
  ['--color-fg', 'var(--color-neutral-900)', '#F4F4F5'],
  ['--color-fg-body', 'var(--color-neutral-800)', '#E7E7EA'],
  ['--color-fg-soft', 'var(--color-neutral-700)', '#D4D4D8'],
  ['--color-fg-muted', 'var(--color-neutral-600)', '#B8B8BF'],
  ['--color-fg-subtle', 'var(--color-neutral-500)', '#A1A1AA'],
  ['--color-fg-faint', 'var(--color-neutral-400)', '#8E8E97'],
  ['--color-rule', '#ECECEC', 'transparent'],
  ['--color-rule-contrast', '#888888', '#75757E'],
];

/**
 * Os mesmos nos dois visuais: é com eles que se pinta esqueleto, trilho, chip, item escolhido e
 * linha sob o ponteiro, e na cor do cartão tudo isso some.
 */
const SAME_IN_BOTH_LOOKS = [
  '--color-surface-muted',
  '--color-surface-sunken',
  '--color-placeholder-fill',
  '--color-chip-neutral',
];

/** O popup do visual novo: o cartão no claro, um degrau acima dele no escuro. */
const POPUP: readonly (readonly [utility: string, token: string, light: string, dark: string])[] = [
  ['bg-sheet', '--color-sheet', 'var(--color-white)', '#161618'],
  ['bg-sheet-alert', '--color-sheet-alert', 'var(--color-white)', '#262629'],
  ['ring-sheet-edge', '--color-sheet-edge', 'transparent', 'rgba(255, 255, 255, 0.12)'],
  ['text-toast-danger', '--color-toast-danger', 'var(--color-red-400)', 'var(--color-red-700)'],
];

const isNext = (name: string) => name.startsWith('next:');

/** Uma classe pesa um; cada estado aninhado, mais um. `:where`, como o do `dark:`, pesa zero. */
function weight(rule: Rule): number {
  let total = 1;
  rule.walkRules((nested) => {
    if (!nested.selector.startsWith('&:where(')) total += 1;
  });
  return total;
}

/** A condição da media em volta da regra; '' quando ela vale em toda largura. */
function mediaOf(rule: Rule): string {
  const parent = rule.parent as AtRule | Root | undefined;
  return parent?.type === 'atrule' && parent.name === 'media' ? parent.params : '';
}

/** O valor de uma variável nas regras de um seletor, em toda largura ou só dentro de uma media. */
function declared(sheet: Root, selector: string, token: string, media = ''): string | undefined {
  let value: string | undefined;
  sheet.walkRules((rule) => {
    if (mediaOf(rule) !== media || !rule.selectors.includes(selector)) return;
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === token) value = node.value;
    });
  });
  return value;
}

describe('visual novo na folha gerada', () => {
  let sheet: Root;
  let utilities: Map<string, Rule[]>;

  const utility = (name: string): Rule => {
    const found = utilities.get(name) ?? [];
    // Um nome de token que colide com um utilitário do Tailwind gera DUAS regras: já aconteceu
    // no ensaio, com `--spacing-block` e `inline-block`.
    expect(found, name).toHaveLength(1);
    return found[0];
  };

  beforeAll(async () => {
    const compiler = await compile(stylesheet, {
      base: root,
      loadStylesheet: async (id) => ({ base: root, path: id, content: tailwind }),
    });
    sheet = parse(
      compiler.build([
        ...WEAKEST_TO_STRONGEST,
        ...TWO_VALUES.map(([name]) => name),
        ...ONE_VALUE,
        ...POPUP.map(([name]) => name),
        ...ALREADY_IN_USE.map(([name]) => name),
        ...TODAY_COLORS.map(([token]) => token.replace('--color-', 'bg-')),
        'inline-block',
      ]),
    );
    utilities = new Map();
    sheet.walkAtRules('layer', (layer) => {
      if (layer.params !== 'utilities') return;
      layer.each((node) => {
        if (node.type !== 'rule') return;
        const name = node.selector.slice(1).replaceAll('\\', '');
        utilities.set(name, [...(utilities.get(name) ?? []), node]);
      });
    });
  });

  it('cada next: vem depois e pesa pelo menos o mesmo que tudo o que ele tem de vencer', () => {
    const order = [...utilities.keys()].filter((name) => WEAKEST_TO_STRONGEST.includes(name));
    expect(order).toEqual(WEAKEST_TO_STRONGEST);
    const today = WEAKEST_TO_STRONGEST.filter((name) => !isNext(name));
    const heaviest = Math.max(...today.map((name) => weight(utility(name))));
    for (const name of WEAKEST_TO_STRONGEST.filter(isNext)) {
      expect(weight(utility(name)), name).toBeGreaterThanOrEqual(heaviest);
    }
  });

  it('toda next: só existe sob .ui-next e fora do .theme-paper', () => {
    for (const name of WEAKEST_TO_STRONGEST.filter(isNext)) {
      const selectors = utility(name).nodes.map((node) => (node as Rule).selector);
      expect(selectors, name).toEqual([SCOPE]);
    }
  });

  it('nada no styles.css cita ui-next sem exigir a classe', () => {
    const selectors: string[] = [];
    parse(stylesheet).walkRules((rule) => {
      selectors.push(...rule.selectors.filter((selector) => selector.includes('ui-next')));
    });
    expect(selectors.length).toBeGreaterThan(0);
    const loose = selectors.filter(
      (s) => s !== SCOPE && !/^\.ui-next(:not\(\.dark\)|\.dark)?(\s|$)/.test(s),
    );
    expect(loose).toEqual([]);
  });

  it.each(TWO_VALUES)('%s: hoje vale o mesmo que a classe que substitui', (name, token, today) => {
    expect(utility(name).toString()).toContain(`var(${token}`);
    expect(declared(sheet, ':root', token)).toBe(today);
  });

  it.each(GROWS_ON_SM)('%s cresce no sm como o número de hoje', (token, today) => {
    expect(declared(sheet, ':root', token, SM)).toBe(today);
  });

  it.each(TODAY_COLORS)(
    '%s guarda o valor de hoje no claro, no escuro e no papel',
    (token, light, dark) => {
      expect(declared(sheet, ':root', token)).toBe(light);
      expect(declared(sheet, '.dark', token)).toBe(dark);
      expect(declared(sheet, '.theme-paper', token)).toBe(light);
    },
  );

  it('o papel volta ao valor de hoje em tudo o que o .ui-next muda', () => {
    const changed = new Set<string>();
    const elsewhere = new Set<string>();
    sheet.walkRules((rule) => {
      if (!rule.selectors.some((selector) => /^\.ui-next(:not\(\.dark\)|\.dark)?$/.test(selector))) return;
      rule.each((node) => {
        if (node.type === 'decl') (node.prop.startsWith('--') ? changed : elsewhere).add(node.prop);
      });
    });
    expect(changed.size).toBeGreaterThan(TWO_VALUES.length);
    expect([...elsewhere], 'propriedade solta no .ui-next vaza para o papel').toEqual([]);

    const leaked = [...changed].filter((token) => {
      const paper = declared(sheet, PAPER, token) ?? declared(sheet, '.theme-paper', token);
      return paper === undefined || paper !== declared(sheet, ':root', token);
    });
    expect(leaked).toEqual([]);
    for (const [token] of GROWS_ON_SM) {
      expect(declared(sheet, PAPER, token, SM), token).toBe(declared(sheet, ':root', token, SM));
    }
    // O que se herda do <body> é a fonte já resolvida: sem isto o papel sai na letra nova.
    expect(declared(sheet, PAPER, 'font-family')).toBe('var(--font-body)');
  });

  it('poço, marcador e chip neutro são os mesmos nos dois visuais', () => {
    const redeclared = new Set<string>();
    sheet.walkDecls((node) => {
      const rule = node.parent;
      if (rule?.type !== 'rule' || !(rule as Rule).selector.includes('.ui-next')) return;
      if (SAME_IN_BOTH_LOOKS.includes(node.prop)) redeclared.add(node.prop);
    });
    expect([...redeclared]).toEqual([]);
  });

  it('todo token de dois valores ganha o novo sob .ui-next', () => {
    const forgotten = TWO_VALUES.filter(([, token, today]) => {
      const next = declared(sheet, '.ui-next', token);
      return next === undefined || next === today;
    });
    expect(forgotten.map(([name]) => name)).toEqual([]);
  });

  it('a conta do tamanho do KPI usa os números da folha', () => {
    // `figureSize` precisa deles como número; uma largura diferente da outra corta o valor.
    expect(declared(sheet, '.ui-next', '--tracking-figure')).toBe(`-${TRACKING_EM}em`);
    expect(declared(sheet, '.ui-next', '--text-unit')).toBe(
      `min(1em, max(${UNIT_RATIO}em, ${UNIT_FLOOR_REM}rem))`,
    );
    // E valem em toda largura: nenhuma media os troca.
    const inMedia: string[] = [];
    sheet.walkDecls(/^--(tracking-figure|text-unit)$/, (node) => {
      if (mediaOf(node.parent as Rule) !== '') inMedia.push(node.toString());
    });
    expect(inMedia).toEqual([]);
  });

  it.each(ALREADY_IN_USE)('%s acompanha sozinha: lê %s, que muda sob .ui-next', (name, token) => {
    expect(utility(name).toString()).toContain(`var(${token})`);
    expect(declared(sheet, '.ui-next', token)).toBeDefined();
  });

  it.each(POPUP)('%s: um valor no claro, o da prancha no escuro', (name, token, light, dark) => {
    expect(utility(name).toString()).toContain(`var(${token}`);
    expect(declared(sheet, ':root', token)).toBe(light);
    expect(declared(sheet, '.ui-next.dark', token)).toBe(dark);
  });

  it('os tokens de um valor só viram utilitários, e nenhum nome atropela o inline-block', () => {
    for (const name of [...ONE_VALUE, 'inline-block']) utility(name);
  });
});

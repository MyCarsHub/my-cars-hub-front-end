import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { AtRule, Root, Rule, parse } from 'postcss';
import { compile } from 'tailwindcss';
import { beforeAll, describe, expect, it } from 'vitest';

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

const isNext = (name: string) => name.startsWith('next:');

/** Uma classe pesa um; cada estado aninhado, mais um. `:where`, como o do `dark:`, pesa zero. */
function weight(rule: Rule): number {
  let total = 1;
  rule.walkRules((nested) => {
    if (!nested.selector.startsWith('&:where(')) total += 1;
  });
  return total;
}

/** O valor de uma variável nas regras de um seletor que valem em toda largura. */
function declared(sheet: Root, selector: string, token: string): string | undefined {
  let value: string | undefined;
  sheet.walkRules((rule) => {
    const inMedia = rule.parent?.type === 'atrule' && (rule.parent as AtRule).name === 'media';
    if (inMedia || !rule.selector.split(/,\s*/).includes(selector)) return;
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
        ...ALREADY_IN_USE.map(([name]) => name),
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
      if (rule.selector.includes('ui-next')) selectors.push(rule.selector);
    });
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter((s) => s !== SCOPE && !/^\.ui-next(:not\(\.dark\))?$/.test(s))).toEqual(
      [],
    );
  });

  it.each(TWO_VALUES)('%s: hoje vale o mesmo que a classe que substitui', (name, token, today) => {
    expect(utility(name).toString()).toContain(`var(${token}`);
    expect(declared(sheet, ':root', token)).toBe(today);
  });

  it('todo token de dois valores ganha o novo sob .ui-next', () => {
    const forgotten = TWO_VALUES.filter(([, token, today]) => {
      const next = declared(sheet, '.ui-next', token);
      return next === undefined || next === today;
    });
    expect(forgotten.map(([name]) => name)).toEqual([]);
  });

  it.each(ALREADY_IN_USE)('%s acompanha sozinha: lê %s, que muda sob .ui-next', (name, token) => {
    expect(utility(name).toString()).toContain(`var(${token})`);
    expect(declared(sheet, '.ui-next', token)).toBeDefined();
  });

  it('os tokens de um valor só viram utilitários, e nenhum nome atropela o inline-block', () => {
    for (const name of [...ONE_VALUE, 'inline-block']) utility(name);
  });
});

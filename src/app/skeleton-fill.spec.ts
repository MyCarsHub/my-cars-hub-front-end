import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A skeleton is painted with `placeholder-fill`. The inner surfaces are the card's own colour in
 * dark, so a skeleton painted only with one of them is a hole in the page: it needs a twin for
 * dark or for the new look. `bg-surface` alone is not one of them: it draws a whole card that is
 * still loading, on the page, and the page is always another tone.
 */
const INNER_SURFACE = /(?<![\w:-])bg-surface-(?:muted|sunken|strong)(?![\w/-])/;
const TWIN = /(?:^|\s)(?:dark|next):bg-/;
const PULSE = 'animate-pulse';

const app = join(process.cwd(), 'src/app');
const templates = readdirSync(app, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.(?:html|ts)$/.test(path) && !path.endsWith('.spec.ts'))
  .map((path) => ({ path, text: readFileSync(join(app, path), 'utf8') }));

/** Each quoted list of classes that pulses. */
function pulsing(text: string): string[] {
  return text.split(/["'`]/).filter((quoted) => quoted.includes(PULSE));
}

describe('skeletons', () => {
  it('are never painted with an inner surface alone', () => {
    const all = templates.flatMap(({ path, text }) =>
      pulsing(text).map((classes) => ({ path, classes: classes.replace(/\s+/g, ' ').trim() })),
    );
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((s) => INNER_SURFACE.test(s.classes) && !TWIN.test(s.classes))).toEqual([]);
  });
});

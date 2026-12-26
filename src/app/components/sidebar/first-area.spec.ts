import { describe, expect, it } from 'vitest';

import { AREAS, firstAreaOf } from './first-area';
import { NAV_ITEMS } from './nav-items';

describe('the first area of a person of the team', () => {
  // What every member opens (Novidades, Suporte), what the team never opens and what is still being
  // released are not an area to start in.
  const inMenu = NAV_ITEMS.flatMap((item) => item.children ?? [item]).filter(
    ({ access, feature }) => !!access?.team && access.team !== 'MEMBER' && !feature,
  );

  it('the list is the menu: the same pages, in the same order, with the same access', () => {
    expect(Object.values(AREAS)).toEqual(inMenu.map(({ route, access }) => ({ route, access })));
  });

  it('is the first one admitted, and none when nothing is', () => {
    const { rentals, notes } = AREAS;
    expect(firstAreaOf((access) => access === notes.access || access === rentals.access)).toBe(
      '/alugueis',
    );
    expect(firstAreaOf(() => false)).toBeNull();
  });
});

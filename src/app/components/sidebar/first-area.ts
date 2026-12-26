import type { RouteAccess } from '../../services/route-access';
import { NAV_ITEMS } from './nav-items';

/**
 * The first area of the menu, in the order of the menu, that a person of the team sees. Pages that
 * every member opens (Novidades, Suporte) are not an area to start in.
 */
export function firstAreaOf(admits: (access: RouteAccess) => boolean): string | null {
  const pages = NAV_ITEMS.flatMap((item) => item.children ?? [item]);
  const first = pages.find(
    ({ route, access, feature }) =>
      !!route && !!access && !feature && access.team !== 'MEMBER' && admits(access),
  );
  return first?.route ?? null;
}

import { ActivatedRoute, ActivatedRouteSnapshot, Router } from '@angular/router';
import { INVITE_RESUME_STATE_KEY } from '../invites/invite-session';

/** `?token=` first, then a `#token=` fragment (the backend may switch link mode later). */
export function inviteTokenFromUrl(snapshot: ActivatedRouteSnapshot): string | null {
  const fromQuery = (snapshot.queryParamMap.get('token') ?? '').trim();
  if (fromQuery) return fromQuery;
  const fragment = snapshot.fragment ?? '';
  return (new URLSearchParams(fragment).get('token') ?? '').trim() || null;
}

/** Replaces the history entry with the bare path: query and fragment both go. */
export function stripInviteTokenFromUrl(router: Router, route: ActivatedRoute): void {
  void router.navigate([], {
    relativeTo: route,
    queryParams: {},
    fragment: undefined,
    replaceUrl: true,
  });
}

/**
 * `OauthSuccess` navigates to `/convite` with a state flag. While that navigation is in flight
 * the router still holds it; `history.state` covers a reload of the same entry.
 */
export function resumedFromGoogle(router: Router, document: Document): boolean {
  const fromRouter = router.currentNavigation()?.extras.state?.[INVITE_RESUME_STATE_KEY];
  if (fromRouter === true) return true;
  const state = document.defaultView?.history.state as Record<string, unknown> | null;
  return state?.[INVITE_RESUME_STATE_KEY] === true;
}

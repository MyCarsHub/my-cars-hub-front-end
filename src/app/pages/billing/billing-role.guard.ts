import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { RoleGuardFn, roleGuard } from '../../services/role.guard';

const ownerOnly = roleGuard(['OWNER']);
const ownerOrManager = roleGuard(['OWNER', 'MANAGER']);

/**
 * `/billing/**` is the OWNER's, with one exception: the return of an added company's checkout
 * (`/billing/success?…&company=<id>`). The person who registered that company and pays it may
 * already be its MANAGER (the invited owner accepted), and the backend lets them read the
 * subscription the page polls. Declared as `['OWNER']` for the nav/guard parity check: that is
 * who sees "Assinatura" in the menu.
 */
const guard: CanActivateFn = (route, state) => {
  if (!state?.url) return ownerOnly(route, state);
  const tree = inject(Router).parseUrl(state.url);
  const path = tree.root.children['primary']?.segments.map((s) => s.path).join('/') ?? '';
  const addedCompanyReturn = path === 'billing/success' && !!tree.queryParamMap.get('company');
  return addedCompanyReturn ? ownerOrManager(route, state) : ownerOnly(route, state);
};

export const billingRoleGuard: RoleGuardFn = Object.assign(guard, {
  allowedRoles: ['OWNER'] as const,
});

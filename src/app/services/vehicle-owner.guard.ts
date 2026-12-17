import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { OWNER_AREA_HOME } from '../utils/home-route';
import { roleGuard } from './role.guard';
import { SessionService } from './session.service';

/** O papel do dono de carros administrados pela locadora (área só de leitura). */
export const VEHICLE_OWNER_ROLE = 'VEHICLE_OWNER';

/**
 * Portão da ÁREA DO PROPRIETÁRIO: só `VEHICLE_OWNER` entra. É o `roleGuard` de sempre, então quem
 * não é proprietário volta para a casa do papel dele com a explicação de "área exclusiva", e o
 * papel continua vindo do TOKEN (FIX-0363), nunca do espelho do sessionStorage.
 */
export const ownerAreaGuard = roleGuard([VEHICLE_OWNER_ROLE]);

/**
 * Portão INVERSO, na árvore autenticada da locadora (`AppShell`): o proprietário nunca a abre.
 *
 * O shell da locadora monta sidebar, sino, avisos e paywall, e todos chamam APIs que o backend
 * recusa a esse papel (`VehicleOwnerScopePolicy`: só `/v1/owner-area/**` e a sessão). Sem este
 * desvio, um link velho, o pós-login (`/onboarding`, `/dashboard`) ou a troca de empresa o
 * deixavam numa tela cheia de 403. Desvio SILENCIOSO de propósito: para ele não há "área
 * exclusiva" a explicar, o app só abre onde ele mora.
 */
export const notVehicleOwnerGuard: CanActivateFn = (_route, state) => {
  const session = inject(SessionService);
  if (session.getCompanyRoleFromToken() !== VEHICLE_OWNER_ROLE) return true;
  // Um admin da plataforma que também é proprietário numa empresa continua abrindo o /admin.
  if (session.isPlatformAdmin() && isAdminUrl(state?.url)) return true;
  return inject(Router).createUrlTree([OWNER_AREA_HOME]);
};

/** `/admin` e filhos, por fronteira de segmento (`/administrar` não conta). */
function isAdminUrl(url: string | undefined): boolean {
  const path = (url ?? '').split(/[?#]/)[0];
  return path === '/admin' || path.startsWith('/admin/');
}

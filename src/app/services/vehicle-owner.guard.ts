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
export const notVehicleOwnerGuard: CanActivateFn = () =>
  inject(SessionService).getCompanyRoleFromToken() === VEHICLE_OWNER_ROLE
    ? inject(Router).createUrlTree([OWNER_AREA_HOME])
    : true;

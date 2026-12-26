import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccessService } from '../../services/access.service';
import { ROUTE_ACCESS } from '../../services/route-access';
import { NotificationBellStore } from './notification-bell.store';

/**
 * `/alertas` deixou de ser página (canvas "Menu novo", prancha 3): os vencimentos moram no
 * sino, atrás do link "Ver vencimentos". A URL continua valendo — e-mails, favoritos e o
 * histórico —, e abrir um link antigo abre o sino já em Vencimentos.
 *
 * Navegação dentro do app: a página atual fica onde está (a navegação é cancelada) e o sino
 * abre por cima. Primeira carga (o link veio de fora): não há página atrás, então a pessoa
 * cai no Dashboard com o sino aberto.
 *
 * O `accessGuard` da rota continua decidindo quem pode; este guard só abre o painel com a mesma
 * declaração, para não abrir o sino de quem ele está mandando embora.
 */
export const openDueAlertsGuard: CanActivateFn = () => {
  const router = inject(Router);
  if (inject(AccessService).admits(ROUTE_ACCESS.dueAlerts)) {
    inject(NotificationBellStore).openOn('vencimentos');
  }
  return router.navigated ? false : router.parseUrl('/dashboard');
};

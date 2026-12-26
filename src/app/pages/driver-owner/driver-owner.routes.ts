import type { Routes } from '@angular/router';

import { accessGuard } from '../../services/role.guard';
import { ownSpaceGuard } from '../../services/own-space';
import { ROUTE_ACCESS } from '../../services/route-access';

const ownForm = () => import('./car/own-car-form-page').then((m) => m.OwnCarFormPage);
const fineForm = () => import('./fines/own-fine-form-page').then((m) => m.OwnFineFormPage);

/**
 * The pages of the driver with his own car. The first guard is the one of his panel (only DRIVER);
 * the second keeps out the driver who is in the space of a rental company.
 */
export const DRIVER_OWNER_ROUTES: Routes = [
  {
    path: 'meu-carro',
    canActivate: [accessGuard(ROUTE_ACCESS.driverPanel), ownSpaceGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./car/own-car-page').then((m) => m.OwnCarPage),
        data: { pageTitle: 'Meu carro' },
      },
      { path: 'novo', loadComponent: ownForm, data: { pageTitle: 'Cadastrar carro' } },
      { path: 'editar', loadComponent: ownForm, data: { pageTitle: 'Editar carro' } },
    ],
  },
  {
    path: 'minhas-multas',
    canActivate: [accessGuard(ROUTE_ACCESS.driverPanel), ownSpaceGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./fines/own-fines-page').then((m) => m.OwnFinesPage),
        data: { pageTitle: 'Multas' },
      },
      { path: 'nova', loadComponent: fineForm, data: { pageTitle: 'Lançar multa' } },
      { path: ':id/editar', loadComponent: fineForm, data: { pageTitle: 'Editar multa' } },
    ],
  },
  {
    // The path is the server's: Stripe brings him back here.
    path: 'meu-plano',
    canActivate: [accessGuard(ROUTE_ACCESS.driverPanel), ownSpaceGuard],
    loadComponent: () => import('./plan/plan-page').then((m) => m.PlanPage),
    data: { pageTitle: 'Plano' },
  },
];

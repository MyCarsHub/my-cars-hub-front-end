import { Routes } from '@angular/router';

import { rentalInvoicesGuard } from '../../services/rental-invoices-gate';

export const RENTAL_INVOICES_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [rentalInvoicesGuard],
    loadComponent: () => import('./rental-invoices').then((m) => m.RentalInvoices),
    data: { pageTitle: 'Notas do aluguel' },
  },
];

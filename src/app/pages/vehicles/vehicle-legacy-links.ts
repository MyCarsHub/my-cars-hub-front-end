import { inject } from '@angular/core';
import { CanActivateFn, Params, RedirectFunction, Router, UrlTree } from '@angular/router';
import { ipvaYearFromQuery } from './vehicle-detail-query';

/**
 * FEAT-0701: a página do veículo não tem mais abas. Links e e-mails antigos continuam
 * valendo: `?aba=gerencia` abre a página, `?ipva=AAAA` abre a sub-página IPVA naquele ano
 * (a página IPVA da frota mandava para lá) e `/gerencia` vira a própria página.
 */
export function legacyVehicleUrl(router: Router, id: string, query: Params): UrlTree | null {
  const rest: Params = Object.fromEntries(
    Object.entries(query).filter(([key]) => key !== 'aba' && key !== 'ipva'),
  );
  const ipva: unknown = query['ipva'];
  const year = ipvaYearFromQuery(typeof ipva === 'string' ? ipva : null);
  if (year !== null) {
    return router.createUrlTree(['/veiculos', id, 'ipva'], {
      queryParams: { ...rest, ipva: String(year) },
    });
  }
  if ('aba' in query || 'ipva' in query) {
    return router.createUrlTree(['/veiculos', id], { queryParams: rest });
  }
  return null;
}

/** Na própria `/veiculos/:id`: só desvia quando a URL traz `?aba=` ou `?ipva=`. */
export const vehicleLegacyQueryGuard: CanActivateFn = (route) =>
  legacyVehicleUrl(inject(Router), route.paramMap.get('id') ?? '', route.queryParams) ?? true;

/** `/veiculos/:id/gerencia` era o segmento Gerência: hoje é a página, sem abas. */
export const vehicleGerenciaRedirect: RedirectFunction = ({ params, queryParams }) => {
  const router = inject(Router);
  const id = String(params['id']);
  return (
    legacyVehicleUrl(router, id, queryParams) ??
    router.createUrlTree(['/veiculos', id], { queryParams })
  );
};

/** `/veiculos/:id/gerencia/multas` ganhou casa: a sub-página Multas do carro (VdMultas). */
export const vehicleGerenciaFinesRedirect: RedirectFunction = ({ params, queryParams }) =>
  inject(Router).createUrlTree(['/veiculos', String(params['id']), 'multas'], { queryParams });

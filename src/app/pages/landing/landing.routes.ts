import type { Route, Routes } from '@angular/router';

import { DRIVER_LANDING_OPEN, DRIVER_LANDING_PATH } from './driver-landing-open';

/** Fechada, a página tem título, descrição e canônico próprios, mas fica com `noindex`. */
export function driverLandingRoute(open: boolean): Route {
  return {
    path: DRIVER_LANDING_PATH.slice(1),
    loadComponent: () => import('./landing-driver').then((m) => m.LandingDriver),
    data: {
      pageTitle: 'Controle de ganhos para motorista de app',
      seo: {
        description:
          'Anote ganhos e gastos do dia e veja quanto sobrou. Metas do dia, da semana e do mês, ' +
          'e uma busca de multa por mês. No celular, pelo navegador.',
        canonicalPath: DRIVER_LANDING_PATH,
        noindex: !open,
      },
    },
  };
}

/**
 * As páginas públicas de venda.
 *
 * SEO: `data.seo` marks a route as PUBLIC and indexable. Routes without it get
 * `noindex, nofollow` and no canonical from `PageTitleStrategy` — fail-closed, so
 * the authenticated tree can never leak into Google by someone forgetting a flag.
 * Prerendered at build time; see `app.routes.server.ts` (and its rewrite in `vercel.json`).
 * A new public route must also be listed in `public/sitemap.xml`, `public/llms.txt` and
 * `public/llms-full.txt` (public URLs only, pt-BR, never a private path).
 */
export const landingRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./landing-home').then((m) => m.LandingHome),
    data: {
      // The title names what the BUYER searches ("sistema para locadora"), not what
      // the driver searches ("aluguel de carros", owned by 99/Uber/Localiza). Keep the
      // full branded title within ~60 chars so Google does not truncate it.
      pageTitle: 'Sistema para locadora de carros de aplicativo',
      seo: {
        description:
          'Sistema de gestão de aluguel de veículos para quem aluga carro a ' +
          'motorista de app: cobranças, contratos, multas, prazos e vistoria. ' +
          'Teste grátis.',
        canonicalPath: '/',
      },
    },
  },
  {
    path: 'administradora',
    loadComponent: () => import('./landing-management').then((m) => m.LandingManagement),
    data: {
      pageTitle: 'Sistema para administradora de veículos',
      seo: {
        description:
          'Administra carros de outras pessoas? Aluguel, taxa e despesas somados, repasse de cada ' +
          'dono calculado e acesso para ele consultar. Teste grátis.',
      },
    },
  },
  driverLandingRoute(DRIVER_LANDING_OPEN),
];

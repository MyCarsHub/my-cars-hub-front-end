import type { Route, Routes } from '@angular/router';

import { DRIVER_LANDING_OPEN, DRIVER_LANDING_PATH } from './driver-landing-open';

/** Fechada, a página não declara `seo`: abre pelo endereço, com `noindex` e sem canônico. */
export function driverLandingRoute(open: boolean): Route {
  return {
    path: DRIVER_LANDING_PATH.slice(1),
    loadComponent: () => import('./landing-driver').then((m) => m.LandingDriver),
    data: {
      pageTitle: 'Ganhos e custos do motorista de aplicativo',
      ...(open && {
        seo: {
          description:
            'Para quem dirige por app com o próprio carro: anote ganhos e custos, veja quanto ' +
            'sobrou e quanto falta para a meta do dia, da semana e do mês.',
          canonicalPath: DRIVER_LANDING_PATH,
        },
      }),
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
 * A new public route must also be listed in `public/sitemap.xml` and
 * `public/llms.txt` (public URLs only, pt-BR, never a private path).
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
          'Para quem administra carros de outros donos: aluguel, taxa e despesas somados e o ' +
          'repasse de cada dono pronto, com extrato por e-mail. Teste grátis.',
        canonicalPath: '/administradora',
      },
    },
  },
  driverLandingRoute(DRIVER_LANDING_OPEN),
];

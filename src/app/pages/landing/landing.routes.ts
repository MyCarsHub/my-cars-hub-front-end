import type { Routes } from '@angular/router';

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
          'motorista de app: contratos, cobranças, multas, manutenção e vistoria. ' +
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
];

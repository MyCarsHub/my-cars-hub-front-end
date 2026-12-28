import { Router, Routes } from '@angular/router';
import { authGuard } from './services/auth-guard';
import { DRIVER_OWNER_ROUTES } from './pages/driver-owner/driver-owner.routes';
import { accessGuard } from './services/role.guard';
import { ROUTE_ACCESS } from './services/route-access';
import { membershipEndedGuard } from './services/membership-ended.service';
import { teamHomeGuard } from './services/team-home.guard';
import { billingRoleGuard } from './pages/billing/billing-role.guard';
import { openDueAlertsGuard } from './components/notification-bell/open-due-alerts.guard';
import { adminGuard } from './services/admin.guard';
import { capabilityGuard } from './services/admin-capability.guard';
import { driverRoleMatch } from './services/driver-role.match';
import { notVehicleOwnerGuard, ownerAreaGuard } from './services/vehicle-owner.guard';
import { homeRouteForRole } from './utils/home-route';
import { MEMBERS_INVITE_PARAM, MEMBERS_ROUTE } from './utils/owner-access-view';
import { SessionService } from './services/session.service';
import { inject } from '@angular/core';
import { billingAccessGuard } from './services/billing-access.guard';
import { firstVehicleGuard } from './services/first-vehicle.guard';
import { ConstructorPage } from './pages/constructor-page/constructor-page';
import { landingRoutes } from './pages/landing/landing.routes';
import { OauthSuccess } from './pages/oauth-success/oauth-success';
import {
    onboardingGuard,
    onboardingCompleteGuard,
} from './pages/onboarding/onboarding.guard';
import { inviteOnboardingGuard } from './pages/invite-onboarding/invite-onboarding.guard';
import { TenantSwitchPivot } from './components/core/tenant-switch-pivot/tenant-switch-pivot';
import {
    vehicleGerenciaFinesRedirect,
    vehicleGerenciaRedirect,
    vehicleLegacyQueryGuard,
} from './pages/vehicles/vehicle-legacy-links';

export const routes: Routes = [
    // Públicas e indexáveis: `data.seo` é o que as marca (regra completa no arquivo).
    ...landingRoutes,
    {
        // Impresso no QR code dos adesivos: este endereço nunca pode sair do ar. Provisório até a
        // página do motorista; o mesmo redirecionamento está em `vercel.json`, e aqui atende quem
        // já tem o app instalado (o service worker responde antes da Vercel).
        path: 'driver',
        redirectTo: '/?utm_source=adesivo-driver',
        pathMatch: 'full',
    },
    {
        path: 'login',
        loadComponent: () =>
            import('./pages/google-login/google-login').then(
                (m) => m.GoogleLogin
            ),
    },
    {
        path: 'signup',
        redirectTo: 'login',
        pathMatch: 'full',
    },
    {
        path: 'oauth-success',
        component: OauthSuccess,
    },
    {
        // PUBLIC on purpose: the invitation link. The e-mail still carries
        // `{frontendUrl}/invite/accept?token={rawToken}` (query mode), so that path keeps
        // working by redirecting to the new page; `redirectTo` keeps the query string and the
        // fragment, and the page itself removes the token from the address bar. Both stay
        // OUTSIDE the AppShell/authGuard tree: the invitee opens them logged out.
        path: 'invite/accept',
        redirectTo: 'convite',
        pathMatch: 'full',
    },
    {
        path: 'convite',
        loadComponent: () =>
            import('./pages/invite-landing/invite-landing').then((m) => m.InviteLanding),
        data: { pageTitle: 'Convite' },
    },
    {
        // Owner invite without Google: e-mail code + CPF. Public, like `/convite`.
        path: 'convite/codigo',
        loadComponent: () =>
            import('./pages/invite-landing/owner-code/owner-code-accept').then(
                (m) => m.OwnerCodeAccept
            ),
        data: { pageTitle: 'Código do convite' },
    },
    {
        // Not behind `authGuard`: the onboarding token is not a session. Only "has token".
        path: 'convite/cadastro',
        canActivate: [inviteOnboardingGuard],
        loadComponent: () =>
            import('./pages/invite-onboarding/manager-onboarding').then(
                (m) => m.ManagerOnboarding
            ),
        data: { pageTitle: 'Seu cadastro' },
    },
    {
        path: 'blog',
        loadComponent: () =>
            import('./pages/blog/blog-list').then((m) => m.BlogList),
        data: {
            pageTitle: 'Guias para quem aluga carro a motorista de app',
            seo: {
                description:
                    'Contrato, cobrança, multa, vistoria e contas de quem aluga carro para ' +
                    'motorista de aplicativo. Explicado de forma simples.',
            },
        },
    },
    {
        // NOT prerendered: the post comes from an API call at runtime. The canonical is
        // still per-slug because it is derived from the resolved URL, not from `data`.
        //
        // The description below is only the FALLBACK used until the post lands — it is
        // identical for every slug, so `BlogDetail` overwrites it with the post's own
        // `metaDescription` (see `SeoService.setDescription`). Without that override the
        // whole blog would ship duplicate meta descriptions.
        path: 'blog/:slug',
        loadComponent: () =>
            import('./pages/blog/blog-detail').then((m) => m.BlogDetail),
        data: {
            pageTitle: 'Blog',
            seo: {
                description:
                    'Artigo do blog MyCarsHub sobre gestão de locadoras de veículos.',
            },
        },
    },
    {
        path: 'politica-de-privacidade',
        loadComponent: () =>
            import('./pages/legal/privacy-policy/privacy-policy.component').then(
                (m) => m.PrivacyPolicyComponent
            ),
        data: {
            pageTitle: 'Política de Privacidade',
            seo: {
                description:
                    'Como o MyCarsHub coleta, usa, armazena e protege os dados pessoais ' +
                    'de locadoras e motoristas, em conformidade com a LGPD.',
                // PT is the canonical version; `?lang=en` must not create a duplicate URL.
                canonicalPath: '/politica-de-privacidade',
            },
        },
    },
    {
        path: 'termos-de-uso',
        loadComponent: () =>
            import('./pages/legal/terms-of-use/terms-of-use.component').then(
                (m) => m.TermsOfUseComponent
            ),
        data: {
            pageTitle: 'Termos de Uso',
            seo: {
                description:
                    'Condições de uso da plataforma MyCarsHub: contratação, planos, ' +
                    'responsabilidades das partes e regras de cancelamento.',
                canonicalPath: '/termos-de-uso',
            },
        },
    },
    {
        path: '',
        // Lazy de propósito: o shell (sidebar, avisos, tour, paywall) só existe na área
        // autenticada; estático, ele pesava no budget `initial` do angular.json.
        loadComponent: () =>
            import('./components/core/layouts/app-shell').then((m) => m.AppShell),
        // `notVehicleOwnerGuard`: o proprietário de veículo nunca abre o shell da locadora (as
        // APIs dele são 403 para esse papel); ele vai para a área dele, `/proprietario`.
        canActivate: [authGuard, notVehicleOwnerGuard],
        children: [
            {
                path: 'onboarding',
                canActivate: [onboardingCompleteGuard],
                loadComponent: () =>
                    import('./pages/onboarding/onboarding-container').then(
                        (m) => m.OnboardingContainer
                    ),
            },
            {
                // "Adicionar locadora" (canvas 08/12): fora do `billingAccessGuard` de propósito,
                // para quem está numa locadora bloqueada também poder adicionar outra.
                path: 'adicionar-locadora',
                canActivate: [onboardingGuard, accessGuard(ROUTE_ACCESS.addCompany)],
                loadComponent: () =>
                    import('./pages/add-company/add-company').then((m) => m.AddCompany),
                data: { pageTitle: 'Adicionar locadora' },
            },
            {
                path: '',
                // Ordem importa: firstVehicleGuard assume onboarding concluído
                // (roda depois do onboardingGuard) e exclui /billing para não
                // brigar com o billingAccessGuard.
                canActivateChild: [onboardingGuard, billingAccessGuard, firstVehicleGuard],
                children: [
                    {
                        // FEAT-0108 — `/v1/dashboard/**` é 403 para DRIVER desde o
                        // FIX-0360. O guard manda o motorista para a casa dele
                        // (`homeRouteForRole`), o que também conserta os cinco
                        // pontos que apontam a landing pós-login para cá.
                        /*
                         * PIVO DA TROCA DE EMPRESA. Nao e navegavel por menu nem por link, e
                         * nao desenha nada: existe para `layout.store` passar por ela e forcar
                         * a recriacao das telas depois de trocar de tenant.
                         *
                         * Sem isso, trocar de empresa ESTANDO no dashboard era um no-op — o
                         * componente era reaproveitado, `ngOnInit` nao rodava e os numeros da
                         * empresa anterior ficavam na tela.
                         *
                         * Dentro da arvore autenticada de proposito: assim ela herda
                         * `authGuard` e o `canActivateChild`, e nao abre caminho novo para
                         * ninguem. Sem `roleGuard`: ela nao mostra dado nenhum, e filtrar por
                         * papel aqui quebraria a troca de empresa do motorista.
                         */
                        path: 'trocando-empresa',
                        component: TenantSwitchPivot,
                        data: { pageTitle: 'Trocando de empresa' },
                    },
                    {
                        // O INÍCIO DA EQUIPE (`STAFF`): o guard leva para a primeira área que a
                        // pessoa vê. A tela só abre para quem não tem nenhuma, ou para um papel que
                        // o app não conhece, e por isso não tem guard de papel: nada a recusa.
                        path: 'inicio',
                        canActivate: [teamHomeGuard],
                        loadComponent: () =>
                            import('./pages/no-access/no-access').then((m) => m.NoAccess),
                        data: { pageTitle: 'Início' },
                    },
                    {
                        path: 'dashboard',
                        canActivate: [accessGuard(ROUTE_ACCESS.dashboard)],
                        loadComponent: () =>
                            import('./pages/dashboard/dashboard-home').then(
                                (m) => m.DashboardHome
                            ),
                        data: { pageTitle: 'Dashboard' },
                    },
                    {
                        /*
                         * A CASA DO MOTORISTA. O `/dashboard` e da frota (403 para ele); este
                         * e o painel PROPRIO dele: ganhos e custos que ele mesmo registra.
                         *
                         * So DRIVER: o caderno e do motorista, e o backend recusa qualquer
                         * outro papel (`DRIVER_AREA_ONLY`). Dono e gerente que digitarem a
                         * URL voltam ao painel da frota, com a explicacao do `roleGuard`.
                         * Os filhos herdam o guard do pai — nao repetem.
                         */
                        path: 'meu-painel',
                        canActivate: [accessGuard(ROUTE_ACCESS.driverPanel)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/driver-finance/driver-dashboard').then(
                                        (m) => m.DriverDashboard
                                    ),
                                data: { pageTitle: 'Dashboard' },
                            },
                            {
                                path: 'ganhos',
                                loadComponent: () =>
                                    import('./pages/driver-finance/driver-earnings').then(
                                        (m) => m.DriverEarnings
                                    ),
                                data: { pageTitle: 'Ganhos' },
                            },
                            {
                                path: 'custos',
                                loadComponent: () =>
                                    import('./pages/driver-finance/driver-expenses').then(
                                        (m) => m.DriverExpenses
                                    ),
                                data: { pageTitle: 'Custos' },
                            },
                            {
                                path: 'metas',
                                loadComponent: () =>
                                    import('./pages/driver-finance/driver-goals').then(
                                        (m) => m.DriverGoalsPage
                                    ),
                                data: { pageTitle: 'Metas' },
                            },
                            // Old driver ledger page, removed; keep saved links alive.
                            {
                                path: 'lancamentos',
                                pathMatch: 'full',
                                redirectTo: 'ganhos',
                            },
                        ],
                    },
                    ...DRIVER_OWNER_ROUTES,
                    {
                        // FEAT-0108 — deixou de ser "todo membro autenticado": os
                        // vencimentos aqui são os da FROTA e `/v1/alerts` não está
                        // na lista de permitidos do FIX-0360, então para um DRIVER
                        // a tela era 403 inteira.
                        //
                        // Menu novo (13/11): a página saiu — os vencimentos moram na aba
                        // Vencimentos do sino. A URL fica (links antigos e o histórico) e
                        // abre o sino nessa aba; `openDueAlertsGuard` nunca deixa a rota
                        // ativar, por isso ela não tem tela, só `children` vazio.
                        path: 'alertas',
                        canActivate: [accessGuard(ROUTE_ACCESS.dueAlerts), openDueAlertsGuard],
                        children: [],
                        data: { pageTitle: 'Alertas' },
                    },
                    {
                        // NOVIDADES — o arquivo de anúncios do produto, mais novo primeiro
                        // (canvas NovidadesPagina, 12/11). Os tres papeis de empresa: o servidor
                        // escolhe o publico pelo papel do token (motorista so ve o que foi
                        // escrito para motoristas) e `DriverReadScopePolicy` libera o GET a ele.
                        path: 'novidades',
                        canActivate: [accessGuard(ROUTE_ACCESS.news)],
                        loadComponent: () =>
                            import('./pages/novidades/news-feed-page').then(
                                (m) => m.NewsFeedPage
                            ),
                        data: { pageTitle: 'Novidades' },
                    },
                    {
                        path: 'veiculos',
                        canActivate: [accessGuard(ROUTE_ACCESS.vehicles)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicles-list'
                                    ).then((m) => m.VehiclesList),
                                data: { pageTitle: 'Veículos' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleForm)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-form'
                                    ).then((m) => m.VehicleForm),
                                data: { pageTitle: 'Novo veículo' },
                            },
                            {
                                path: ':id',
                                // `?aba=gerencia` e `?ipva=AAAA` de links antigos (FEAT-0701).
                                canActivate: [vehicleLegacyQueryGuard],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-detail'
                                    ).then((m) => m.VehicleDetail),
                                data: { pageTitle: 'Detalhes do veículo' },
                            },
                            {
                                // A gerência virou a própria página (sem abas). Links e e-mails antigos continuam
                                // valendo. `full`: sem ele, este prefixo engoliria os caminhos abaixo.
                                path: ':id/gerencia',
                                pathMatch: 'full',
                                redirectTo: vehicleGerenciaRedirect,
                            },
                            {
                                // Ganhou casa: a sub-página Multas do carro (VdMultas).
                                path: ':id/gerencia/multas',
                                redirectTo: vehicleGerenciaFinesRedirect,
                            },
                            {
                                // A lista completa da frota, com busca e filtros, presa a este carro.
                                path: ':id/multas/lista',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleFines)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-gerencia/gerencia-fines'
                                    ).then((m) => m.GerenciaFines),
                                data: { pageTitle: 'Multas do veículo' },
                            },
                            {
                                path: ':id/gerencia/manutencoes',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleMaintenances)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-gerencia/gerencia-maintenances'
                                    ).then((m) => m.GerenciaMaintenances),
                                data: { pageTitle: 'Manutenções do veículo' },
                            },
                            {
                                path: ':id/gerencia/financiamentos',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleCosts)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-gerencia/gerencia-financings'
                                    ).then((m) => m.GerenciaFinancings),
                                data: { pageTitle: 'Financiamentos do veículo' },
                            },
                            {
                                path: ':id/gerencia/reembolsos',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleReimbursements)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-gerencia/gerencia-reimbursements'
                                    ).then((m) => m.GerenciaReimbursements),
                                data: { pageTitle: 'Reembolsos ao proprietário' },
                            },
                            {
                                path: ':id/gerencia/seguros',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleCosts)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-gerencia/gerencia-insurances'
                                    ).then((m) => m.GerenciaInsurances),
                                data: { pageTitle: 'Seguros do veículo' },
                            },
                            // Sub-páginas da página do veículo (FEAT-0700): cada linha das seções leva a uma.
                            {
                                path: ':id/inventario',
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-subpage/vehicle-subpage'
                                    ).then((m) => m.VehicleSubpage),
                                data: { pageTitle: 'Inventário do veículo', subpage: 'inventario' },
                            },
                            {
                                path: ':id/documentos',
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-subpage/vehicle-subpage'
                                    ).then((m) => m.VehicleSubpage),
                                data: { pageTitle: 'Documentos do veículo', subpage: 'documentos' },
                            },
                            {
                                path: ':id/ipva',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleCosts)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-subpage/vehicle-subpage'
                                    ).then((m) => m.VehicleSubpage),
                                data: { pageTitle: 'IPVA do veículo', subpage: 'ipva' },
                            },
                            {
                                path: ':id/retorno',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleResult)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-subpage/vehicle-subpage'
                                    ).then((m) => m.VehicleSubpage),
                                data: { pageTitle: 'Retorno do carro', subpage: 'retorno' },
                            },
                            {
                                path: ':id/pendencias',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleCosts)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-subpage/vehicle-subpage'
                                    ).then((m) => m.VehicleSubpage),
                                data: { pageTitle: 'Pendências do veículo', subpage: 'pendencias' },
                            },
                            {
                                path: ':id/multas',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleFines)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-subpage/vehicle-subpage'
                                    ).then((m) => m.VehicleSubpage),
                                data: { pageTitle: 'Multas do veículo', subpage: 'multas' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.vehicleForm)],
                                loadComponent: () =>
                                    import(
                                        './pages/vehicles/vehicle-form'
                                    ).then((m) => m.VehicleForm),
                                data: { pageTitle: 'Editar veículo' },
                            },
                        ],
                    },
                    {
                        path: 'motoristas',
                        canActivate: [accessGuard(ROUTE_ACCESS.drivers)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import(
                                        './pages/drivers/drivers-list'
                                    ).then((m) => m.DriversList),
                                data: { pageTitle: 'Motoristas' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.driverForm)],
                                loadComponent: () =>
                                    import(
                                        './pages/drivers/driver-form'
                                    ).then((m) => m.DriverForm),
                                data: { pageTitle: 'Novo motorista' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import(
                                        './pages/drivers/driver-detail'
                                    ).then((m) => m.DriverDetail),
                                data: { pageTitle: 'Detalhes do motorista' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.driverForm)],
                                loadComponent: () =>
                                    import(
                                        './pages/drivers/driver-form'
                                    ).then((m) => m.DriverForm),
                                data: { pageTitle: 'Editar motorista' },
                            },
                        ],
                    },
                    {
                        path: 'alugueis',
                        // FEAT-0108 — a única área que o FIX-0360 libera ao DRIVER.
                        canActivate: [accessGuard(ROUTE_ACCESS.rentals)],
                        children: [
                            {
                                // FEAT-0361 — o MOTORISTA tem a propria lista e o proprio
                                // detalhe ("Meus aluguéis" / "Meu aluguel"), do prototipo do
                                // dono. Mesma URL, dois componentes: `canMatch` escolhe pelo
                                // papel do TOKEN e a rota do motorista vem PRIMEIRO (como em
                                // `/perfil`).
                                path: '',
                                pathMatch: 'full',
                                canMatch: [driverRoleMatch],
                                loadComponent: () =>
                                    import(
                                        './pages/driver-area/rental/driver-rentals-list'
                                    ).then((m) => m.DriverRentalsList),
                                data: { pageTitle: 'Meus aluguéis' },
                            },
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import(
                                        './pages/rentals/rentals-list'
                                    ).then((m) => m.RentalsList),
                                data: { pageTitle: 'Aluguéis' },
                            },
                            {
                                // FEAT-0108 — o DRIVER entra em `/alugueis`, mas o
                                // escopo do FIX-0360 é SÓ GET: criar/editar aluguel
                                // continua OWNER/MANAGER. Sem este guard o motorista
                                // alcançaria um formulário que não tem como salvar.
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.rentalForm)],
                                // Com `CHARGES_FLEX`, o passo a passo; sem, o formulário de hoje.
                                loadComponent: () =>
                                    import(
                                        './pages/rentals/rental-new'
                                    ).then((m) => m.RentalNew),
                                data: { pageTitle: 'Novo aluguel' },
                            },
                            {
                                path: ':id',
                                canMatch: [driverRoleMatch],
                                loadComponent: () =>
                                    import(
                                        './pages/driver-area/rental/driver-rental-detail'
                                    ).then((m) => m.DriverRentalDetail),
                                data: { pageTitle: 'Meu aluguel' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import(
                                        './pages/rentals/rental-detail'
                                    ).then((m) => m.RentalDetail),
                                data: { pageTitle: 'Detalhes do aluguel' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.rentalForm)],
                                loadComponent: () =>
                                    import(
                                        './pages/rentals/rental-form-page'
                                    ).then((m) => m.RentalFormPage),
                                data: { pageTitle: 'Editar aluguel' },
                            },
                        ],
                    },
                    {
                        path: 'manutencoes',
                        canActivate: [accessGuard(ROUTE_ACCESS.maintenances)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import(
                                        './pages/maintenances/maintenances-list'
                                    ).then((m) => m.MaintenancesList),
                                data: { pageTitle: 'Manutenções' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.maintenanceNew)],
                                loadComponent: () =>
                                    import(
                                        './pages/maintenances/maintenance-form'
                                    ).then((m) => m.MaintenanceForm),
                                data: { pageTitle: 'Nova manutenção' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import(
                                        './pages/maintenances/maintenance-detail'
                                    ).then((m) => m.MaintenanceDetail),
                                data: { pageTitle: 'Detalhes da manutenção' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.maintenanceEdit)],
                                loadComponent: () =>
                                    import(
                                        './pages/maintenances/maintenance-form'
                                    ).then((m) => m.MaintenanceForm),
                                data: { pageTitle: 'Editar manutenção' },
                            },
                        ],
                    },
                    {
                        // Vistorias como area PROPRIA: antes so eram alcancaveis
                        // dentro do aluguel, o que obrigava a lembrar em qual
                        // locacao a vistoria do carro estava.
                        //
                        // O MOTORISTA entra: o servidor escopa `GET /v1/inspections`
                        // para as vistorias dele, e sem a listagem ele nao tinha como
                        // continuar uma em andamento nem ler o motivo de uma recusa.
                        // O que e da EMPRESA (aprovar, agendar, filtrar frota) a tela
                        // esconde por papel — e o servidor nega do mesmo jeito.
                        path: 'vistorias',
                        canActivate: [accessGuard(ROUTE_ACCESS.inspections)],
                        loadComponent: () =>
                            import('./pages/inspections/inspections-list').then(
                                (m) => m.InspectionsList
                            ),
                        data: { pageTitle: 'Vistorias' },
                    },
                    {
                        // Anotações: tarefas, recados e reclamações (`/v1/notes`, só gestão).
                        path: 'anotacoes',
                        canActivate: [accessGuard(ROUTE_ACCESS.notes)],
                        loadComponent: () =>
                            import('./pages/notes/notes-page').then((m) => m.NotesPage),
                        data: { pageTitle: 'Anotações' },
                    },
                    {
                        // A CAPTURA aceita MOTORISTA. O dono pediu que "dono, motorista
                        // e gerenciador" facam vistoria; quem vistoria qual veiculo quem
                        // decide e o backend (motorista so o carro de um aluguel ATIVO
                        // dele), e a tela trata o 403 explicando a regra.
                        path: 'vistorias/nova',
                        canActivate: [accessGuard(ROUTE_ACCESS.inspectionCapture)],
                        loadComponent: () =>
                            import('./pages/inspections/inspection-capture').then(
                                (m) => m.InspectionCapture
                            ),
                        data: { pageTitle: 'Fazer vistoria' },
                    },
                    {
                        // RETOMADA: a captura reabre pelo id e `capturedAngles` diz o que
                        // falta. Sem isto, uma ligacao no meio das 14 fotos custaria todas.
                        path: 'vistorias/:id/captura',
                        canActivate: [accessGuard(ROUTE_ACCESS.inspectionCapture)],
                        loadComponent: () =>
                            import('./pages/inspections/inspection-capture').then(
                                (m) => m.InspectionCapture
                            ),
                        data: { pageTitle: 'Fazer vistoria' },
                    },
                    {
                        // DETALHES da vistoria: resumo, as 14 fotos e — para OWNER/MANAGER,
                        // com a vistoria aguardando — a decisao. Fica DEPOIS de
                        // `vistorias/nova`: o curinga `:id` casaria "nova" se viesse antes.
                        //
                        // Os tres papeis entram. O servidor escopa `GET /v1/inspections/:id`
                        // (o motorista le so a PROPRIA) e nega aprovar/recusar a quem nao e
                        // dono ou gerente — a tela esconde a decisao do motorista do mesmo jeito.
                        path: 'vistorias/:id',
                        canActivate: [accessGuard(ROUTE_ACCESS.inspections)],
                        loadComponent: () =>
                            import('./pages/inspections/inspection-review').then(
                                (m) => m.InspectionReview
                            ),
                        data: { pageTitle: 'Detalhes da vistoria' },
                    },
                    {
                        // Proprietários e repasse (canvas de 11/12). Motorista nunca vê.
                        path: 'proprietarios',
                        canActivate: [accessGuard(ROUTE_ACCESS.owners)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/owners/owners-list').then((m) => m.OwnersList),
                                data: { pageTitle: 'Proprietários' },
                            },
                            {
                                // Repasse por período (semanal, quinzenal, mensal). Antes de `:id`.
                                path: 'repasses',
                                loadComponent: () =>
                                    import('./pages/owners/payouts/payout-periods').then(
                                        (m) => m.PayoutPeriods,
                                    ),
                                data: { pageTitle: 'Repasses' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.ownerForm)],
                                loadComponent: () =>
                                    import('./pages/owners/owner-form').then((m) => m.OwnerForm),
                                data: { pageTitle: 'Novo proprietário' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import('./pages/owners/owner-detail').then((m) => m.OwnerDetail),
                                data: { pageTitle: 'Proprietário' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.ownerForm)],
                                loadComponent: () =>
                                    import('./pages/owners/owner-form').then((m) => m.OwnerForm),
                                data: { pageTitle: 'Editar proprietário' },
                            },
                            {
                                // Prestação de contas do período (`?periodo=`; o antigo `?mes=` ainda vale).
                                path: ':id/repasse',
                                loadComponent: () =>
                                    import('./pages/owners/statement/owner-statement').then(
                                        (m) => m.OwnerStatement,
                                    ),
                                data: { pageTitle: 'Prestação de contas' },
                            },
                        ],
                    },
                    {
                        path: 'multas',
                        canActivate: [accessGuard(ROUTE_ACCESS.fines)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/fines/fines-list').then(
                                        (m) => m.FinesList
                                    ),
                                data: { pageTitle: 'Multas' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.fineForm)],
                                loadComponent: () =>
                                    import('./pages/fines/fine-form').then(
                                        (m) => m.FineForm
                                    ),
                                data: { pageTitle: 'Nova multa' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import('./pages/fines/fine-detail').then(
                                        (m) => m.FineDetail
                                    ),
                                data: { pageTitle: 'Detalhes da multa' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.fineForm)],
                                loadComponent: () =>
                                    import('./pages/fines/fine-form').then(
                                        (m) => m.FineForm
                                    ),
                                data: { pageTitle: 'Editar multa' },
                            },
                        ],
                    },
                    {
                        // Sinistro NÃO é multa: multa tem órgão emissor e
                        // pontuação na CNH; sinistro tem seguradora, franquia e
                        // um veículo potencialmente parado. Rota própria.
                        path: 'sinistros',
                        canActivate: [accessGuard(ROUTE_ACCESS.incidents)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/incidents/incidents-list').then(
                                        (m) => m.IncidentsList
                                    ),
                                data: { pageTitle: 'Sinistros' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.incidentNew)],
                                loadComponent: () =>
                                    import('./pages/incidents/incident-form').then(
                                        (m) => m.IncidentForm
                                    ),
                                data: { pageTitle: 'Registrar sinistro' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import('./pages/incidents/incident-detail').then(
                                        (m) => m.IncidentDetail
                                    ),
                                data: { pageTitle: 'Detalhes do sinistro' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.incidentEdit)],
                                loadComponent: () =>
                                    import('./pages/incidents/incident-form').then(
                                        (m) => m.IncidentForm
                                    ),
                                data: { pageTitle: 'Editar sinistro' },
                            },
                        ],
                    },
                    {
                        path: 'financiamentos',
                        canActivate: [accessGuard(ROUTE_ACCESS.expenses)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import(
                                        './pages/financings/financings-list'
                                    ).then((m) => m.FinancingsList),
                                data: { pageTitle: 'Financiamentos' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import(
                                        './pages/financings/financing-detail'
                                    ).then((m) => m.FinancingDetail),
                                data: { pageTitle: 'Detalhes do financiamento' },
                            },
                        ],
                    },
                    {
                        path: 'seguros',
                        canActivate: [accessGuard(ROUTE_ACCESS.expenses)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import(
                                        './pages/insurances/insurances-list'
                                    ).then((m) => m.InsurancesList),
                                data: { pageTitle: 'Seguros' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.expenseForm)],
                                loadComponent: () =>
                                    import(
                                        './pages/insurances/insurance-form'
                                    ).then((m) => m.InsuranceForm),
                                data: { pageTitle: 'Editar apólice' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import(
                                        './pages/insurances/insurance-detail'
                                    ).then((m) => m.InsuranceDetail),
                                data: { pageTitle: 'Detalhes da apólice' },
                            },
                        ],
                    },
                    {
                        // STORY-VEHICLE-FINANCE — IPVA da frota inteira, por exercício. Mesmo
                        // `roleGuard` de Financiamentos e Seguros, e do item "Frota → IPVA".
                        path: 'ipva',
                        canActivate: [accessGuard(ROUTE_ACCESS.expenses)],
                        loadComponent: () =>
                            import('./pages/ipva/ipva-fleet').then((m) => m.IpvaFleet),
                        data: { pageTitle: 'IPVA' },
                    },
                    {
                        // FEAT-0425 — Gastos da locadora (primeiro nível do menu, antes de
                        // Relatórios). O back-end nega tudo ao DRIVER; o `roleGuard` casa com o item.
                        path: 'gastos',
                        canActivate: [accessGuard(ROUTE_ACCESS.expenses)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/expenses/expenses-list').then(
                                        (m) => m.ExpensesList
                                    ),
                                data: { pageTitle: 'Gastos' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.expenseForm)],
                                loadComponent: () =>
                                    import('./pages/expenses/expense-form').then(
                                        (m) => m.ExpenseForm
                                    ),
                                data: { pageTitle: 'Lançar gasto' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import('./pages/expenses/expense-detail').then(
                                        (m) => m.ExpenseDetail
                                    ),
                                data: { pageTitle: 'Detalhes do gasto' },
                            },
                            {
                                path: ':id/editar',
                                canActivate: [accessGuard(ROUTE_ACCESS.expenseForm)],
                                loadComponent: () =>
                                    import('./pages/expenses/expense-form').then(
                                        (m) => m.ExpenseForm
                                    ),
                                data: { pageTitle: 'Editar gasto' },
                            },
                        ],
                    },
                    {
                        // V141 — Ajustes (cobrança avulsa ao motorista): primeiro nível, logo depois
                        // de Gastos. `/v1/adjustments` é OWNER + MANAGER; o DRIVER leva 403 no filtro.
                        // Sem rota de edição: um ajuste emitido não se edita.
                        path: 'ajustes',
                        canActivate: [accessGuard(ROUTE_ACCESS.adjustments)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/adjustments/adjustments-list').then(
                                        (m) => m.AdjustmentsList
                                    ),
                                data: { pageTitle: 'Ajustes' },
                            },
                            {
                                path: 'novo',
                                canActivate: [accessGuard(ROUTE_ACCESS.adjustmentForm)],
                                loadComponent: () =>
                                    import('./pages/adjustments/adjustment-form').then(
                                        (m) => m.AdjustmentForm
                                    ),
                                data: { pageTitle: 'Novo ajuste' },
                            },
                            {
                                path: ':id',
                                loadComponent: () =>
                                    import('./pages/adjustments/adjustment-detail').then(
                                        (m) => m.AdjustmentDetail
                                    ),
                                data: { pageTitle: 'Detalhes do ajuste' },
                            },
                        ],
                    },
                    {
                        // Notas do aluguel. A chave é conferida lá dentro: aqui o serviço das
                        // chaves entraria no bundle inicial.
                        path: 'notas-do-aluguel',
                        canActivate: [accessGuard(ROUTE_ACCESS.rentalInvoices)],
                        loadChildren: () =>
                            import('./pages/rental-invoices/rental-invoices.routes').then(
                                (m) => m.RENTAL_INVOICES_ROUTES
                            ),
                    },
                    {
                        path: 'relatorios',
                        canActivate: [accessGuard(ROUTE_ACCESS.reports)],
                        loadComponent: () =>
                            import('./pages/relatorios/relatorios').then(
                                (m) => m.Relatorios
                            ),
                        data: { pageTitle: 'Relatórios' },
                    },
                    {
                        /*
                         * FEAT-0228 — a área voltou para o MANAGER. A regra do
                         * produto é uma só: **gerente é dono MENOS billing**.
                         * Decisão do dono.
                         *
                         * O texto anterior ("TODA a área é OWNER-only", porque a
                         * regra de multa por atraso perdeu a tela) era verdade e
                         * deixou de ser. Substituído em vez de complementado: um
                         * comentário que afirma o contrário do código abaixo dele
                         * é pior que comentário nenhum.
                         *
                         * Cada filho repete `['OWNER', 'MANAGER']` — o pai é a
                         * trava real, e o filho não pode AFIRMAR ser mais
                         * permissivo que ela.
                         *
                         * ## O que o backend de fato permite (medido, não suposto)
                         *
                         * Convites (`InvitesService`), contratos
                         * (`ContractTemplateService`) e integrações
                         * (`CompanyAsaasIntegrationService`) já aceitam
                         * OWNER **ou** MANAGER — esses três estão inteiros.
                         *
                         * A EXCEÇÃO é a aba Empresa (e `contato`): as duas gravam
                         * por `PUT /v1/companies/me`, que passa por
                         * `RoleGuard.assertCompanyOwnerRole` — OWNER-only no
                         * backend. O MANAGER abre e LÊ (leitura é liberada a todo
                         * membro), mas gravar responde 403. Abrir o guard aqui é o
                         * que a decisão do dono manda; alinhar o backend é
                         * FEAT-0228-BE, reportado como `depends-on`.
                         */
                        path: 'configuracoes',
                        canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                // Lazy like every sibling: as a static import this page sat in the
                                // initial bundle of every visit (~20 kB), landing page included.
                                loadComponent: () =>
                                    import('./pages/company-settings/company-settings').then(
                                        (m) => m.CompanySettings
                                    ),
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                data: { pageTitle: 'Configurações' },
                            },
                            {
                                path: 'integracoes',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/integrations/integrations-hub'
                                    ).then((m) => m.IntegrationsHub),
                                data: { pageTitle: 'Integrações' },
                            },
                            {
                                path: 'integracoes/asaas',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/integrations/asaas-integration'
                                    ).then((m) => m.AsaasIntegration),
                                data: { pageTitle: 'Integração Asaas' },
                            },
                            {
                                // FEAT-0678: o Buscador de multas como app das Integrações.
                                path: 'integracoes/buscador-de-multas',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/integrations/fines-finder-integration'
                                    ).then((m) => m.FinesFinderIntegration),
                                data: { pageTitle: 'Buscador de multas' },
                            },
                            // REMOVIDAS: `alertas` (janelas de aviso) e `atraso`
                            // (regra da multa) eram duas telas para dois punhados
                            // de campos. A edição de ambas saiu do produto: a
                            // regra da multa continua valendo e sendo aplicada
                            // pelo backend, mas não tem mais tela de leitura nem
                            // de edição; `/alertas` só MOSTRA as janelas de aviso,
                            // com os padrões do backend.
                            {
                                // Dados de contato da empresa que alimentam o
                                // contrato. Rota própria, fora da tela de
                                // Configurações: o PUT substitui o bloco de
                                // contato INTEIRO, então esta tela não pode
                                // herdar a corrida de carregamento daquela.
                                // FEAT-0228 — navegação aberta ao MANAGER com o
                                // resto da área. A ESCRITA aqui continua
                                // OWNER-only no backend
                                // (`PUT /v1/companies/me` →
                                // `RoleGuard.assertCompanyOwnerRole`): o gerente
                                // lê, e salvar responde 403 até FEAT-0228-BE.
                                path: 'contato',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/company-contact/company-contact'
                                    ).then((m) => m.CompanyContact),
                                data: { pageTitle: 'Dados de contato' },
                            },
                            {
                                // Catálogo dos itens que cada carro confere na entrega e na
                                // devolução (estepe, macaco, chave reserva...). OWNER/MANAGER,
                                // como as rotas `/v1/inventory-items`.
                                path: 'inventario',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/inventory-items/inventory-items'
                                    ).then((m) => m.InventoryItems),
                                data: { pageTitle: 'Inventário dos carros' },
                            },
                            {
                                path: 'contratos',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/contract-template/contract-template'
                                    ).then((m) => m.ContractTemplate),
                                data: { pageTitle: 'Contrato' },
                            },
                            {
                                // Todo convite (Gerenciador, Motorista, Proprietário) é enviado
                                // E acompanhado em Membros. A tela Convites era só o formulário de
                                // envio; o link antigo continua valendo e abre o diálogo
                                // "Convidar pessoa" lá. Sem guard próprio: um redirect não pode
                                // tê-lo, e o destino já tem o acesso de `ROUTE_ACCESS`.
                                path: 'convites',
                                pathMatch: 'full',
                                redirectTo: () =>
                                    inject(Router).createUrlTree([MEMBERS_ROUTE], {
                                        queryParams: { [MEMBERS_INVITE_PARAM]: 'pessoa' },
                                    }),
                            },
                            {
                                // FEAT-0266 — quem JA tem acesso E quem foi convidado, de todo
                                // papel (proprietario incluido), numa lista so. O convite tambem
                                // sai daqui: o dialogo "Convidar pessoa".
                                //
                                // OWNER + MANAGER espelha o backend: `CompanyMemberService`
                                // admite os dois em `MEMBER_MANAGEMENT_ROLES` e responde 403
                                // ao motorista. O guard le o papel do TOKEN, a mesma fonte.
                                path: 'membros',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/members/members'
                                    ).then((m) => m.CompanyMembers),
                                data: { pageTitle: 'Membros' },
                            },
                            {
                                // Who did what in the company: the "Atividade" tab of Membros.
                                path: 'membros/atividade',
                                canActivate: [accessGuard(ROUTE_ACCESS.settings)],
                                loadComponent: () =>
                                    import(
                                        './pages/company-settings/history/company-history'
                                    ).then((m) => m.CompanyHistory),
                                data: { pageTitle: 'Atividade' },
                            },
                        ],
                    },
                    {
                        path: 'billing',
                        canActivate: [billingRoleGuard],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/billing/billing').then(
                                        (m) => m.Billing
                                    ),
                                data: { pageTitle: 'Assinatura' },
                            },
                            {
                                path: 'success',
                                loadComponent: () =>
                                    import(
                                        './pages/billing/billing-success/billing-success'
                                    ).then((m) => m.BillingSuccess),
                                data: { pageTitle: 'Confirmando pagamento' },
                            },
                        ],
                    },
                    {
                        // O MOTORISTA tem o proprio perfil (cadastro, telefone, endereco,
                        // aluguel, Sair) e NAO o da empresa — que le `/v1/billing/**`, 403
                        // para ele. Mesma URL, dois componentes: `canMatch` escolhe pelo papel
                        // do TOKEN, e a ordem importa (o do motorista vem primeiro).
                        path: 'perfil',
                        canMatch: [driverRoleMatch],
                        loadComponent: () =>
                            import('./pages/driver-area/driver-profile').then(
                                (m) => m.DriverProfile
                            ),
                        data: { pageTitle: 'Meu perfil' },
                    },
                    {
                        path: 'perfil',
                        loadComponent: () =>
                            import('./pages/profile/profile').then(
                                (m) => m.Profile
                            ),
                        data: { pageTitle: 'Perfil' },
                    },
                    {
                        // O MOTORISTA voltou: `/v1/support/tickets` (abrir e ler os PROPRIOS
                        // tickets) entrou na lista de permitidos dele no backend. A tela so
                        // faz essas duas chamadas. O guard casa com o item do menu (`roles`
                        // em `sidebar.ts`), que e o que a paridade mede.
                        path: 'suporte',
                        canActivate: [accessGuard(ROUTE_ACCESS.support)],
                        loadComponent: () =>
                            import('./pages/support/support').then(
                                (m) => m.SupportPage,
                            ),
                        data: { pageTitle: 'Suporte' },
                    },
                    {
                        path: 'roadmap',
                        loadComponent: () =>
                            import('./pages/roadmap/roadmap').then(
                                (m) => m.Roadmap
                            ),
                        data: { pageTitle: 'Roadmap' },
                    },
                    {
                        path: 'admin',
                        canActivate: [adminGuard],
                        canActivateChild: [adminGuard],
                        children: [
                            {
                                path: '',
                                pathMatch: 'full',
                                loadComponent: () =>
                                    import('./pages/admin/admin-home').then(
                                        (m) => m.AdminHome
                                    ),
                                data: { pageTitle: 'Administração' },
                            },
                            {
                                path: 'feedback',
                                loadComponent: () =>
                                    import(
                                        './pages/admin/admin-feedback/admin-feedback'
                                    ).then((m) => m.AdminFeedback),
                                data: { pageTitle: 'Moderação de Feedback' },
                            },
                            {
                                path: 'users',
                                loadComponent: () =>
                                    import(
                                        './pages/admin/users/admin-users'
                                    ).then((m) => m.AdminUsers),
                                data: { pageTitle: 'Usuários' },
                            },
                            {
                                path: 'users/:id',
                                loadComponent: () =>
                                    import(
                                        './pages/admin/users/admin-user-detail'
                                    ).then((m) => m.AdminUserDetail),
                                data: { pageTitle: 'Detalhes do usuário' },
                            },
                            {
                                path: 'companies',
                                loadComponent: () =>
                                    import(
                                        './pages/admin/companies/admin-companies'
                                    ).then((m) => m.AdminCompanies),
                                data: { pageTitle: 'Empresas' },
                            },
                            {
                                // A aba "Converter testes" saiu (18/11/2026): as pilulas de segmento
                                // a substituem. O endereco antigo (favoritos) cai na lista ja na
                                // pilula "Teste parado". Antes de 'companies/:id', senao vira um id.
                                path: 'companies/converter-testes',
                                redirectTo: '/admin/companies?segmento=TRIAL_STALLED',
                            },
                            {
                                path: 'companies/:id',
                                loadComponent: () =>
                                    import(
                                        './pages/admin/companies/admin-company-detail'
                                    ).then((m) => m.AdminCompanyDetail),
                                data: { pageTitle: 'Detalhes da empresa' },
                            },
                            {
                                // Programa de parceiros (08/12/2026). Lista e detalhe lazy; as ações
                                // pedem empresa.gerir na tela e o servidor confere de novo.
                                path: 'parceiros',
                                loadComponent: () =>
                                    import('./pages/admin/partners/admin-partners').then(
                                        (m) => m.AdminPartners,
                                    ),
                                data: { pageTitle: 'Parceiros' },
                            },
                            {
                                path: 'parceiros/:id',
                                loadComponent: () =>
                                    import('./pages/admin/partners/admin-partner-detail').then(
                                        (m) => m.AdminPartnerDetailPage,
                                    ),
                                data: { pageTitle: 'Detalhes do parceiro' },
                            },
                            {
                                path: 'blog',
                                loadComponent: () =>
                                    import('./pages/admin/blog/admin-blog-list').then(
                                        (m) => m.AdminBlogList,
                                    ),
                                data: { pageTitle: 'Blog' },
                            },
                            {
                                path: 'blog/novo',
                                loadComponent: () =>
                                    import('./pages/admin/blog/admin-blog-form').then(
                                        (m) => m.AdminBlogForm,
                                    ),
                                data: { pageTitle: 'Novo post' },
                            },
                            {
                                path: 'blog/:id/editar',
                                loadComponent: () =>
                                    import('./pages/admin/blog/admin-blog-form').then(
                                        (m) => m.AdminBlogForm,
                                    ),
                                data: { pageTitle: 'Editar post' },
                            },
                            {
                                // Novidades (avisos de produto): so o Dono; o servidor confere de novo.
                                path: 'novidades',
                                canActivate: [capabilityGuard('novidades.gerir')],
                                loadComponent: () =>
                                    import('./pages/admin/announcements/admin-announcements').then(
                                        (m) => m.AdminAnnouncements,
                                    ),
                                data: { pageTitle: 'Novidades' },
                            },
                            {
                                path: 'suporte',
                                loadComponent: () =>
                                    import('./pages/admin/support/admin-support-list').then(
                                        (m) => m.AdminSupportList,
                                    ),
                                data: { pageTitle: 'Suporte' },
                            },
                            {
                                // Admin v2 P1 lote 2A — so o Dono (admins.gerir); o servidor confere de novo.
                                path: 'admins',
                                canActivate: [capabilityGuard('admins.gerir')],
                                loadComponent: () =>
                                    import('./pages/admin/admins/admin-admins').then(
                                        (m) => m.AdminAdmins,
                                    ),
                                data: { pageTitle: 'Admins e papéis' },
                            },
                            {
                                path: 'auditoria',
                                loadComponent: () =>
                                    import('./pages/admin/audit/admin-audit').then(
                                        (m) => m.AdminAudit,
                                    ),
                                data: { pageTitle: 'Auditoria' },
                            },
                            {
                                path: 'billing',
                                loadComponent: () =>
                                    import('./pages/admin/billing/admin-billing').then(
                                        (m) => m.AdminBilling,
                                    ),
                                data: { pageTitle: 'Assinaturas' },
                            },
                            {
                                // Extras da assinatura que pedem conferência (FEAT-0609): ler pede `ver`;
                                // Adotar / Retirar / Cancelar pedem plataforma.operar (o servidor confere).
                                path: 'extras',
                                loadComponent: () =>
                                    import('./pages/admin/extras/admin-extras').then(
                                        (m) => m.AdminExtras,
                                    ),
                                data: { pageTitle: 'Extras de uso' },
                            },
                            {
                                // NFS-e da assinatura (fase 1, manual); o servidor exige ADMIN.
                                path: 'notas-fiscais',
                                loadComponent: () =>
                                    import(
                                        './pages/admin/service-invoices/admin-service-invoices'
                                    ).then((m) => m.AdminServiceInvoices),
                                data: { pageTitle: 'Notas fiscais' },
                            },
                            {
                                // Lista para quem le; criar e desativar exigem cupom.gerir.
                                path: 'cupons',
                                loadComponent: () =>
                                    import('./pages/admin/coupons/admin-coupons').then(
                                        (m) => m.AdminCoupons,
                                    ),
                                data: { pageTitle: 'Cupons' },
                            },
                            {
                                // Custos da plataforma: le com `ver`; escrever pede custo.gerir (o servidor confere).
                                path: 'custos',
                                loadComponent: () =>
                                    import('./pages/admin/costs/admin-costs').then(
                                        (m) => m.AdminCosts,
                                    ),
                                data: { pageTitle: 'Custos' },
                            },
                            {
                                // Preço da busca de multas + saldo da Direct Data: le com `ver`;
                                // salvar e registrar recarga pedem custo.gerir (o servidor confere).
                                path: 'preco-multas',
                                loadComponent: () =>
                                    import('./pages/admin/fines-pricing/admin-fines-pricing').then(
                                        (m) => m.AdminFinesPricing,
                                    ),
                                data: { pageTitle: 'Preço da busca de multas' },
                            },
                            {
                                // Admin v2 P0 — so leitura ("atrasado e nossa prova").
                                path: 'cobrancas',
                                loadComponent: () =>
                                    import('./pages/admin/charges/admin-charges').then(
                                        (m) => m.AdminCharges,
                                    ),
                                data: { pageTitle: 'Cobranças' },
                            },
                            {
                                path: 'notificacoes',
                                loadComponent: () =>
                                    import('./pages/admin/notifications/admin-notifications').then(
                                        (m) => m.AdminNotifications,
                                    ),
                                data: { pageTitle: 'Notificações' },
                            },
                        ],
                    },
                    {
                        // A casa de cada papel, nao `dashboard` fixo: para o motorista aquele
                        // e um 403 e o `roleGuard` ainda o desviaria — com um aviso de "area
                        // exclusiva" para quem so abriu o app.
                        path: '',
                        redirectTo: () =>
                            homeRouteForRole(inject(SessionService).getCompanyRoleFromToken()),
                        pathMatch: 'full',
                    },
                ],
            },
        ],
    },
    {
        /*
         * ÁREA DO PROPRIETÁRIO DE VEÍCULO (`VEHICLE_OWNER`): só leitura, shell próprio, fora do
         * `AppShell`. Depois da árvore da locadora de propósito: o `''` dela não casa
         * `proprietario` (o cadastro da locadora é `proprietarios`), e os specs que procuram
         * "o shell autenticado" pegam a primeira rota com filhos e `canActivate`.
         *
         * Sem `onboardingGuard`/`billingAccessGuard`: o proprietário não tem onboarding nem
         * assinatura, e `/v1/onboarding` é 403 para ele. Os filhos herdam o guard do pai.
         */
        path: 'proprietario',
        canActivate: [authGuard, ownerAreaGuard],
        loadComponent: () =>
            import('./pages/owner-area/owner-area-shell').then((m) => m.OwnerAreaShell),
        children: [
            {
                path: '',
                loadComponent: () =>
                    import('./pages/owner-area/owner-home').then((m) => m.OwnerHome),
                data: { pageTitle: 'Início' },
            },
            {
                path: 'carros',
                loadComponent: () =>
                    import('./pages/owner-area/owner-cars').then((m) => m.OwnerCars),
                data: { pageTitle: 'Meus carros' },
            },
            {
                path: 'multas',
                loadComponent: () =>
                    import('./pages/owner-area/owner-fines').then((m) => m.OwnerFines),
                data: { pageTitle: 'Multas' },
            },
            {
                path: 'repasses',
                loadComponent: () =>
                    import('./pages/owner-area/owner-payouts').then((m) => m.OwnerPayouts),
                data: { pageTitle: 'Repasses' },
            },
        ],
    },
    {
        // Página pública de status (www.mycarshub.app.br/status). Sem `data.seo` de propósito:
        // falha fechada para noindex, como as demais rotas dinâmicas. Pública e sempre escura
        // (ver `theme-scope.ts`); client-rendered pelo catch-all de `app.routes.server.ts`.
        path: 'status',
        loadComponent: () => import('./pages/status/status-page').then((m) => m.StatusPage),
        data: { pageTitle: 'Status' },
    },
    {
        // Tela de manutenção (handoff "Páginas de sistema"): pública, sem shell. O app
        // também a mostra sozinho quando a API sinaliza manutenção (ver
        // `MaintenanceInterceptor`); esta rota existe para abri-la direto e para o host
        // poder redirecionar para ela.
        path: 'manutencao',
        loadComponent: () =>
            import('./pages/system-maintenance/system-maintenance-page').then((m) => m.SystemMaintenancePage),
        data: { pageTitle: 'Em manutenção' },
    },
    {
        // A empresa tirou a pessoa e não há outra para abrir. Fora do shell, que só receberia 403.
        path: 'acesso-encerrado',
        canActivate: [membershipEndedGuard],
        loadComponent: () =>
            import('./pages/membership-ended/membership-ended').then((m) => m.MembershipEnded),
        data: { pageTitle: 'Acesso encerrado' },
    },
    {
        // Catch-all. NÃO redireciona: `redirectTo: 'login'` transformava toda URL
        // inexistente num soft-404 servido a partir de um caminho que o robots.txt
        // bloqueia. Renderiza uma página "não encontrada" de verdade.
        //
        // Sem `data.seo` DE PROPÓSITO: o `SeoService` falha-fechado e emite
        // `noindex, nofollow` sem canonical — o sinal certo para uma URL inválida.
        // O status HTTP continua 200 (build estático, sem servidor); ver `pages/not-found`.
        path: '**',
        loadComponent: () => import('./pages/not-found/not-found').then((m) => m.NotFound),
        data: { pageTitle: 'Página não encontrada' },
    },
];

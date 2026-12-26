import { RENTAL_INVOICES_FEATURE } from '../../services/features-session';
import { ROUTE_ACCESS, RouteAccess } from '../../services/route-access';
import type { IconName } from '../core/icon/icon-set';
import { TOUR_ANCHORS } from '../tour/tour.types';
import { DRIVER_NAV, DriverNavEntry, DriverNavIcon, DriverNavRoutes } from './driver-nav';
import {
  ICON_ADJUSTMENTS,
  ICON_ADMIN,
  ICON_ALERTS,
  ICON_BILLING,
  ICON_COMPANY,
  ICON_DASHBOARD,
  ICON_DRIVERS,
  ICON_EARNINGS,
  ICON_EXPENSES,
  ICON_FINANCING,
  ICON_FINES,
  ICON_INCIDENTS,
  ICON_INSPECTION,
  ICON_INVOICES,
  ICON_INSURANCE,
  ICON_INTEGRATIONS,
  ICON_IPVA,
  ICON_MAINT,
  ICON_MEMBERS,
  ICON_NEWS,
  ICON_NOTES,
  ICON_OWNERS,
  ICON_PROFILE,
  ICON_RENTALS,
  ICON_REPORTS,
  ICON_ROADMAP,
  ICON_SETTINGS,
  ICON_SUPPORT,
  ICON_VEHICLES,
  ICON_WALLET,
} from './nav-icons';

export interface NavItem {
  route?: string;
  label: string;
  icon: string;
  /** O mesmo desenho no jogo de ícones do app (`app-icon`), usado no visual novo. */
  glyph?: IconName;
  /** Quem abre a página: a MESMA declaração do guard da rota. Sem ela, o item é de todos. */
  access?: RouteAccess;
  requiresPlatformAdmin?: boolean;
  /** Chave de `features` que libera o item. Só aparece com ela E com o visual novo. */
  feature?: string;
  pinBottom?: boolean;
  children?: NavItem[];
  exactMatch?: boolean;
  /**
   * Âncora do tour guiado, emitida como `data-tour` no template. Só os itens que
   * algum passo destaca precisam de uma — ver `components/tour/tour.types.ts`.
   * Deliberadamente um atributo próprio, e não `aria-label`: o rótulo é copy e
   * muda; a âncora é contrato.
   */
  tourKey?: string;
  /** Grupo que nasce aberto antes de qualquer clique (menu do motorista: Financeiro). */
  defaultOpen?: boolean;
  /** Contador ao lado do rótulo. `news` = quantas novidades não lidas (some em zero). */
  badge?: 'news';
  /**
   * Outras rotas que acendem o item. Novidades acende também em `/roadmap`: o Roadmap virou
   * uma aba dentro de Novidades (menu novo, 13/11), com a URL de sempre.
   */
  activeAlso?: readonly string[];
  /**
   * O item só aparece quando NÃO aparece o item desta rota. O Roadmap é aba de Novidades para
   * quem lê Novidades; quem não lê (sem papel de empresa) continua tendo a linha Roadmap.
   */
  fallbackFor?: string;
  /**
   * Item da CONTA (Perfil, Suporte): mora no menu de três pontos do bloco do usuário, no pé
   * (rodapé V2 do canvas), e não como linha. Só vale com `pinBottom`.
   */
  account?: boolean;
  /**
   * Lugar PRINCIPAL: aparece na barra de baixo do celular (`core/dock`), com este nome curto. Num
   * grupo, o toque abre a primeira página dele que a pessoa pode ver. Filho com lugar próprio
   * (Multas) aparece logo depois do grupo, e na página dele só ele acende.
   */
  dock?: string;
  /**
   * O que se cria nesta página: vira o botão redondo laranja da barra de baixo. Só existe para quem
   * vê o item E abre a rota de criar (`create.access`, a mesma do guard dela).
   */
  create?: NavCreate;
}

export interface NavCreate {
  readonly route: string;
  readonly label: string;
  /** Sem ela (menu da administração), cria quem vê o item. */
  readonly access?: RouteAccess;
}

/** Filho único de um grupo: sobe para o primeiro nível e leva o lugar dele na barra de baixo. */
export function promoted(child: NavItem, groupDock: string | undefined): NavItem {
  return groupDock ? { ...child, dock: child.dock ?? child.label } : child;
}

const DRIVER_ICONS: Record<DriverNavIcon, readonly [svg: string, glyph: IconName]> = {
  dashboard: [ICON_DASHBOARD, 'home'],
  finance: [ICON_FINANCING, 'wallet'],
  earnings: [ICON_EARNINGS, 'money'],
  costs: [ICON_BILLING, 'wallet'],
  goals: [ICON_REPORTS, 'target'],
  vehicle: [ICON_VEHICLES, 'car'],
  rental: [ICON_RENTALS, 'key'],
  inspection: [ICON_INSPECTION, 'camera'],
  fines: [ICON_FINES, 'alert'],
  alerts: [ICON_ALERTS, 'bell'],
  roadmap: [ICON_ROADMAP, 'rocket'],
  news: [ICON_NEWS, 'news'],
  settings: [ICON_SETTINGS, 'gear'],
  support: [ICON_SUPPORT, 'phone'],
  profile: [ICON_PROFILE, 'user'],
};

/**
 * Menu do MOTORISTA (`driver-nav.ts`) traduzido para `NavItem`. Item sem URL some, grupo sem
 * filho some, e grupo com UM filho vira item — a mesma regra que `allowedItems` aplica aos
 * outros papéis, para o motorista nunca ver um grupo de um item só.
 */
export function buildDriverNavItems(routes: DriverNavRoutes): NavItem[] {
  const toItem = (entry: DriverNavEntry): NavItem | null => {
    const [icon, glyph] = DRIVER_ICONS[entry.icon];
    if (entry.children) {
      const children = entry.children
        .map(toItem)
        .filter((c): c is NavItem => c !== null);
      if (children.length === 0) return null;
      if (children.length === 1) return promoted(children[0], entry.dock);
      return {
        label: entry.label,
        icon,
        glyph,
        children,
        defaultOpen: entry.defaultOpen,
        dock: entry.dock,
      };
    }
    const route = entry.key ? routes[entry.key] : null;
    if (!route) return null;
    return {
      route,
      label: entry.label,
      icon,
      glyph,
      dock: entry.dock,
      exactMatch: entry.exactMatch,
      badge: entry.key === 'novidades' ? 'news' : undefined,
      // Roadmap é aba de Novidades também para o motorista (menu novo, 13/11).
      activeAlso: entry.key === 'novidades' && routes.roadmap ? [routes.roadmap] : undefined,
      // Mesmo campo do `NAV_ITEMS`: `navItems`/`bottomNavItems` separam os dois menus igual.
      pinBottom: entry.pinBottom,
      account: entry.account,
    };
  };
  return DRIVER_NAV.map(toItem).filter((i): i is NavItem => i !== null);
}

/*
 * FEAT-0108 — `isAdmin` NÃO isenta do filtro de `access`: os dois predicados são
 * independentes em `allowedItems`. Consequência, e ela é mudança de
 * comportamento numa população que JÁ está em produção: um PLATFORM_ADMIN SEM
 * papel de empresa perde Painel e Alertas do menu, porque ambos passaram a
 * exigir OWNER|MANAGER. É defensável — as duas telas são escopadas por empresa e
 * um admin sem empresa não tem o que ler nelas —, mas não estava escrito em
 * lugar nenhum, então fica escrito aqui. O item `/admin` acima não depende de
 * papel de empresa e continua aparecendo.
 */
export const NAV_ITEMS: NavItem[] = [
  {
    route: '/admin',
    label: 'Administração',
    icon: ICON_ADMIN,
    glyph: 'shield-check',
    requiresPlatformAdmin: true,
  },
  // FEAT-0108 — `/v1/dashboard/**` não está na lista de permitidos do FIX-0360:
  // para um DRIVER esta tela é 403 inteira, medido no backend por
  // `DriverScopeFilterOrderSecurityConfigTest` (GET /v1/dashboard/summary
  // responde 403 a um token de motorista). Sem `access` ela era o primeiro item
  // do menu dele e a landing pós-login.
  {
    route: '/dashboard',
    label: 'Dashboard',
    icon: ICON_DASHBOARD,
    glyph: 'home',
    dock: 'Início',
    create: { route: '/alugueis/novo', label: 'Novo aluguel', access: ROUTE_ACCESS.rentalForm },
    access: ROUTE_ACCESS.dashboard,
    tourKey: TOUR_ANCHORS.dashboard,
  },
  // A CASA DO MOTORISTA. `/dashboard` (acima) é da frota e 403 para ele; este é o painel
  // PRÓPRIO dele, onde registra e acompanha ganhos e custos. Só DRIVER: o caderno é do
  // motorista e o backend recusa os outros papéis. `access` é o mesmo do guard da rota
  // `meu-painel` — a paridade em `sidebar-guard-parity.spec.ts` mede a igualdade. Sem
  // `tourKey`: o tour é o da frota e não começa aqui.
  {
    route: '/meu-painel',
    label: 'Painel',
    icon: ICON_DASHBOARD,
    glyph: 'home',
    access: ROUTE_ACCESS.driverPanel,
  },
  {
    // FEAT-0108 — DRIVER entra aqui: `/v1/rentals` e os sub-recursos do próprio
    // aluguel são EXATAMENTE o que o FIX-0360 libera para ele. Era o único item
    // do menu que servia ao motorista e o único que estava escondido dele.
    route: '/alugueis',
    label: 'Aluguéis',
    icon: ICON_RENTALS,
    glyph: 'key',
    dock: 'Aluguéis',
    create: { route: '/alugueis/novo', label: 'Novo aluguel', access: ROUTE_ACCESS.rentalForm },
    access: ROUTE_ACCESS.rentals,
    tourKey: TOUR_ANCHORS.rentals,
  },
  {
    route: '/anotacoes',
    label: 'Anotações',
    icon: ICON_NOTES,
    glyph: 'note',
    access: ROUTE_ACCESS.notes,
  },
  /*
   * MENU NOVO (canvas "Menu novo", 13/11, aprovado pelo dono): Frota só com o que é do carro
   * no dia a dia; o dinheiro (Gastos, Ajustes, Relatórios e os três custos fixos do carro) no
   * grupo Financeiro; Alertas saiu do menu (Vencimentos, no sino); Roadmap virou aba de
   * Novidades; Novidades no pé; Suporte e Perfil no menu de três pontos do bloco do usuário.
   * Nenhuma URL mudou, só o menu. O `access` de cada item é o do guard da rota: a paridade
   * com os guards é `sidebar-guard-parity.spec.ts`, e o que cada papel vê é `sidebar-roles.spec.ts`.
   */
  {
    label: 'Frota',
    icon: ICON_VEHICLES,
    glyph: 'car',
    dock: 'Frota',
    tourKey: TOUR_ANCHORS.fleetGroup,
    children: [
      {
        route: '/veiculos',
        label: 'Veículos',
        icon: ICON_VEHICLES,
        glyph: 'car',
        create: { route: '/veiculos/novo', label: 'Novo veículo', access: ROUTE_ACCESS.vehicleForm },
        access: ROUTE_ACCESS.vehicles,
        tourKey: TOUR_ANCHORS.vehicles,
      },
      // Proprietários (canvas de 11/12): donos dos carros administrados e o repasse do mês.
      {
        route: '/proprietarios',
        label: 'Proprietários',
        icon: ICON_OWNERS,
        glyph: 'users',
        create: {
          route: '/proprietarios/novo',
          label: 'Novo proprietário',
          access: ROUTE_ACCESS.ownerForm,
        },
        access: ROUTE_ACCESS.owners,
      },
      {
        route: '/manutencoes',
        label: 'Manutenções',
        icon: ICON_MAINT,
        glyph: 'wrench',
        create: {
          route: '/manutencoes/novo',
          label: 'Nova manutenção',
          access: ROUTE_ACCESS.maintenanceNew,
        },
        access: ROUTE_ACCESS.maintenances,
      },
      // FEAT-0142 — filha de Frota, entre Manutenções e Multas. O MOTORISTA também vê este item
      // (a entrada dele para continuar uma vistoria); como o resto do grupo não é dele,
      // `allowedItems` sobe o item para o primeiro nível em vez de desenhar "Frota" com um filho só.
      {
        route: '/vistorias',
        label: 'Vistorias',
        icon: ICON_INSPECTION,
        glyph: 'camera',
        access: ROUTE_ACCESS.inspections,
      },
      {
        route: '/multas',
        label: 'Multas',
        icon: ICON_FINES,
        glyph: 'alert',
        dock: 'Multas',
        create: { route: '/multas/novo', label: 'Nova multa', access: ROUTE_ACCESS.fineForm },
        access: ROUTE_ACCESS.fines,
      },
      {
        route: '/sinistros',
        label: 'Sinistros',
        icon: ICON_INCIDENTS,
        glyph: 'shield',
        create: {
          route: '/sinistros/novo',
          label: 'Registrar sinistro',
          access: ROUTE_ACCESS.incidentNew,
        },
        access: ROUTE_ACCESS.incidents,
      },
    ],
  },
  {
    route: '/motoristas',
    label: 'Motoristas',
    icon: ICON_DRIVERS,
    glyph: 'user',
    create: { route: '/motoristas/novo', label: 'Novo motorista', access: ROUTE_ACCESS.driverForm },
    access: ROUTE_ACCESS.drivers,
    tourKey: TOUR_ANCHORS.drivers,
  },
  {
    label: 'Financeiro',
    icon: ICON_WALLET,
    glyph: 'wallet',
    tourKey: TOUR_ANCHORS.financeGroup,
    children: [
      // FEAT-0425 — Gastos da locadora.
      {
        route: '/gastos',
        label: 'Gastos',
        icon: ICON_EXPENSES,
        glyph: 'wallet',
        create: { route: '/gastos/novo', label: 'Lançar gasto', access: ROUTE_ACCESS.expenseForm },
        access: ROUTE_ACCESS.expenses,
      },
      // V141 — Ajustes (cobrança avulsa ao motorista).
      {
        route: '/ajustes',
        label: 'Ajustes',
        icon: ICON_ADJUSTMENTS,
        glyph: 'money',
        create: { route: '/ajustes/novo', label: 'Novo ajuste', access: ROUTE_ACCESS.adjustmentForm },
        access: ROUTE_ACCESS.adjustments,
      },
      // Notas do aluguel: `rentalInvoicesGuard` pede o mesmo que `feature`.
      {
        route: '/notas-do-aluguel',
        label: 'Notas do aluguel',
        icon: ICON_INVOICES,
        glyph: 'receipt',
        feature: RENTAL_INVOICES_FEATURE,
        access: ROUTE_ACCESS.rentalInvoices,
      },
      {
        route: '/relatorios',
        label: 'Relatórios',
        icon: ICON_REPORTS,
        glyph: 'trend',
        access: ROUTE_ACCESS.reports,
        tourKey: TOUR_ANCHORS.reports,
      },
      {
        route: '/financiamentos',
        label: 'Financiamentos',
        icon: ICON_FINANCING,
        glyph: 'bank',
        access: ROUTE_ACCESS.expenses,
      },
      {
        route: '/seguros',
        label: 'Seguros',
        icon: ICON_INSURANCE,
        glyph: 'shield',
        access: ROUTE_ACCESS.expenses,
      },
      {
        route: '/ipva',
        label: 'IPVA',
        icon: ICON_IPVA,
        glyph: 'file',
        access: ROUTE_ACCESS.expenses,
      },
    ],
  },
  // Plano e cobrança: só o dono (o gerente é "dono menos billing", FEAT-0228).
  {
    route: '/billing',
    label: 'Assinatura',
    icon: ICON_BILLING,
    glyph: 'card',
    access: ROUTE_ACCESS.billing,
  },
  {
    label: 'Configurações',
    icon: ICON_SETTINGS,
    glyph: 'gear',
    tourKey: TOUR_ANCHORS.settingsGroup,
    children: [
      // FEAT-0228 — esta área é do OWNER e do MANAGER (gerente é dono MENOS billing). A equipe
      // nunca entra: mudaria o próprio acesso.
      {
        route: '/configuracoes',
        label: 'Empresa',
        icon: ICON_COMPANY,
        glyph: 'building',
        access: ROUTE_ACCESS.settings,
        exactMatch: true,
      },
      {
        route: '/configuracoes/integracoes',
        label: 'Integrações',
        icon: ICON_INTEGRATIONS,
        glyph: 'box',
        access: ROUTE_ACCESS.settings,
        tourKey: TOUR_ANCHORS.integrations,
      },
      {
        route: '/configuracoes/contratos',
        label: 'Contratos',
        icon: ICON_COMPANY,
        glyph: 'file',
        access: ROUTE_ACCESS.settings,
        tourKey: TOUR_ANCHORS.contractTemplate,
      },
      // FEAT-0266/0267 — Membros mostra quem tem acesso E quem foi convidado, de todo papel
      // (proprietário incluído); todo convite sai do botão "Convidar pessoa" dentro dela.
      // A antiga página Convites não existe mais: `/configuracoes/convites` redireciona aqui.
      {
        route: '/configuracoes/membros',
        label: 'Membros',
        icon: ICON_MEMBERS,
        glyph: 'users',
        access: ROUTE_ACCESS.settings,
      },
    ],
  },
  // Novidades no pé (rodapé V2): todos os papéis de empresa, como o guard da rota. O
  // Roadmap é a aba ao lado, por isso o item acende também em `/roadmap`.
  {
    route: '/novidades',
    label: 'Novidades',
    icon: ICON_NEWS,
    glyph: 'news',
    access: ROUTE_ACCESS.news,
    badge: 'news',
    pinBottom: true,
    activeAlso: ['/roadmap'],
    tourKey: TOUR_ANCHORS.roadmap,
  },
  // O Roadmap não tem guard de papel. Quem lê Novidades chega a ele pela aba; quem não lê
  // (sessão sem papel de empresa) continua com a linha própria, para não perder a tela.
  {
    route: '/roadmap',
    label: 'Roadmap',
    icon: ICON_ROADMAP,
    glyph: 'trend',
    pinBottom: true,
    fallbackFor: '/novidades',
    tourKey: TOUR_ANCHORS.roadmap,
  },
  // Conta (menu de três pontos do bloco do usuário, na ordem do canvas: Perfil, Suporte, Sair).
  {
    route: '/perfil',
    label: 'Perfil',
    icon: ICON_PROFILE,
    glyph: 'user',
    pinBottom: true,
    account: true,
  },
  // Suporte é de todos os papéis de empresa (o backend libera ao motorista os PRÓPRIOS
  // tickets).
  {
    route: '/suporte',
    label: 'Suporte',
    icon: ICON_SUPPORT,
    glyph: 'phone',
    access: ROUTE_ACCESS.support,
    pinBottom: true,
    account: true,
  },
];

/**
 * Chaves `data-tour` do menu e do sino.
 *
 * Eram os alvos do tour numerado. Desde as dicas por tela (07/12) só `alerts` (o sino) é
 * procurado (`TOUR_TIPS`); as outras continuam emitidas pela barra lateral (`sidebar.html`) e
 * conferidas por `sidebar.spec.ts`, prontas se uma dica voltar a apontar para o menu.
 *
 * NÃO ancore por `aria-label` ou por texto: a primeira troca de copy derrubaria a dica.
 */
export const TOUR_ANCHORS = {
  dashboard: 'dashboard',
  rentals: 'rentals',
  /** Botão do acordeão "Frota" — precisa ser aberto para o item Veículos existir. */
  fleetGroup: 'fleet-group',
  vehicles: 'vehicles',
  drivers: 'drivers',
  /** Botão do acordeão "Financeiro" (menu novo) — precisa ser aberto para Relatórios existir. */
  financeGroup: 'finance-group',
  /** O sino (Vencimentos pelo link "Ver vencimentos"), fora da barra lateral desde o menu novo. */
  alerts: 'alerts',
  reports: 'reports',
  /** A linha Novidades no pé do menu: o Roadmap é uma aba dela desde o menu novo. */
  roadmap: 'roadmap',
  /** Botão do acordeão "Configurações" — mesmo papel de `fleetGroup`. */
  settingsGroup: 'settings-group',
  integrations: 'integrations',
  contractTemplate: 'contract-template',
} as const;

export type TourAnchor = (typeof TOUR_ANCHORS)[keyof typeof TOUR_ANCHORS];

/**
 * O que o botão de ação de uma dica faz.
 *
 * - `route`: abre a tela da ação (ex.: "Criar aluguel" vai a `/alugueis/novo`).
 * - `click`: toca no próprio alvo, quando ele casa com `selector`, ou num elemento DENTRO dele.
 *   É o "Ver detalhes" do carro (o destino depende de qual carro está na tela, e o próprio
 *   cartão já sabe para onde ir) e o "Nova Sugestão" do Roadmap.
 * - `press`: põe o foco e toca num controle da MESMA tela, fora do alvo: o "Ver os passos" do
 *   cartão do nível no Dashboard, que abre a folha dos passos (e a folha devolve o foco a ele).
 * - `scroll`: leva a vista até um bloco da mesma tela (o editor do contrato) e põe o foco nele.
 *   Sem o bloco (ou o controle, em `press`) na tela, a dica sai sem botão de ação em vez de
 *   prometer o que não existe.
 */
export type TipAction =
  | { readonly kind: 'route'; readonly label: string; readonly route: string }
  | { readonly kind: 'click'; readonly label: string; readonly selector: string }
  | { readonly kind: 'press'; readonly label: string; readonly selector: string }
  | { readonly kind: 'scroll'; readonly label: string; readonly selector: string };

/**
 * Onde a dica se prende. A primeira âncora cujo `selector` existe (e, quando há `when`, cujo
 * `when` também existe) vence. `when` serve para esperar a tela terminar de carregar: o
 * "Novo veículo" do cabeçalho existe antes da lista, mas só vale como alvo quando a lista
 * acabou vazia.
 */
export interface TipAnchor {
  readonly selector: string;
  readonly when?: string;
  readonly action: TipAction | null;
}

export type TipId =
  | 'dashboard'
  | 'rentals'
  | 'vehicles'
  | 'drivers'
  | 'reports'
  | 'alerts'
  | 'contract'
  | 'roadmap';

/**
 * Dica contextual (redesenho do onboarding, 07/12, prancha `OnbUnDica`): o tour numerado virou
 * um balão por tela, sem contador, com UM botão de ação e as saídas "Lembrar depois" e
 * "Não mostrar mais".
 */
export interface TourTip {
  readonly id: TipId;
  /** Caminho exato da tela onde a dica aparece (sem query). */
  readonly path: string;
  readonly title: string;
  readonly body: string;
  /** Papéis que veem a dica: os mesmos do passo do tour de onde ela veio. */
  readonly roles: readonly string[];
  readonly anchors: readonly TipAnchor[];
}

/**
 * As dicas, na ordem em que disputam a mesma tela (o Dashboard tem duas: o resumo e o sino).
 *
 * Título e texto são os do tour de antes, sem mudança. A ação de cada uma é a da tabela da
 * prancha 6c ("Onboarding: fluxo revisado"), com a troca que a `OnbUnDica` fez para a frota:
 * com um carro na lista a ação é "Ver detalhes" dele; com a frota vazia, "Cadastrar carro".
 *
 * As âncoras são atributos que as telas JÁ emitem (`data-kpi-grid`, `data-vehicle-card`,
 * `data-expenses-kpis`, `data-tour="alerts"`) ou o link "Novo …" do cabeçalho da lista, para a
 * dica não precisar mexer nas telas. Contrato e Roadmap não tinham nada estável: ganharam um
 * atributo só (`data-contract-current`, `data-roadmap-new`). Trocar um desses atributos sem trocar aqui não quebra
 * nada: a dica daquela tela só deixa de aparecer (ver `TourService`).
 */
export const TOUR_TIPS: readonly TourTip[] = [
  {
    id: 'dashboard',
    path: '/dashboard',
    title: 'Seu resumo do dia',
    body: 'Quanto entrou, quanto ainda falta receber e o que precisa da sua atenção agora.',
    roles: ['OWNER', 'MANAGER'],
    anchors: [
      {
        selector: '[data-kpi-grid]',
        // O mesmo botão "Ver os passos" do cartão do nível: abre a folha dos passos.
        action: { kind: 'press', label: 'Ver os passos', selector: '[data-open-steps]' },
      },
    ],
  },
  {
    id: 'alerts',
    path: '/dashboard',
    title: 'Avisamos antes de vencer',
    body: 'No sino, em Vencimentos: CNH, licenciamento, seguro e financiamento antes do prazo estourar.',
    roles: ['OWNER', 'MANAGER'],
    anchors: [
      {
        selector: `[data-tour="${TOUR_ANCHORS.alerts}"]`,
        action: { kind: 'route', label: 'Ver vencimentos', route: '/alertas' },
      },
    ],
  },
  {
    id: 'rentals',
    path: '/alugueis',
    title: 'Onde o dinheiro começa',
    body: 'Cadastre o aluguel do motorista, defina o valor da diária e acompanhe cada pagamento.',
    roles: ['OWNER', 'MANAGER'],
    anchors: [
      {
        selector: 'a[href="/alugueis/novo"]',
        action: { kind: 'route', label: 'Criar aluguel', route: '/alugueis/novo' },
      },
    ],
  },
  {
    id: 'vehicles',
    path: '/veiculos',
    title: 'Sua frota',
    body: 'Cada carro com documento, manutenção, multa e seguro reunidos no mesmo lugar.',
    roles: ['OWNER', 'MANAGER'],
    anchors: [
      {
        selector: '[data-vehicle-card]',
        action: { kind: 'click', label: 'Ver detalhes', selector: '[data-vehicle-open]' },
      },
      {
        selector: 'a[href="/veiculos/novo"]',
        when: '[data-vehicles-empty]',
        action: { kind: 'route', label: 'Cadastrar carro', route: '/veiculos/novo' },
      },
    ],
  },
  {
    id: 'drivers',
    path: '/motoristas',
    title: 'Quem dirige seus carros',
    body: 'Guarde CNH, contato e histórico de cada motorista sem depender do WhatsApp.',
    roles: ['OWNER', 'MANAGER'],
    anchors: [
      {
        selector: 'a[href="/motoristas/novo"]',
        action: { kind: 'route', label: 'Cadastrar motorista', route: '/motoristas/novo' },
      },
    ],
  },
  {
    // Financeiro não tem tela própria (é um grupo do menu): a dica mora em Gastos, a primeira
    // tela do grupo, presa ao resumo do mês, e a ação leva aos Relatórios.
    id: 'reports',
    path: '/gastos',
    title: 'Feche o mês sem planilha',
    body: 'Em Financeiro, exporte receitas, despesas e o resultado da frota no período que você escolher.',
    roles: ['OWNER'],
    anchors: [
      {
        selector: '[data-expenses-kpis]',
        action: { kind: 'route', label: 'Abrir relatórios', route: '/relatorios' },
      },
    ],
  },
  {
    // Aprovada pelo dono em 07/12. Presa ao cartão "Contrato atual"; a ação leva ao editor
    // logo abaixo (a "esteira", onde o modelo é montado ou trocado).
    id: 'contract',
    path: '/configuracoes/contratos',
    title: 'Contrato pronto',
    body: 'Monte o modelo uma vez e cada novo aluguel já nasce com o contrato gerado.',
    roles: ['OWNER'],
    anchors: [
      {
        selector: '[data-contract-current]',
        action: { kind: 'scroll', label: 'Montar o contrato', selector: '#contract-esteira-title' },
      },
    ],
  },
  {
    // Aprovada pelo dono em 07/12. Na aba Roadmap de Novidades; o texto de antes perdeu o
    // "Em Novidades, na aba Roadmap," porque a dica já mora ali. A ação é o próprio botão de
    // sugerir, com o texto dele.
    id: 'roadmap',
    path: '/roadmap',
    title: 'Peça o que falta',
    body: 'Sugira melhorias e vote nas ideias dos outros — é daí que sai o que construímos.',
    roles: ['OWNER', 'MANAGER'],
    anchors: [
      {
        selector: '[data-roadmap-new]',
        action: { kind: 'click', label: 'Nova Sugestão', selector: '[data-roadmap-new]' },
      },
    ],
  },
];

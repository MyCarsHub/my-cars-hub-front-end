import { describe, expect, it } from 'vitest';
import { TOUR_ANCHORS, TOUR_TIPS } from './tour.types';
import { NAV_ITEMS, NavItem } from '../sidebar/sidebar';

/**
 * Dicas por tela (redesenho do onboarding, 07/12): cada dica mora numa tela do menu e só para
 * os papéis que enxergam aquela tela. Uma dica numa rota que o papel não abre nunca apareceria
 * (o `roleGuard` devolveria antes), e o contrário a mostraria a quem não tem a ação.
 */
describe('dicas × menu', () => {
  const flat = (items: readonly NavItem[]): NavItem[] =>
    items.flatMap((item) => [item, ...flat(item.children ?? [])]);
  const routes = flat(NAV_ITEMS);

  it('cada dica mora numa tela do menu, para papéis que veem essa tela', () => {
    for (const tip of TOUR_TIPS) {
      const item = routes.find((i) => i.route === tip.path);
      expect(item, tip.id).toBeDefined();
      for (const role of tip.roles) expect(item?.access?.roles ?? [role], tip.id).toContain(role);
    }
  });

  it('as telas: Dashboard (resumo e sino), Aluguéis, Frota, Motoristas, Financeiro, Contrato e Roadmap', () => {
    expect(TOUR_TIPS.map((t) => `${t.id}@${t.path}`)).toEqual([
      'dashboard@/dashboard',
      'alerts@/dashboard',
      'rentals@/alugueis',
      'vehicles@/veiculos',
      'drivers@/motoristas',
      'reports@/gastos',
      'contract@/configuracoes/contratos',
      'roadmap@/roadmap',
    ]);
  });

  it('sem dica do Asaas: o lembrete "Quando puder" do checklist cobre a conexão', () => {
    expect(TOUR_TIPS.some((t) => t.path.startsWith('/configuracoes/integracoes'))).toBe(false);
  });

  it('Contrato é só do dono; Roadmap, de dono e gerente (os papéis dos passos de antes)', () => {
    expect(TOUR_TIPS.find((t) => t.id === 'contract')?.roles).toEqual(['OWNER']);
    expect(TOUR_TIPS.find((t) => t.id === 'roadmap')?.roles).toEqual(['OWNER', 'MANAGER']);
  });

  it('nenhuma dica é para o motorista', () => {
    expect(TOUR_TIPS.some((t) => t.roles.includes('DRIVER'))).toBe(false);
  });

  it('a do sino se prende à âncora do sino, que não é item do menu', () => {
    const alerts = TOUR_TIPS.find((t) => t.id === 'alerts')!;
    expect(alerts.anchors[0].selector).toBe(`[data-tour="${TOUR_ANCHORS.alerts}"]`);
    expect(NAV_ITEMS.some((i) => i.tourKey === TOUR_ANCHORS.alerts)).toBe(false);
  });

  it('cada dica tem UMA ação por âncora, e todas têm texto', () => {
    for (const tip of TOUR_TIPS) {
      for (const anchor of tip.anchors) expect(anchor.action?.label, tip.id).toBeTruthy();
    }
  });
});

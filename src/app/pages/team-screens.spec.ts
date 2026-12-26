import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { STAFF_SETS } from '../services/staff-access.testing';
import { PERMISSION_AREAS } from '../services/staff-permissions';
import { LOOKS } from '../services/ui-next.testing';
import { SCREENS, Screen, openScreen } from './team-screens.testing';
import { RENTAL_ROW } from './team-server.testing';

/**
 * Every screen, opened by a person of the team against a server that refuses and hides like the real
 * one. One rule for all of them: what the person may only see offers nothing that writes, and what
 * they may not see leaves no call, no amount and no block behind.
 */

/** Sees every area and changes none, without any of the separate keys. */
const VIEWER = Object.fromEntries(PERMISSION_AREAS.map((area) => [area, 'VIEW']));

/** Changes every area and has none of the separate keys. */
const CHANGER = Object.fromEntries(
  PERMISSION_AREAS.map((area) => [area, area === 'REPORTS' ? 'VIEW' : 'MANAGE']),
);

/** The least an access has: the areas that can be hidden are hidden. */
const NO_MONEY = {
  FINES: 'VIEW',
  VEHICLES: 'VIEW',
  DRIVERS: 'VIEW',
  RENTALS: 'VIEW',
  MAINTENANCE: 'VIEW',
  INSPECTIONS: 'VIEW',
};

/** The screens that open without the money areas. */
const OPEN_WITHOUT_MONEY: readonly Screen[] = [
  '/alugueis',
  '/alugueis/r1',
  '/veiculos',
  '/veiculos/v1',
  '/motoristas',
  '/motoristas/d1',
  '/manutencoes',
  '/manutencoes/m1',
  '/vistorias',
  '/vistorias/p1',
  '/sinistros',
  '/sinistros/s1',
  '/multas',
  '/multas/f1',
];

const WRITES = new RegExp(
  '(^|\\s)(Nov[oa] |Editar|Excluir|Remover|Adicionar|Anexar|Enviar|Cadastrar|Registrar|Lançar|' +
    'Marcar|Desmarcar|Concluir|Cancelar|Renovar|Renegociar|Gerar|Sincronizar|Decidir|Cobrar|' +
    'Recorrer|Suspender|Reativar|Convidar|Aprovar|Recusar|Vender|Iniciar|Mudar|Apagar|Quitar|' +
    'Informar|Buscar|Completar|Criar|Acionar|Em reparo|Perda total|Conferir inventário|Desligar|' +
    'Limite do|Priorizar|Reabrir|Arquivar|Desarquivar)' +
    '|/(novo|editar)(\\?|$)',
);

/** Words of a tab that also name a write. */
const TAB = /^(Em reparo|Perda total|Aprovar) \d+$/;

/** Reads, in the words of a write: a payment link, a search in the list, a step that only opens. */
const READS = [/^Buscar anotações$/, /^Pagar /, /^Ver /, /^Iniciar locação Ativo /];

const writes = (screen: { actions: readonly string[]; menus: readonly (readonly string[])[] }) =>
  [...screen.actions, ...screen.menus.flat()].filter(
    (words) =>
      WRITES.test(words) && !TAB.test(words) && !READS.some((reading) => reading.test(words)),
  );

afterEach(() => {
  TestBed.resetTestingModule();
  sessionStorage.clear();
});

describe.each(LOOKS)('a person of the team, $look', ({ next }) => {
  const all = Object.keys(SCREENS) as Screen[];

  it.each(all)('%s: who only sees has nothing that writes', async (screen) => {
    const page = await openScreen(screen, VIEWER, { newLook: next });
    expect(page.refused).toEqual([]);
    expect(writes(page)).toEqual([]);
    expect(page.menus).not.toContainEqual([]);
    const empty = await openScreen(screen, VIEWER, { newLook: next, empty: true });
    expect(empty.refused).toEqual([]);
    expect(writes(empty)).toEqual([]);
  });

  it.each(all)('%s: who changes without the separate keys neither deletes nor sells', async (screen) => {
    const page = await openScreen(screen, CHANGER, { newLook: next });
    expect(page.refused).toEqual([]);
    const separate = /^(Excluir|Apagar|Vender|Cancelar (aluguel|cobrança)|Renegociar|Buscar multas)/;
    expect([...page.actions, ...page.menus.flat()].filter((it) => separate.test(it))).toEqual([]);
  });

  it.each(all)('%s: no column of actions without an action in it', async (screen) => {
    const { el } = await openScreen(screen, VIEWER, { newLook: next });
    for (const table of el.querySelectorAll('table')) {
      if (table.querySelector('app-actions-menu, td button, td a')) continue;
      expect([...table.querySelectorAll('th')].map((th) => th.textContent?.trim())).not.toContain('Ações');
      const cells = [...table.querySelectorAll('tbody tr')].map((tr) => tr.querySelectorAll('td').length);
      for (const many of cells) expect(many).toBe(table.querySelectorAll('thead th').length);
    }
  });

  it.each(OPEN_WITHOUT_MONEY)('%s: a hidden area leaves nothing behind', async (screen) => {
    const page = await openScreen(screen, NO_MONEY, { newLook: next });
    expect(page.refused).toEqual([]);
    expect(writes(page)).toEqual([]);
    // The amount of a fine belongs to the fine.
    expect(page.money.filter((amount) => !amount.includes('130,16'))).toEqual([]);
    expect(page.text).not.toMatch(/undefined|NaN/);
  });
});

describe('rentals of today, without the column of actions', () => {
  it.each([
    ['who sees the charges reads who waits for the payment', VIEWER, 'Aguardando pagamento'],
    ['who does not see them reads nothing about it', NO_MONEY, ''],
  ])('%s', async (_, person, words) => {
    const waiting = { ...RENTAL_ROW, status: 'RESERVED', automaticCharge: true };
    const change = { '/rentals': { content: [waiting] } };
    const { el } = await openScreen('/alugueis', person, { newLook: false, change });
    const last = el.querySelector('tbody tr td:last-child');
    expect(last?.querySelector('[role=status]')?.textContent?.trim() ?? '').toBe(words);
  });
});

describe('the words of each menu, for the two starting points', () => {
  const menusOf = async (screen: Screen, set: keyof typeof STAFF_SETS, change = {}) =>
    (await openScreen(screen, STAFF_SETS[set], { change })).menus;

  it('rental: each act by its own key', async () => {
    expect((await menusOf('/alugueis/r1', 'Financeiro'))[0]).toEqual(['Nova anotação']);
    expect((await menusOf('/alugueis/r1', 'Administrativo'))[0]).toEqual([
      'Editar',
      'Renovar aluguel',
      'Concluir aluguel',
      'Nova anotação',
    ]);
  });
});

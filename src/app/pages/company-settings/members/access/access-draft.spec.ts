import { describe, expect, it } from 'vitest';

import type { AccessOption } from '../../../../types/staff-access-options.types';
import { AccessDraft } from './access-draft';
import { ACCESS_OPTIONS } from './access-options.testing';
import { accessSentence, actIsOpen, areaLine, countLine, groupsOf, withAct } from './access-set';

const options = ACCESS_OPTIONS.permissions;
const option = (key: string): AccessOption => options.find((o) => o.key === key)!;
const [financeiro, administrativo] = ACCESS_OPTIONS.startingPoints;
const from = (point = financeiro) => new AccessDraft(ACCESS_OPTIONS, point);
const zero = () => new AccessDraft(ACCESS_OPTIONS, null);
const names = (draft: AccessDraft) => draft.changes().map((c) => `${c.name}: ${c.from} > ${c.to}`);

describe('AccessDraft: where it starts', () => {
  it('Financeiro comes marked from the server, with nothing changed', () => {
    const draft = from();
    expect(draft.name()).toBe('Financeiro');
    expect(draft.count()).toEqual({ manage: 5, view: 6, none: 0, total: 11 });
    expect(draft.changes()).toEqual([]);
    expect(draft.given()).toEqual({
      accessName: 'Financeiro',
      permissions: financeiro.permissions,
    });
  });

  it('Administrativo registers and only sees the money', () => {
    const draft = from(administrativo);
    expect(draft.count()).toEqual({ manage: 7, view: 4, none: 0, total: 11 });
    expect(accessSentence(options, draft.set())).toBe(
      'mexe em carros, motoristas, aluguéis e mais 4 áreas e só vê o resto',
    );
  });

  it('from zero, "não vê" is only where it is true, and the name is asked for', () => {
    const draft = zero();
    expect(draft.count()).toEqual({ manage: 0, view: 6, none: 5, total: 11 });
    expect(draft.set()['VEHICLES']).toBe('VIEW');
    expect(draft.set()['CHARGES']).toBe('NONE');
    expect(draft.empty()).toBe(false);
    expect(draft.given()).toBeNull();
    expect(draft.nameMissing()).toBe(true);
    draft.rename('Recepção');
    expect(draft.nameMissing()).toBe(false);
    expect(draft.given()?.accessName).toBe('Recepção');
    expect(draft.changes()).toEqual([]);
  });

  it('every key the server lists is sent, and none it does not know', () => {
    const draft = new AccessDraft(ACCESS_OPTIONS, {
      name: 'Antigo',
      permissions: { CHARGES: 'VIEW', BILLING: 'MANAGE' },
    });
    const sent = draft.given()!.permissions;
    expect(Object.keys(sent).sort()).toEqual(options.map((o) => o.key).sort());
    expect(sent['FINES']).toBe('VIEW');
    expect(sent['NOTES']).toBe('NONE');
  });
});

describe('AccessDraft: what the server refuses is never put together', () => {
  it('an act goes off with its area, and does not come back by itself', () => {
    const draft = from();
    draft.choose(option('CHARGES'), 'VIEW');
    expect(draft.set()['CHARGE_DISCOUNT_CANCEL']).toBe('NONE');
    expect(draft.set()['CHARGE_RETRY']).toBe('NONE');
    expect(names(draft)).toEqual(['Cobranças e caução: pode mexer > só vê']);
    draft.choose(option('CHARGES'), 'MANAGE');
    expect(names(draft)).toEqual([
      'Dar desconto e cancelar cobrança: ligado > desligado',
      'Cobrar de novo e conferir no Asaas: ligado > desligado',
    ]);
  });

  it('an act of an area that is not at "pode mexer" cannot be turned on', () => {
    const draft = from();
    const sell = option('VEHICLE_SELL');
    expect(actIsOpen(options, draft.set(), sell)).toBe(false);
    draft.toggle(sell, true);
    expect(draft.set()['VEHICLE_SELL']).toBe('NONE');
    draft.choose(option('VEHICLES'), 'MANAGE');
    draft.toggle(sell, true);
    expect(draft.set()['VEHICLE_SELL']).toBe('ON');
  });

  it('what a level needs to see goes up with it, and it is told', () => {
    const draft = zero();
    draft.choose(option('REPORTS'), 'VIEW');
    expect(draft.set()['CHARGES']).toBe('VIEW');
    expect(draft.set()['EXPENSES']).toBe('VIEW');
    expect(draft.along()).toBe(
      'Mudou junto: Cobranças e caução e Gastos, IPVA, seguro e financiamento.',
    );
    draft.toggle(option('RECORD_DELETE'), false);
    expect(draft.along()).toBe('');
  });

  it('what no longer sees what it needs comes down, as far as it has to', () => {
    const draft = from(administrativo);
    draft.choose(option('CHARGES'), 'NONE');
    expect(draft.set()['RENTALS']).toBe('VIEW');
    expect(draft.set()['PAYOUTS']).toBe('NONE');
    expect(draft.set()['REPORTS']).toBe('NONE');
    expect(draft.set()['VEHICLES']).toBe('MANAGE');
  });

  it('deleting records needs one area to change', () => {
    const draft = zero();
    const remove = option('RECORD_DELETE');
    expect(withAct(options, draft.set(), remove, true)['RECORD_DELETE']).toBe('NONE');
    draft.choose(option('NOTES'), 'MANAGE');
    draft.toggle(remove, true);
    expect(draft.set()['RECORD_DELETE']).toBe('ON');
    draft.choose(option('NOTES'), 'VIEW');
    expect(draft.set()['RECORD_DELETE']).toBe('NONE');
  });
});

describe('AccessDraft: the words', () => {
  it('counts the name as a change, and undo brings everything back', () => {
    const draft = from();
    draft.rename('Caixa');
    draft.choose(option('RENTALS'), 'MANAGE');
    expect(names(draft)).toEqual([
      'Nome do acesso: Financeiro > Caixa',
      'Aluguéis: só vê > pode mexer',
    ]);
    expect(draft.changesLabel()).toBe('2 mudanças');
    draft.undo();
    expect(draft.changes()).toEqual([]);
    expect(draft.name()).toBe('Financeiro');
  });

  it('an area says what is left out of "pode mexer"', () => {
    const draft = from();
    draft.choose(option('RENTALS'), 'MANAGE');
    expect(areaLine(options, draft.set(), option('RENTALS'))).toBe('Pode mexer, menos cancelar');
    expect(areaLine(options, draft.set(), option('CHARGES'))).toBe('Pode mexer');
    expect(areaLine(options, draft.set(), option('VEHICLES'))).toBe('Só vê');
  });

  it.each([
    [{ manage: 3, view: 1, none: 0, total: 4 }, 'Mexe em 3, só vê 1'],
    [{ manage: 0, view: 1, none: 3, total: 4 }, 'Só vê 1, não vê 3'],
    [{ manage: 0, view: 0, none: 4, total: 4 }, 'Não vê nada'],
    [{ manage: 4, view: 0, none: 0, total: 4 }, 'Pode mexer em tudo'],
  ])('the line of a group: %o', (count, line) => expect(countLine(count)).toBe(line));

  it('the invite tells the access in one sentence', () => {
    expect(accessSentence(options, financeiro.permissions)).toBe(
      'mexe em cobranças, gastos, repasses, multas e anotações e só vê o resto',
    );
  });

  // The same words as the invite e-mail (`InviteArrival` in the back end).
  it('with nothing to manage, the sentence says what is seen', () => {
    // The server always shows six of today's areas; with fewer, the options would be others.
    const seeing = (...keys: string[]) => {
      const few = options.filter(({ key }) => keys.includes(key) || key === 'CHARGES');
      return accessSentence(few, Object.fromEntries(keys.map((key) => [key, 'VIEW'] as const)));
    };
    const every = Object.fromEntries(options.map(({ key }) => [key, 'VIEW'] as const));
    expect(accessSentence(options, every)).toBe('vê tudo e não mexe em nada');
    expect(accessSentence(options, zero().set())).toBe(
      'só vê carros, motoristas, aluguéis e mais 3 áreas',
    );
    expect(seeing('VEHICLES', 'DRIVERS', 'RENTALS', 'FINES')).toBe(
      'só vê carros, motoristas, aluguéis e multas',
    );
    expect(seeing('FINES')).toBe('só vê multas');
    expect(seeing()).toBe('');
  });

  it('a key the front has never seen is shown, by the name the server gives', () => {
    const extra: AccessOption = { ...option('NOTES'), key: 'TOLLS', name: 'Pedágios' };
    const [, daily] = groupsOf([extra, ...options]);
    expect(daily.title).toBe('Dia a dia');
    expect(daily.areas.at(-1)?.name).toBe('Pedágios');
  });
});

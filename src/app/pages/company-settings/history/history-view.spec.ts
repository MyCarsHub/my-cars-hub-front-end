import { describe, expect, it } from 'vitest';

import { HistoryFilters, isGoodRange, rangeWords } from './history-filters';
import {
  changeView,
  dayHeading,
  entryIcon,
  historyKpis,
  historyRow,
  recordLink,
} from './history-view';
import { EMPTY, ENTRIES, RENTAL, entry, page } from './history.testing';

const TODAY = '2026-12-22';
const row = (i: number) => historyRow(ENTRIES[i], i, TODAY);

describe('history, one act in words', () => {
  it('a person: two names, the act, the access of that moment and the time', () => {
    expect(row(0)).toMatchObject({
      title: 'Ana Paula deu baixa',
      line: 'Financeiro, às 10h14',
      day: 'Hoje, 22 de dezembro',
      icon: 'money',
      money: true,
    });
  });

  it('a name with a link word does not stop in it', () => {
    const who = { ...entry().who, name: 'João da Silva Exemplo' };
    expect(historyRow(entry({ who }), 0, TODAY).name).toBe('João da Silva');
  });

  it('support and the system keep the name the server gives', () => {
    expect(row(2)).toMatchObject({
      title: 'Suporte MyCarsHub mudou o motorista',
      line: 'Às 16h00',
      day: 'Ontem, 21 de dezembro',
      money: false,
    });
    expect(row(3)).toMatchObject({ title: 'Conectou o Asaas', line: 'Automático, às 06h00' });
  });

  it('the day is the one of Sao Paulo, and the year shows only when it is another', () => {
    const late = historyRow(entry({ occurredAt: '2026-12-22T01:30:00Z' }), 0, TODAY);
    expect(late.day).toBe('Ontem, 21 de dezembro');
    expect(dayHeading('2025-12-31', TODAY)).toBe('31 de dezembro de 2025');
    expect(dayHeading('2025-12-31', '2026-01-01')).toBe('Ontem, 31 de dezembro de 2025');
  });

  it('a change never invents a value that did not come', () => {
    const base = { label: 'CPF', from: null, to: null, hidden: false };
    expect(changeView({ ...base, hidden: true, from: 'x' }).words).toBe('CPF: alterado');
    expect(changeView({ ...base, to: '12' }).words).toBe('CPF: 12');
    expect(changeView({ ...base, from: '12' }).words).toBe('CPF: era 12');
    expect(changeView({ ...base, from: '1', to: '2' }, 2)).toMatchObject({
      words: 'De 1 para 2',
      more: ' e mais 2',
    });
    expect(row(2).change).toMatchObject({ words: 'CPF: alterado', from: null, more: ' e mais 1' });
  });

  it('the picture says the act before the record', () => {
    const icon = (over: Parameters<typeof entry>[0]) => entryIcon(entry(over));
    expect(icon({ type: 'DELETION' })).toBe('trash');
    expect(icon({ action: 'Desfez a baixa' })).toBe('undo');
    expect(icon({ action: 'Deu desconto' })).toBe('tag');
    expect(icon({ type: 'RECORD', action: 'Enviou um documento do carro' })).toBe('file');
    expect(icon({ type: 'RECORD', action: 'Mudou os dados da empresa', record: null })).toBe(
      'building',
    );
  });

  it('opens the record, and never one that is gone', () => {
    expect(recordLink(entry().record)).toEqual({
      link: ['/alugueis', RENTAL],
      words: 'Abrir a cobrança',
    });
    const of = (type: 'VEHICLE' | 'MEMBER' | 'NOTE', id: string | null) =>
      recordLink({ type, id, rentalId: null, label: null })?.link;
    expect(of('VEHICLE', 'v1')).toEqual(['/veiculos', 'v1']);
    expect(of('MEMBER', 'u1')).toEqual(['/configuracoes/membros']);
    expect(of('NOTE', 'n1')).toEqual(['/anotacoes']);
    expect(of('VEHICLE', null)).toBeUndefined();
    expect(recordLink(null)).toBeNull();
    expect(recordLink({ type: 'CHARGE', id: 'c', rentalId: null, label: null })).toBeNull();
  });

  it('the cards tell loading, nothing and support-only months apart', () => {
    const detail = (summary: Parameters<typeof historyKpis>[0]) =>
      historyKpis(summary).map((card) => card.detail);
    expect(historyKpis(null)[0].value).toBeNull();
    expect(detail(page().summary)[0]).toBe('De 3 pessoas');
    expect(detail(page().summary)[1]).toBe('Tudo que mexe em valor');
    expect(detail(EMPTY.summary)).toEqual([
      'Nenhuma ainda',
      'Tudo que mexe em valor',
      'Nada mudou',
      'Nada excluído',
    ]);
    expect(detail({ ...page().summary, people: 0 })[0]).toBe('Suporte ou automático');
  });
});

describe('history, the filters', () => {
  it('the period in few words', () => {
    expect(rangeWords({ from: '2026-12-01', to: '2026-12-22' })).toBe('1 a 22 de dez.');
    expect(rangeWords({ from: '2026-12-22', to: '2026-12-22' })).toBe('22 de dez.');
    expect(rangeWords({ from: '2026-11-15', to: '2026-12-22' })).toBe('15 de nov. a 22 de dez.');
  });

  it('refuses what the server refuses: the future, the wrong order, more than a year', () => {
    const good = (from: string, to: string) => isGoodRange({ from, to }, TODAY);
    expect(good('2025-12-22', TODAY)).toBe(true);
    expect(good('2025-12-21', TODAY)).toBe(false);
    expect(good('2026-12-10', '2026-12-09')).toBe(false);
    expect(good('2026-12-10', '2026-12-23')).toBe(false);
    expect(good('ontem', TODAY)).toBe(false);
  });

  it('a search of one letter is not sent, and a long one is cut', () => {
    const filters = new HistoryFilters();
    expect(filters.search('a')).toBe(false);
    expect(filters.search('x'.repeat(80))).toBe(true);
    expect(filters.request(0, 20).q).toHaveLength(60);
    expect(filters.address()).not.toHaveProperty('q');
  });
});

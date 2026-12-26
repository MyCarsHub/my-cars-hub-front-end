import type { CompanyHistoryPage, HistoryEntry } from '../../../types/company-history.types';

export const ANA = '11111111-2222-4333-8444-555555555555';
export const RENTAL = 'aaaaaaaa-2222-4333-8444-555555555555';

/** Test: an act of Ana, of the finance team, unless `over` says otherwise. */
export const entry = (over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  occurredAt: '2026-12-22T13:14:00Z',
  who: { kind: 'PERSON', personId: ANA, name: 'ANA PAULA EXEMPLO', accessName: 'Financeiro' },
  action: 'Deu baixa',
  type: 'MONEY',
  record: { type: 'CHARGE', id: 'c1', rentalId: RENTAL, label: 'Anderson Exemplo, TST-2C12' },
  amountCents: 60000,
  changes: [],
  ...over,
});

/** One of each kind of the contract. */
export const ENTRIES: readonly HistoryEntry[] = [
  entry(),
  entry({
    occurredAt: '2026-12-22T13:09:00Z',
    action: 'Deu desconto',
    changes: [{ label: 'Valor', from: 'R$ 650,00', to: 'R$ 600,00', hidden: false }],
    amountCents: 5000,
  }),
  entry({
    occurredAt: '2026-12-21T19:00:00Z',
    who: { kind: 'SUPPORT', personId: null, name: 'Suporte MyCarsHub', accessName: null },
    action: 'Mudou o motorista',
    type: 'RECORD',
    record: { type: 'DRIVER', id: null, rentalId: null, label: 'Beatriz Modelo' },
    amountCents: null,
    changes: [
      { label: 'CPF', from: null, to: null, hidden: true },
      { label: 'Telefone', from: null, to: '(11) 90000-0000', hidden: false },
    ],
  }),
  entry({
    occurredAt: '2026-12-20T09:00:00Z',
    who: { kind: 'SYSTEM', personId: null, name: 'Automático', accessName: null },
    action: 'Conectou o Asaas',
    type: 'RECORD',
    record: null,
    amountCents: null,
  }),
];

export const page = (over: Partial<CompanyHistoryPage> = {}): CompanyHistoryPage => ({
  content: ENTRIES,
  page: 0,
  size: 20,
  total: ENTRIES.length,
  from: '2026-12-01',
  to: '2026-12-22',
  historyStartsOn: '2026-12-20',
  summary: { total: 42, people: 3, money: 23, records: 17, deletions: 2 },
  people: [{ personId: ANA, name: 'ANA PAULA EXEMPLO', accessName: 'Financeiro', actions: 34 }],
  ...over,
});

export const EMPTY = page({
  content: [],
  total: 0,
  historyStartsOn: null,
  summary: { total: 0, people: 0, money: 0, records: 0, deletions: 0 },
  people: [],
});

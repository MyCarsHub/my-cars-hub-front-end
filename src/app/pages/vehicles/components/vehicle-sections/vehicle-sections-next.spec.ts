import { describe, expect, it } from 'vitest';

import type { SectionRow, VehicleSection } from './vehicle-sections.model';
import { NextSectionsInput, nextColumns, nextFicha } from './vehicle-sections-next';

/** O visual novo só troca ícone, texto e coluna: nenhuma linha de hoje some. */
describe('nextColumns', () => {
  const row = (key: string, over: Partial<SectionRow> = {}): SectionRow =>
    ({ key, title: key, sub: 'texto', value: null, chip: null, link: null, ...over }) as SectionRow;
  const sections: readonly VehicleSection[] = [
    { name: 'Operação', rows: [row('rental', { sub: 'Nenhum · Em manutenção' })] },
    { name: 'Dinheiro', rows: [row('revenue', { value: 'R$ 10,00' })] },
    {
      name: 'Documentos e obrigações',
      rows: [
        row('fines', {
          sub: '1 em aberto · R$ 130,16',
          chip: { label: 'Em aberto', tone: 'orange' },
        }),
      ],
    },
    { name: 'Manutenção', rows: [row('next-maintenance', { sub: '26/12/2026' })] },
    { name: 'Proprietário', rows: [row('owner', { sub: 'Da minha empresa' })] },
  ] as unknown as readonly VehicleSection[];
  const input = (over: Partial<NextSectionsInput> = {}): NextSectionsInput =>
    ({
      summary: {},
      summaryRead: 'loading',
      rentalRead: 'ready',
      pendencias: [],
      ...over,
    }) as unknown as NextSectionsInput;
  const find = (key: string, over: Partial<NextSectionsInput> = {}) =>
    nextColumns(sections, input(over))
      .flat()
      .flatMap((s) => s.rows)
      .find((r) => r.key === key)!;

  it('mesmas linhas, em duas colunas', () => {
    const [left, right] = nextColumns(sections, input());
    expect(left.map((s) => s.name)).toEqual(['Operação', 'Dinheiro', 'Manutenção']);
    expect(right.map((s) => s.name)).toEqual(['Documentos e obrigações', 'Proprietário']);
  });

  it('aluguel que não foi lido não vira "Nenhum"', () => {
    expect(find('rental', { rentalRead: 'failed' }).sub).toBe('Não foi possível ler agora');
    expect(find('rental', { rentalRead: 'loading' }).sub).toBe('Carregando');
  });

  it('separa com vírgula, e a situação segue em minúscula', () => {
    expect(find('rental').sub).toBe('Nenhum, em manutenção');
    expect(find('fines').sub).toBe('1 em aberto, R$\u00a0130,16');
    expect(find('owner').sub).toBe('O carro é da minha empresa');
  });

  it('multa só lê "Vencida" quando há uma pendência de multa atrasada', () => {
    expect(find('fines').chip).toEqual({ label: 'Em aberto', tone: 'amber' });
    const late = [
      { type: 'FINE', urgency: 'OVERDUE' },
    ] as unknown as NextSectionsInput['pendencias'];
    expect(find('fines', { pendencias: late }).chip).toEqual({ label: 'Vencida', tone: 'red' });
  });

  it('a próxima manutenção ganha o km da pendência da mesma data, e só dela', () => {
    const plan = (dueDate: string) =>
      [
        { type: 'MAINTENANCE', dueDate, dueHodometer: 52_000 },
      ] as unknown as NextSectionsInput['pendencias'];
    expect(find('next-maintenance', { pendencias: plan('2026-12-26') }).sub).toBe(
      '26/12/2026 ou 52.000 km',
    );
    expect(find('next-maintenance', { pendencias: plan('2027-02-01') }).sub).toBe('26/12/2026');
  });

  it('sem o resumo, as linhas dele não fingem estar vazias', () => {
    const failed = find('revenue', { summary: null, summaryRead: 'failed' });
    expect([failed.sub, failed.value]).toEqual(['Não foi possível ler agora', null]);
    expect(find('fines', { summary: null }).sub).toBe('Carregando');
  });
});

describe('nextFicha', () => {
  const rows = [
    { name: 'Chassi', value: '—', link: null },
    { name: 'Placa', value: 'TST-0A10 · SP', link: null },
  ];

  it('chassi que falta vira "Informar"; no vendido continua o traço', () => {
    const edit = ['/veiculos', 'v', 'editar'];
    expect(nextFicha(rows, edit)[0]).toEqual({ name: 'Chassi', value: 'Informar', link: edit });
    expect(nextFicha(rows, null)[0].value).toBe('—');
    expect(nextFicha(rows, edit)[1].value).toBe('TST-0A10, SP');
  });

  it('o valor da compra não se separa do "R$"', () => {
    const buy = [{ name: 'Compra', value: '08/08/2025 · R$ 62.000,00', link: null }];
    expect(nextFicha(buy, null)[0].value).toBe('08/08/2025, R$\u00a062.000,00');
  });
});

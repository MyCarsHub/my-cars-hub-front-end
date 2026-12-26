import { describe, expect, it } from 'vitest';
import type { GerenciaSummary } from '../../../../types/gerencia-summary.types';
import type { Vehicle } from '../../../../types/vehicle.types';
import type { VehicleHero } from '../../vehicle-page.model';
import {
  SectionRow,
  SectionsInput,
  VehicleSection,
  vehicleFicha,
  vehicleSections,
} from './vehicle-sections.model';

/** FEAT-0700: cada linha do inventário de 19/12 tem casa nas seções abaixo do herói. */
describe('vehicleSections (VdCel/VdDesk, 19/12)', () => {
  const vehicle: Vehicle = {
    id: 'veh-1',
    companyId: 'co-1',
    plate: 'RTA4B21',
    plateUf: 'SP',
    type: 'CAR',
    brand: 'Fiat',
    model: 'Argo',
    yearManufacture: 2023,
    yearModel: 2024,
    chassis: '9BD358A1NPYL12345',
    hodometer: 48_210,
    licensingExpiration: '2026-11-05',
    renavam: '01234567890',
    color: 'Prata',
    purchaseDate: '2026-01-10',
    purchasePrice: 7_200_000,
    ipvaAmount: 216_000,
    ipvaDueDate: '2026-11-10',
    ipvaStatus: 'PENDING',
    ipvaExpired: false,
    status: 'AVAILABLE',
    fuel: null,
    activeFinancing: null,
    sale: null,
    createdDate: '2026-03-02',
    modifyDate: '2026-10-12',
  };

  const summary = (finance: Partial<GerenciaSummary['finance']> = {}): GerenciaSummary =>
    ({
      fines: { openCount: 2, openAmountCents: 42_300 },
      maintenances: { openCount: 1, nextServiceDate: '2027-01-15' },
      dates: { nextMaintenanceDate: null },
      finance: {
        financed: true,
        purchasePriceMissing: false,
        financingDataIncomplete: false,
        financingPayoffUnknown: false,
        totalRentalRevenueCents: 100_000,
        totalRentalReceivedCents: 62_000,
        resultReceivedCents: -10,
        ...finance,
      },
    }) as unknown as GerenciaSummary;

  const sale = {
    id: 's',
    buyerName: 'M',
    saleDate: '2026-08-20',
    saleValueCents: 1,
    createdDate: '2026-08-20',
  };

  const input = (over: Partial<SectionsInput> = {}): SectionsInput => ({
    vehicle,
    summary: summary(),
    pendencias: [],
    hero: null,
    sold: false,
    ...over,
  });

  const section = (sections: readonly VehicleSection[], name: string): VehicleSection => {
    const found = sections.find((s) => s.name === name);
    if (!found) throw new Error(`seção ${name} ausente`);
    return found;
  };
  const rowOf = (sections: readonly VehicleSection[], key: string): SectionRow | undefined =>
    sections.flatMap((s) => s.rows).find((r) => r.key === key);

  it('carro novo (VdEstados): "Comece por aqui" com Documentos, Retorno e Histórico, sem repetir', () => {
    const fresh = summary({
      totalRentalRevenueCents: 0,
      totalRentalReceivedCents: 0,
      purchasePriceMissing: true,
      financed: false,
    });
    const s = vehicleSections(input({ summary: fresh, hasCrlv: false }));
    expect(s.map((x) => x.name)[0]).toBe('Comece por aqui');
    const start = section(s, 'Comece por aqui').rows;
    expect(start.map((r) => [r.key, r.sub])).toEqual([
      ['documents', 'Envie o CRLV'],
      ['return', 'Informe o valor de compra'],
      ['rentals', 'Nenhum aluguel ainda'],
    ]);
    expect(start[1].value).toBe('Informar');
    const rest = s.slice(1).flatMap((x) => x.rows.map((r) => r.key));
    for (const key of ['documents', 'return', 'rentals']) expect(rest).not.toContain(key);
  });

  it('carro novo com CRLV anexado (ou sem saber): sem "Envie o CRLV"; Documentos fica na seção dele', () => {
    const fresh = summary({ totalRentalRevenueCents: 0, totalRentalReceivedCents: 0 });
    for (const hasCrlv of [true, null]) {
      const s = vehicleSections(input({ summary: fresh, hasCrlv }));
      const start = section(s, 'Comece por aqui').rows.map((r) => r.key);
      expect(start).toEqual(['return', 'rentals']);
      expect(section(s, 'Documentos e obrigações').rows.map((r) => r.key)).toContain('documents');
    }
  });

  it('carro com aluguel, vendido ou sem resumo não mostra "Comece por aqui"', () => {
    expect(vehicleSections(input()).map((x) => x.name)).not.toContain('Comece por aqui');
    const fresh = summary({ totalRentalRevenueCents: 0, totalRentalReceivedCents: 0 });
    expect(vehicleSections(input({ summary: null })).map((x) => x.name)).not.toContain(
      'Comece por aqui',
    );
    expect(
      vehicleSections(input({ summary: fresh, sold: true, vehicle: { ...vehicle, sale } })).map(
        (x) => x.name,
      ),
    ).not.toContain('Comece por aqui');
  });

  it('as cinco seções, na ordem das pranchas', () => {
    expect(vehicleSections(input()).map((s) => s.name)).toEqual([
      'Operação',
      'Dinheiro',
      'Documentos e obrigações',
      'Manutenção',
      'Proprietário',
    ]);
  });

  it('Vistorias, Sinistros, Aluguéis e Despesas levam ?vehicleId= deste carro', () => {
    const s = vehicleSections(input());
    for (const [key, link] of [
      ['inspections', '/vistorias'],
      ['incidents', '/sinistros'],
      ['rentals', '/alugueis'],
      ['expenses', '/gastos'],
    ] as const) {
      expect(rowOf(s, key)?.link).toEqual([link]);
      expect(rowOf(s, key)?.query).toEqual({ vehicleId: 'veh-1' });
    }
  });

  it('carro alugado: "Aluguel atual" abre o aluguel com o motorista', () => {
    const hero = {
      kind: 'rented',
      rentalId: 'r-1',
      driver: 'Carlos Souza',
      stats: [{ label: 'início', value: '02/12' }],
    } as unknown as VehicleHero;
    const r = rowOf(vehicleSections(input({ hero })), 'rental');
    expect(r?.link).toEqual(['/alugueis', 'r-1']);
    expect(r?.sub).toBe('Carlos Souza · desde 02/12');
  });

  it('Multas abre a sub-página do carro; Seguro e Manutenções, as listas; com o número do resumo', () => {
    const s = vehicleSections(input());
    expect(rowOf(s, 'fines')?.link).toEqual(['/veiculos', 'veh-1', 'multas']);
    expect(rowOf(s, 'fines')?.sub).toContain('2 em aberto');
    expect(rowOf(s, 'fines')?.chip?.label).toBe('Em aberto');
    expect(rowOf(s, 'insurance')?.link).toEqual(['/veiculos', 'veh-1', 'gerencia', 'seguros']);
    expect(rowOf(s, 'maintenances')?.link).toEqual([
      '/veiculos',
      'veh-1',
      'gerencia',
      'manutencoes',
    ]);
    expect(rowOf(s, 'next-maintenance')?.chip?.label).toBe('Agendada');
  });

  it('Inventário, Documentos, IPVA, Retorno e Receitas abrem as sub-páginas do carro', () => {
    const s = vehicleSections(input());
    expect(rowOf(s, 'inventory')?.link).toEqual(['/veiculos', 'veh-1', 'inventario']);
    expect(rowOf(s, 'documents')?.link).toEqual(['/veiculos', 'veh-1', 'documentos']);
    expect(rowOf(s, 'ipva')?.link).toEqual(['/veiculos', 'veh-1', 'ipva']);
    expect(rowOf(s, 'return')?.link).toEqual(['/veiculos', 'veh-1', 'retorno']);
    expect(rowOf(s, 'revenue')?.link).toEqual(['/veiculos', 'veh-1', 'retorno']);
    expect(rowOf(s, 'ipva')?.query).toBeNull();
  });

  it('Receitas só formata o recebido do backend', () => {
    expect(rowOf(vehicleSections(input()), 'revenue')?.value).toContain('620,00');
  });

  it('sem valor de compra, Retorno do carro vira "Informar" e leva à edição', () => {
    const r = rowOf(
      vehicleSections(input({ summary: summary({ purchasePriceMissing: true }) })),
      'return',
    );
    expect(r?.value).toBe('Informar');
    expect(r?.cta).toBe(true);
    expect(r?.link).toEqual(['/veiculos', 'veh-1', 'editar']);
  });

  it('à vista: Financiamento abre a edição já no bloco do financiamento', () => {
    const r = rowOf(vehicleSections(input({ summary: summary({ financed: false }) })), 'financing');
    expect(r?.link).toEqual(['/veiculos', 'veh-1', 'editar']);
    expect(r?.query).toEqual({ abrir: 'financiamento' });
  });

  it('o caminho do financiamento não some enquanto o resumo carrega ou falha', () => {
    const r = vehicleSections(input({ summary: null })).flatMap((x) => x.rows);
    expect(r.find((x) => x.key === 'financing')?.link).toEqual([
      '/veiculos',
      'veh-1',
      'gerencia',
      'financiamentos',
    ]);
  });

  it('financiado e vendido mantém o caminho do financiamento', () => {
    const r = vehicleSections(input({ vehicle: { ...vehicle, sale }, sold: true }));
    expect(r.flatMap((x) => x.rows).find((x) => x.key === 'financing')?.link).toEqual([
      '/veiculos',
      'veh-1',
      'gerencia',
      'financiamentos',
    ]);
  });

  it('vendido: nada leva à edição travada', () => {
    const sold = { ...vehicle, sale };
    const s = vehicleSections(
      input({
        vehicle: sold,
        sold: true,
        summary: summary({ financed: false, purchasePriceMissing: true }),
      }),
    );
    expect(rowOf(s, 'financing')).toBeUndefined();
    expect(rowOf(s, 'licensing')?.link).toBeNull();
    expect(rowOf(s, 'return')?.value).not.toBe('Informar');
    expect(rowOf(s, 'inventory')?.sub).toBe('Só leitura');
    expect(rowOf(s, 'owner')?.link).toBeNull();
  });

  it('com proprietário: Reembolsos e Repasse fecham Dinheiro; Proprietário só tem o dono', () => {
    const s = vehicleSections(input({ vehicle: { ...vehicle, ownerId: 'own-1' } }));
    const money = section(s, 'Dinheiro').rows.map((r) => [r.key, r.link]);
    expect(money.slice(-2)).toEqual([
      ['reimbursements', ['/veiculos', 'veh-1', 'gerencia', 'reembolsos']],
      ['payout', ['/proprietarios', 'own-1', 'repasse']],
    ]);
    const owner = section(s, 'Proprietário').rows.map((r) => [r.key, r.link]);
    expect(owner).toEqual([['owner', ['/proprietarios', 'own-1']]]);
  });

  it('sem proprietário: sem Reembolsos nem Repasse', () => {
    const s = vehicleSections(input());
    expect(rowOf(s, 'reimbursements')).toBeUndefined();
    expect(rowOf(s, 'payout')).toBeUndefined();
  });

  it('o chip do IPVA lê a pendência; a linha leva à sub-página IPVA', () => {
    const s = vehicleSections(input({ vehicle: { ...vehicle, ipvaStatus: 'PAID' } }));
    expect(rowOf(s, 'ipva')?.chip?.label).toBe('Pago');
    expect(rowOf(s, 'ipva')?.link).toEqual(['/veiculos', 'veh-1', 'ipva']);
  });
});

describe('vehicleFicha', () => {
  const v = {
    id: 'veh-1',
    plate: 'RTA4B21',
    plateUf: 'SP',
    type: 'CAR',
    yearManufacture: 2023,
    yearModel: 2024,
    color: null,
    chassis: 'CH',
    renavam: null,
    purchaseDate: '2026-01-10',
    purchasePrice: 7_200_000,
    createdDate: '2026-03-02',
    modifyDate: null,
  } as unknown as Vehicle;

  it('o que saiu dos grupos Veículo e Documentação, com traço no que falta', () => {
    const rows = vehicleFicha(v, null, false);
    expect(rows.map((r) => r.name)).toEqual([
      'Ano',
      'Cor',
      'Tipo',
      'Placa',
      'Chassi',
      'RENAVAM',
      'Compra',
      'Cadastrado em',
      'Última alteração',
    ]);
    const value = (name: string) => rows.find((r) => r.name === name)?.value;
    expect(value('Cor')).toBe('—');
    expect(value('RENAVAM')).toBe('—');
    expect(value('Placa')).toContain('SP');
    expect(value('Compra')).toContain('72.000,00');
  });

  it('sem valor de compra, "Informar" leva à edição; vendido, não', () => {
    const missing = { finance: { purchasePriceMissing: true } } as unknown as GerenciaSummary;
    expect(vehicleFicha(v, missing, false).find((r) => r.name === 'Compra')?.link).toEqual([
      '/veiculos',
      'veh-1',
      'editar',
    ]);
    expect(vehicleFicha(v, missing, true).find((r) => r.name === 'Compra')?.link).toBeNull();
  });

  describe('o valor da compra, por acesso', () => {
    const buy = (over: Record<string, unknown>) => {
      const car = { ...v, ...over } as unknown as Vehicle;
      return vehicleFicha(car, null, false).find((r) => r.name === 'Compra')?.value;
    };
    /** Quem não vê os gastos: o servidor nem manda o campo. */
    const { purchasePrice: _, ...hidden } = v;
    const hiddenBuy = (purchaseDate: string | null) =>
      vehicleFicha({ ...hidden, purchaseDate } as Vehicle, null, false).find(
        (r) => r.name === 'Compra',
      );

    it('preenchido: data e valor', () => {
      expect(buy({})).toMatch(/^10\/01\/2026 · R\$\s72\.000,00$/);
    });

    it('vazio de verdade: a data, ou o traço, como hoje', () => {
      expect(buy({ purchasePrice: null })).toBe('10/01/2026');
      expect(buy({ purchasePrice: null, purchaseDate: null })).toBe('—');
    });

    it('escondido: a data que a pessoa vê, e sem ela nenhuma linha (nunca o traço)', () => {
      expect(hiddenBuy('2026-01-10')?.value).toBe('10/01/2026');
      expect(hiddenBuy(null)).toBeUndefined();
    });
  });
});

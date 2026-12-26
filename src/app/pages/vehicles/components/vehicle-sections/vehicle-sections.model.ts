import type { StatusChipTone } from '../../../../components/core/status-chip/status-chip';
import type { GerenciaSummary } from '../../../../types/gerencia-summary.types';
import type { Vehicle } from '../../../../types/vehicle.types';
import type { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import { formatPlate } from '../../../../utils/display-format';
import { formatSaleDate } from '../../vehicle-sale-copy';
import {
  IPVA_EXPIRED_CHIP,
  IPVA_STATUS_CHIP,
  TYPE_LABEL,
  VehicleHero,
  brl,
  dayMonth,
  expiredChip,
  moneyHero,
  pendenciaChip,
} from '../../vehicle-page.model';
import type { VehicleIconName } from '../vehicle-icon/vehicle-icon';

export type SectionChip = { readonly label: string; readonly tone: StatusChipTone };

/** Uma linha de seção (VdCel/VdDesk, 19/12): ícone, nome, uma frase, e chip ou valor. */
export interface SectionRow {
  readonly key: string;
  readonly icon: VehicleIconName;
  readonly title: string;
  readonly sub: string;
  readonly chip: SectionChip | null;
  readonly value: string | null;
  /** O valor é um convite ("Informar"): sai na cor de link, não no cinza dos números. */
  readonly cta: boolean;
  /** `null`: linha só de leitura (o destino está travado, como a edição do carro vendido). */
  readonly link: readonly string[] | null;
  readonly query: Readonly<Record<string, string>> | null;
}

export interface VehicleSection {
  readonly name: string;
  readonly rows: readonly SectionRow[];
}

/** Como terminou a leitura do resumo. `denied`: a pessoa não tem acesso a ele, e isso não é falha. */
export type SummaryRead = 'ready' | 'loading' | 'failed' | 'denied';

export interface SectionsInput {
  readonly vehicle: Vehicle;
  /** `null` enquanto o resumo não respondeu ou se falhou: as linhas ficam, sem número. */
  readonly summary: GerenciaSummary | null;
  readonly summaryRead?: SummaryRead;
  readonly pendencias: readonly VehiclePendencia[];
  /** O cartão pintado que a página já monta; `null` enquanto lê os aluguéis. */
  readonly hero: VehicleHero | null;
  readonly sold: boolean;
  /** This access fills in the purchase amount and the financing; without it there is no invitation. */
  readonly pays?: boolean;
  /**
   * O carro tem CRLV anexado? `null` enquanto não se sabe (só é lido para o carro novo):
   * "Envie o CRLV" só aparece quando a falta foi lida, nunca por palpite.
   */
  readonly hasCrlv?: boolean | null;
}

const pendenciaOf = (items: readonly VehiclePendencia[], type: VehiclePendencia['type']) =>
  items.find((p) => p.type === type);

/** Os chips de licenciamento e IPVA LEEM a pendência: a urgência é decidida no backend. */
export function licensingChip(v: Vehicle, items: readonly VehiclePendencia[]): SectionChip | null {
  const p = pendenciaOf(items, 'LICENSING');
  if (p) return pendenciaChip(p);
  return v.licensingExpiration ? expiredChip(v.licensingExpiration) : null;
}

export function ipvaChip(v: Vehicle, items: readonly VehiclePendencia[]): SectionChip | null {
  const p = pendenciaOf(items, 'IPVA');
  if (p) return pendenciaChip(p);
  if (v.ipvaStatus === 'PAID') return IPVA_STATUS_CHIP.PAID;
  const expired = v.ipvaDueDate ? expiredChip(v.ipvaDueDate) : null;
  if (expired) return expired;
  if (v.ipvaExpired) return IPVA_EXPIRED_CHIP;
  return v.ipvaStatus ? IPVA_STATUS_CHIP[v.ipvaStatus] : null;
}

function row(
  key: string,
  icon: VehicleIconName,
  title: string,
  sub: string,
  link: readonly string[] | null,
  extra: Partial<Pick<SectionRow, 'chip' | 'value' | 'cta' | 'query'>> = {},
): SectionRow {
  return {
    key,
    icon,
    title,
    sub,
    link,
    chip: null,
    value: null,
    cta: false,
    query: null,
    ...extra,
  };
}

/** As sub-páginas do carro (`/veiculos/:id/<página>`). */
const subpage = (v: Vehicle, page: string): readonly string[] => ['/veiculos', v.id, page];

function operacao({ vehicle: v, hero, sold }: SectionsInput): VehicleSection {
  const ofCar = { vehicleId: v.id };
  const current =
    hero?.kind === 'rented'
      ? row(
          'rental',
          'key',
          'Aluguel atual',
          `${hero.driver} · desde ${hero.stats[0]?.value ?? '—'}`,
          ['/alugueis', hero.rentalId],
        )
      : row(
          'rental',
          'key',
          'Aluguel atual',
          hero ? `Nenhum · ${hero.label}` : 'Nenhum',
          ['/alugueis'],
          {
            query: ofCar,
          },
        );
  return {
    name: 'Operação',
    rows: [
      current,
      row('rentals', 'clock', 'Histórico de aluguéis', 'Contratos deste carro', ['/alugueis'], {
        query: ofCar,
      }),
      row('inspections', 'inspection', 'Vistorias', 'Fotos e aprovações do carro', ['/vistorias'], {
        query: ofCar,
      }),
      row(
        'inventory',
        'check',
        'Inventário',
        sold ? 'Só leitura' : 'Itens que vão com o carro',
        subpage(v, 'inventario'),
      ),
      row(
        'incidents',
        'alert',
        'Sinistros',
        v.status === 'SINISTRO' ? 'Carro fora da frota' : 'Registros do carro',
        ['/sinistros'],
        {
          query: ofCar,
          chip: v.status === 'SINISTRO' ? { label: 'Aberto', tone: 'red' } : null,
        },
      ),
    ],
  };
}

/** Retorno do carro: sem valor de compra, a linha vira o convite de informar (VdEstados). */
function retorno({ vehicle: v, summary, sold, pays = true }: SectionsInput): SectionRow {
  const f = summary?.finance ?? null;
  if (f?.purchasePriceMissing && !sold && pays) {
    return row(
      'return',
      'tag',
      'Retorno do carro',
      'Informe o valor de compra',
      ['/veiculos', v.id, 'editar'],
      { value: 'Informar', cta: true },
    );
  }
  const money = f ? moneyHero(f) : null;
  const sub = money
    ? `${money.title}${money.ring ? ` · ${money.ring.value} recebido` : ''}`
    : 'Quanto o carro já devolveu';
  return row('return', 'tag', 'Retorno do carro', sub, subpage(v, 'retorno'));
}

function dinheiro(input: SectionsInput): VehicleSection {
  const { vehicle: v, summary, sold, pays = true } = input;
  const f = summary?.finance ?? null;
  const rows: SectionRow[] = [
    retorno(input),
    row('revenue', 'money', 'Receitas', 'Cobranças pagas deste carro', subpage(v, 'retorno'), {
      value: f ? brl(f.totalRentalReceivedCents) : null,
    }),
    row('expenses', 'card', 'Despesas', 'Gastos lançados neste carro', ['/gastos'], {
      query: { vehicleId: v.id },
    }),
  ];
  // A lista de financiamentos não cria nada: quem cadastra é o formulário, que trava no vendido.
  if (f?.financed === false) {
    if (!sold && pays)
      rows.push(
        row(
          'financing',
          'money',
          'Financiamento',
          'Cadastrar financiamento',
          ['/veiculos', v.id, 'editar'],
          {
            query: { abrir: 'financiamento' },
          },
        ),
      );
  } else {
    rows.push(
      row('financing', 'money', 'Financiamento', 'Contrato e parcelas', [
        '/veiculos',
        v.id,
        'gerencia',
        'financiamentos',
      ]),
    );
  }
  if (v.ownerId) {
    rows.push(
      row('reimbursements', 'swap', 'Reembolsos ao proprietário', 'Pedágio e despesas do dono', [
        '/veiculos',
        v.id,
        'gerencia',
        'reembolsos',
      ]),
      row('payout', 'money', 'Repasse ao proprietário', 'Prestação de contas do mês', [
        '/proprietarios',
        v.ownerId,
        'repasse',
      ]),
    );
  }
  return { name: 'Dinheiro', rows };
}

function documentos({ vehicle: v, summary, pendencias }: SectionsInput): VehicleSection {
  const under = (path: string) => ['/veiculos', v.id, 'gerencia', path];
  const ipvaDue = v.ipvaDueDate ? `vence em ${dayMonth(v.ipvaDueDate)}` : null;
  const ipvaAmount = v.ipvaAmount != null ? brl(v.ipvaAmount) : null;
  // Campo que falta no JSON (não nulo): a pessoa da equipe não vê Gastos, e o valor pode existir.
  const ipvaBlank =
    v.ipvaAmount === undefined ? 'Valor e vencimento por ano' : 'Sem valor informado';
  const fines = summary?.fines ?? null;
  const insurance =
    pendenciaOf(pendencias, 'INSURANCE') ?? pendenciaOf(pendencias, 'INSURANCE_INSTALLMENT');
  return {
    name: 'Documentos e obrigações',
    rows: [
      row(
        'documents',
        'document',
        'Documentos',
        'CRLV, foto e outros arquivos',
        subpage(v, 'documentos'),
      ),
      row(
        'ipva',
        'card',
        v.ipvaDueDate ? `IPVA ${v.ipvaDueDate.slice(0, 4)}` : 'IPVA',
        [ipvaAmount, ipvaDue].filter(Boolean).join(', ') || ipvaBlank,
        subpage(v, 'ipva'),
        { chip: ipvaChip(v, pendencias) },
      ),
      row(
        'licensing',
        'calendar',
        'Licenciamento',
        v.licensingExpiration
          ? `Vence em ${formatSaleDate(v.licensingExpiration)}`
          : 'Sem data informada',
        v.sale ? null : ['/veiculos', v.id, 'editar'],
        { chip: licensingChip(v, pendencias) },
      ),
      row(
        'insurance',
        'insurance',
        'Seguro',
        insurance ? insurance.description : 'Apólices do carro',
        under('seguros'),
        { chip: insurance ? pendenciaChip(insurance) : null },
      ),
      row(
        'fines',
        'fine',
        'Multas',
        fines && fines.openCount > 0
          ? `${fines.openCount} em aberto · ${brl(fines.openAmountCents)}`
          : 'Todas as multas do carro',
        subpage(v, 'multas'),
        { chip: fines && fines.openCount > 0 ? { label: 'Em aberto', tone: 'orange' } : null },
      ),
    ],
  };
}

function manutencao({ vehicle: v, summary, summaryRead }: SectionsInput): VehicleSection {
  const list = ['/veiculos', v.id, 'gerencia', 'manutencoes'];
  const next = summary?.maintenances.nextServiceDate ?? summary?.dates.nextMaintenanceDate ?? null;
  const open = summary?.maintenances.openCount ?? null;
  const none = summaryRead === 'denied' ? 'Agenda de manutenção do carro' : 'Nenhuma agendada';
  return {
    name: 'Manutenção',
    rows: [
      row(
        'next-maintenance',
        'wrench',
        'Próxima manutenção',
        next ? formatSaleDate(next) : none,
        list,
        { chip: next ? { label: 'Agendada', tone: 'blue' } : null },
      ),
      row(
        'maintenances',
        'maintenance',
        'Todas as manutenções',
        open ? `${open} em aberto` : 'Serviços registrados',
        list,
      ),
    ],
  };
}

function proprietario({ vehicle: v, sold }: SectionsInput): VehicleSection {
  const doc = v.documentOwnerIsCompany
    ? 'Da minha empresa'
    : (v.ownerDocumentMasked ?? 'Documento não informado');
  if (!v.ownerId) {
    return {
      name: 'Proprietário',
      rows: [
        row(
          'owner',
          'user',
          'Sem proprietário cadastrado',
          doc,
          sold ? null : ['/veiculos', v.id, 'editar'],
        ),
      ],
    };
  }
  return {
    name: 'Proprietário',
    rows: [
      row('owner', 'user', 'Ver proprietário', `Dono do documento · ${doc}`, [
        '/proprietarios',
        v.ownerId,
      ]),
    ],
  };
}

/**
 * Carro novo (VdEstados, "Carro novo, sem nada ainda"): nada contratado nem recebido. Reserva
 * e aluguel em curso já contam no contratado, então não entram aqui. Sem o resumo, não se sabe.
 */
export function isNewVehicle({ summary, sold }: SectionsInput): boolean {
  const f = summary?.finance;
  if (!f || sold) return false;
  return f.totalRentalRevenueCents === 0 && f.totalRentalReceivedCents === 0;
}

/** O que um carro novo resolve primeiro sobe para "Comece por aqui"; o CRLV só se faltar. */
function comecePorAqui(input: SectionsInput): VehicleSection {
  const { vehicle: v, hasCrlv } = input;
  const crlv =
    hasCrlv === false
      ? [row('documents', 'document', 'Documentos', 'Envie o CRLV', subpage(v, 'documentos'))]
      : [];
  return {
    name: 'Comece por aqui',
    rows: [
      ...crlv,
      retorno(input),
      row('rentals', 'clock', 'Histórico de aluguéis', 'Nenhum aluguel ainda', ['/alugueis'], {
        query: { vehicleId: v.id },
      }),
    ],
  };
}

/** As seções abaixo do herói, na ordem das pranchas. Só lê o que a página já carregou. */
export function vehicleSections(input: SectionsInput): readonly VehicleSection[] {
  const sections = [
    operacao(input),
    dinheiro(input),
    documentos(input),
    manutencao(input),
    proprietario(input),
  ];
  if (!isNewVehicle(input)) return sections;
  const start = comecePorAqui(input);
  const moved = start.rows.map((r) => r.key);
  return [
    start,
    ...sections.map((s) => ({ ...s, rows: s.rows.filter((r) => !moved.includes(r.key)) })),
  ];
}

/** Uma linha da "Ficha do veículo"; `link` só quando o dado falta e dá para informar. */
export interface FichaRow {
  readonly name: string;
  readonly value: string;
  readonly link: readonly string[] | null;
}

/**
 * "Ficha do veículo": os dados de cadastro que não cabem na faixa do herói. Valor de compra
 * que falta vira "Informar" (o Resultado depende dele), menos no vendido: a edição trava.
 */
export function vehicleFicha(
  v: Vehicle,
  summary: GerenciaSummary | null,
  sold: boolean,
): readonly FichaRow[] {
  const date = (iso: string | null) => (iso ? formatSaleDate(iso) : null);
  const kv = (name: string, value: string | null): FichaRow => ({
    name,
    value: value || '—',
    link: null,
  });
  const missing = !!summary?.finance.purchasePriceMissing && !sold;
  const purchase = [date(v.purchaseDate), v.purchasePrice != null ? brl(v.purchasePrice) : null]
    .filter(Boolean)
    .join(' · ');
  // The server leaves the amount out for who does not see the expenses: a dash would say "empty".
  const hidden = v.purchasePrice === undefined && !purchase;
  const plate = [formatPlate(v.plate), v.plateUf].filter(Boolean).join(' · ');
  const rows = [
    kv('Ano', `${v.yearManufacture} / ${v.yearModel}`),
    kv('Cor', v.color),
    kv('Tipo', TYPE_LABEL[v.type] ?? null),
    kv('Placa', plate),
    kv('Chassi', v.chassis),
    kv('RENAVAM', v.renavam),
    missing
      ? { name: 'Compra', value: 'Informar', link: ['/veiculos', v.id, 'editar'] }
      : kv('Compra', purchase || null),
    kv('Cadastrado em', date(v.createdDate)),
    kv('Última alteração', date(v.modifyDate)),
  ];
  return hidden && !missing ? rows.filter((row) => row.name !== 'Compra') : rows;
}

import type { IconName } from '../../../../components/core/icon/icon-set';
import type { StatusChipTone } from '../../../../components/core/status-chip/status-chip';
import { formatSaleDate } from '../../vehicle-sale-copy';
import { pendenciaKm } from '../../vehicle-page.model';
import type { FichaRow, SectionRow, SectionsInput, VehicleSection } from './vehicle-sections.model';

/** Uma linha de seção com o ícone do desenho novo. */
export interface NextSectionRow extends SectionRow {
  readonly glyph: IconName;
}

export interface NextSection {
  readonly name: string;
  readonly rows: readonly NextSectionRow[];
}

/** O desenho separa os dados com vírgula, nunca com ponto no meio. */
export const withCommas = (text: string): string => text.replaceAll(' · ', ', ');

/** Atrasado é vermelho no visual novo; o laranja fica para a ação principal. */
export const nextTone = (tone: StatusChipTone): StatusChipTone =>
  tone === 'orange' ? 'red' : tone;

/** O ícone de cada linha, pela chave dela. */
const GLYPH: Readonly<Record<string, IconName>> = {
  rental: 'key',
  rentals: 'clock',
  inspections: 'camera',
  inventory: 'note',
  incidents: 'alert',
  return: 'trend',
  revenue: 'money',
  expenses: 'wallet',
  financing: 'bank',
  reimbursements: 'swap',
  payout: 'money',
  documents: 'file',
  ipva: 'money',
  licensing: 'calendar',
  insurance: 'shield',
  fines: 'alert',
  'next-maintenance': 'wrench',
  maintenances: 'clock',
  owner: 'user',
};

const UNREAD = { failed: 'Não foi possível ler agora', loading: 'Carregando' } as const;

/** As linhas cujo texto de hoje, sem resumo, afirmaria o que a pessoa não pode ver. */
const NO_ACCESS: Readonly<Record<string, string>> = {
  revenue: 'Cobranças pagas',
  'next-maintenance': 'Agenda de manutenção do carro',
};

/** Como terminou a leitura do resumo. `denied`: a pessoa não tem acesso a ele, e isso não é falha. */
export type SummaryRead = 'ready' | 'loading' | 'failed' | 'denied';

export interface NextSectionsInput extends SectionsInput {
  readonly summaryRead: SummaryRead;
  readonly rentalRead: 'ready' | 'loading' | 'failed';
}

/** As linhas cujo texto sai do resumo: sem ele, "Nenhuma agendada" seria um palpite. */
const FROM_SUMMARY: readonly string[] = [
  'return',
  'revenue',
  'fines',
  'next-maintenance',
  'maintenances',
];

function nextRow(r: SectionRow, input: NextSectionsInput): NextSectionRow {
  const row: NextSectionRow = {
    ...r,
    glyph: GLYPH[r.key] ?? 'file',
    sub: withCommas(r.sub),
    chip: r.chip && { ...r.chip, tone: nextTone(r.chip.tone) },
  };
  if (!input.summary && FROM_SUMMARY.includes(r.key)) {
    // Sem acesso, a linha diz o que há atrás dela, como as que não dependem do resumo.
    const sub =
      input.summaryRead === 'denied'
        ? (NO_ACCESS[r.key] ?? row.sub)
        : UNREAD[input.summaryRead === 'failed' ? 'failed' : 'loading'];
    return { ...row, sub, value: null, chip: null };
  }
  switch (r.key) {
    case 'rental':
      // Falhou ou ainda lendo não é "Nenhum"; com o motorista já lido, ele aparece.
      if (input.rentalRead !== 'ready' && input.hero?.kind !== 'rented') {
        return { ...row, sub: UNREAD[input.rentalRead] };
      }
      // "Nenhum, em manutenção": depois da vírgula a situação segue em minúscula.
      return {
        ...row,
        sub: row.sub.replace(/^Nenhum, ./, (start) => start.toLowerCase().replace('n', 'N')),
      };
    case 'revenue':
      return { ...row, sub: 'Cobranças pagas' };
    case 'fines': {
      const late = input.pendencias.some((p) => p.type === 'FINE' && p.urgency === 'OVERDUE');
      if (!row.chip) return row;
      return {
        ...row,
        chip: late ? { label: 'Vencida', tone: 'red' } : { label: 'Em aberto', tone: 'amber' },
      };
    }
    case 'next-maintenance': {
      // O plano também vence por km, e quem sabe disso é a pendência da mesma data.
      const plan = input.pendencias.find(
        (p) =>
          p.type === 'MAINTENANCE' && p.dueDate !== null && formatSaleDate(p.dueDate) === r.sub,
      );
      return plan?.dueHodometer == null
        ? row
        : { ...row, sub: `${row.sub} ou ${pendenciaKm(plan.dueHodometer)}` };
    }
    case 'owner':
      if (row.sub === 'Da minha empresa') return { ...row, sub: 'O carro é da minha empresa' };
      return { ...row, sub: row.sub.replace(', Da minha', ', da minha') };
    default:
      return row;
  }
}

/** Documentos e Proprietário vão para a segunda coluna, com a Ficha e as Anotações. */
const RIGHT: readonly string[] = ['Documentos e obrigações', 'Proprietário'];

/** As mesmas seções e linhas de hoje, nas duas colunas e com os textos do desenho novo. */
export function nextColumns(
  sections: readonly VehicleSection[],
  input: NextSectionsInput,
): readonly [readonly NextSection[], readonly NextSection[]] {
  const all = sections.map((s) => ({ ...s, rows: s.rows.map((r) => nextRow(r, input)) }));
  return [all.filter((s) => !RIGHT.includes(s.name)), all.filter((s) => RIGHT.includes(s.name))];
}

/** Ficha: vírgula no lugar do ponto, e o dado do Detran que falta vira "Informar", não um traço. */
export function nextFicha(rows: readonly FichaRow[], editLink: readonly string[] | null) {
  return rows.map((r): FichaRow => {
    const missing = r.value === '—' && (r.name === 'Chassi' || r.name === 'RENAVAM');
    if (missing && editLink) return { ...r, value: 'Informar', link: editLink };
    // Coluna estreita quebra entre a data e o valor, nunca entre o "R$" e o número.
    return { ...r, value: withCommas(r.value).replace('R$ ', 'R$\u00a0') };
  });
}

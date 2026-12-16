import { FineLookupRun, FineLookupUnlisted } from '../../../types/fine-lookup.types';
import { brlFromCents } from '../../../utils/fine-display';

/** Órgão em português, com a preposição: "multas do DER", "multas de prefeituras". */
const AGENCY_PHRASE: Record<string, string> = {
  DERSA: 'da Dersa',
  DER: 'do DER',
  DETRAN: 'do Detran',
  CETESB: 'da Cetesb',
  PRF: 'da Polícia Rodoviária Federal',
  MUNICIPAIS: 'de prefeituras',
};

/** Órgão que o cliente não precisa conhecer pelo nome técnico: cai no texto genérico. */
const FALLBACK_PHRASE = 'de outros órgãos';

export const UNLISTED_ADVICE = 'Confira no site do Detran do estado.';

export const FAILED_SOURCE_NOTE =
  'Uma das fontes não respondeu nesta busca. A próxima busca tenta de novo.';

/** Uma linha por órgão: "Existem R$ 120,00 em multas do DER no Detran que ainda não vêm detalhadas." */
export function unlistedLines(unlisted: readonly FineLookupUnlisted[] | undefined): string[] {
  return (unlisted ?? [])
    .filter((u) => u.amountCents > 0)
    .map((u) => {
      const phrase = AGENCY_PHRASE[u.agency.toUpperCase()] ?? FALLBACK_PHRASE;
      const where = u.agency.toUpperCase() === 'DETRAN' ? '' : ' no Detran';
      return `Existem ${brlFromCents(u.amountCents)} em multas ${phrase}${where} que ainda não vêm detalhadas.`;
    });
}

/** O que o cartão mostra a partir da última busca; `null` quando não há nada a dizer. */
export function unlistedView(run: FineLookupRun | null | undefined): {
  lines: string[];
  failedNote: string | null;
} | null {
  if (!run) return null;
  const lines = unlistedLines(run.unlistedFines);
  const failedNote = (run.failedSources?.length ?? 0) > 0 ? FAILED_SOURCE_NOTE : null;
  return lines.length === 0 && !failedNote ? null : { lines, failedNote };
}

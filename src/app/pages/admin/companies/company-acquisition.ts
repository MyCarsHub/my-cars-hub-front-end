import { CompanyAcquisition } from '../../../types/admin-company.types';

/**
 * Textos da origem de aquisicao no admin (lista e detalhe de Empresas), no
 * desenho aprovado em 27/11 (canvas, pagina "Rastreio de canal"). Um lugar so:
 * a lista e o detalhe nunca podem escrever a mesma origem de dois jeitos.
 */

/** Empresa sem nenhuma origem gravada: antes do rastreio, ou entrou sem link e sem site de origem. */
export const NO_ORIGIN_SHORT = 'Sem origem';
export const NO_ORIGIN_LONG = 'Sem origem registrada';

/** "tiktok / bio"; so o codigo: "Indicação MANOLO"; nada: nulo. */
function channel(a: CompanyAcquisition): string | null {
  if (a.source) return a.medium ? `${a.source} / ${a.medium}` : a.source;
  if (a.referralCode) return `Indicação ${a.referralCode}`;
  return null;
}

/** Linha da lista: "tiktok / bio", "instagram / dm · indicação MANOLO", "Indicação MANOLO" ou "Sem origem". */
export function originShort(a: CompanyAcquisition | null | undefined): string {
  if (!a) return NO_ORIGIN_SHORT;
  const main = channel(a);
  if (!main) return NO_ORIGIN_SHORT;
  return a.source && a.referralCode ? `${main} · indicação ${a.referralCode}` : main;
}

/** Dia de Brasilia de um instante ISO, "20/09/2026"; ilegivel = nulo. */
function brDay(iso: string | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(t));
}

/**
 * Linha do detalhe, embaixo de "Cliente desde": o canal em destaque e o resto
 * depois de "·" ("campanha contrato", "indicação MANOLO", "1º clique em 20/09/2026").
 * Sem origem: `main` nulo, e a tela escreve {@link NO_ORIGIN_LONG}.
 */
export function originDetail(a: CompanyAcquisition | null | undefined): {
  main: string | null;
  extras: string[];
} {
  if (!a) return { main: null, extras: [] };
  const main = channel(a);
  if (!main) return { main: null, extras: [] };
  const extras: string[] = [];
  if (a.campaign) extras.push(`campanha ${a.campaign}`);
  if (a.source && a.referralCode) extras.push(`indicação ${a.referralCode}`);
  const day = brDay(a.firstSeenAt);
  if (day) extras.push(`1º clique em ${day}`);
  return { main, extras };
}

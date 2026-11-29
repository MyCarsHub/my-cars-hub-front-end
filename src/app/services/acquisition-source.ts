/**
 * Regras puras do rastreio de canal: ler a origem de uma visita (utm, ref, site de
 * onde veio) e limpar os valores. Sem Angular e sem storage — o estado mora em
 * `acquisition-source.service.ts`.
 *
 * A limpeza e a MESMA do back (`AcquisitionSource.of`): canal em minusculas,
 * espaco vira `-`, so `a-z 0-9 . _ -`, ate 64; codigo de indicacao em maiusculas,
 * so `A-Z 0-9 _ -`, ate 32. O back repete a regra porque o corpo do request e do
 * cliente; aqui ela existe para nao guardar lixo no navegador.
 */

export const MAX_CHANNEL_LENGTH = 64;
export const MAX_REFERRAL_LENGTH = 32;

/** O que uma visita trouxe. `source` nulo = sem canal nesta visita. */
export interface VisitTouch {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  ref: string | null;
}

export function cleanChannel(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, MAX_CHANNEL_LENGTH);
  return v === '' ? null : v;
}

export function cleanReferral(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, MAX_REFERRAL_LENGTH);
  return v === '' ? null : v;
}

/**
 * Sites que nunca sao origem: a volta do login do Google e a dos meios de
 * pagamento passam pelo navegador com `Referer` de fora, e contariam como canal.
 */
const NEVER_ORIGIN = [
  'accounts.google.com',
  'accounts.youtube.com',
  'stripe.com',
  'asaas.com',
  'abacatepay.com',
  'mycarshub.app.br',
];

/** Buscadores: `<buscador> / organic`. */
const SEARCH: ReadonlyArray<[RegExp, string]> = [
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)duckduckgo\.com$/, 'duckduckgo'],
  [/(^|\.)search\.yahoo\.com$/, 'yahoo'],
  [/(^|\.)ecosia\.org$/, 'ecosia'],
];

/** Redes: `<rede> / social` (o mesmo nome que os links com utm usam). */
const SOCIAL: ReadonlyArray<[RegExp, string]> = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, 'facebook'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'x'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
];

function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Canal a partir do site de onde a pessoa veio, quando a visita nao trouxe utm.
 * So o dominio entra — nunca o endereco completo (pode ter dado pessoal).
 * Nulo quando nao ha site de origem, e quando ele e o proprio MyCarsHub, o login
 * do Google ou um meio de pagamento.
 */
export function referrerTouch(referrer: string, ownHost: string): Pick<VisitTouch, 'source' | 'medium'> | null {
  if (!referrer) return null;
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!host || host === ownHost.toLowerCase()) return null;
  if (NEVER_ORIGIN.some((d) => matchesDomain(host, d))) return null;

  for (const [pattern, name] of SEARCH) {
    if (pattern.test(host)) return { source: name, medium: 'organic' };
  }
  for (const [pattern, name] of SOCIAL) {
    if (pattern.test(host)) return { source: name, medium: 'social' };
  }
  const bare = cleanChannel(host.replace(/^www\./, ''));
  return bare ? { source: bare, medium: 'referral' } : null;
}

/**
 * O que a visita trouxe: `utm_*` e `ref` da URL; sem `utm_source`, o site de
 * origem. Meio e campanha sem canal nao tem leitura ("? / bio") e sao descartados,
 * como no back.
 */
export function readTouch(href: string, referrer: string): VisitTouch | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const params = url.searchParams;
  const ref = cleanReferral(params.get('ref'));
  let source = cleanChannel(params.get('utm_source'));
  let medium = source ? cleanChannel(params.get('utm_medium')) : null;
  const campaign = source ? cleanChannel(params.get('utm_campaign')) : null;

  if (!source) {
    const fromReferrer = referrerTouch(referrer, url.hostname);
    if (fromReferrer) {
      source = fromReferrer.source;
      medium = fromReferrer.medium;
    }
  }

  if (!source && !ref) return null;
  return { source, medium, campaign, ref };
}

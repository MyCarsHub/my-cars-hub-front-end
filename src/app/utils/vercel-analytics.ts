import { inject, type BeforeSend } from '@vercel/analytics';
import { readVariant, tagAnalyticsUrl } from '../pages/landing/ab/lp-variant';

/**
 * Liga o Vercel Web Analytics — coleta cookieless de pageviews, sem consentimento extra.
 *
 * Chamado UMA vez no bootstrap do browser (`main.ts`). Só injeta o script quando
 * `isProduction` é true, e sempre com `mode: 'production'` explícito: o modo `'auto'`
 * do pacote lê `process.env.NODE_ENV`, que não existe no bundle browser do Angular —
 * o try/catch interno cai no default `"production"` e o `ng serve` passaria a carregar
 * o script real. O gate por `environment.production` é a única barreira confiável aqui.
 *
 * O script (`/_vercel/insights/script.js`) e o beacon (`/_vercel/insights/*`) são
 * same-origin na Vercel, então o CSP atual (`script-src 'self'`, `connect-src 'self'`)
 * já os cobre. SPA: o script detecta `pushState` sozinho — nada de hook no Router.
 *
 * `beforeSend` tira do endereço toda query fora de `CAMPAIGN_PARAMS` e o fragmento, e marca o teste A/B da landing em `utm_content` (só no que vai para o
 * Vercel; a URL do navegador não muda). Ver `pages/landing/ab/lp-variant.ts`.
 *
 * @returns true se o script foi injetado, false se pulou (dev).
 */
export function initVercelAnalytics(
  isProduction: boolean,
  injectFn: typeof inject = inject,
  win: Window | undefined = typeof window === 'undefined' ? undefined : window,
): boolean {
  if (!isProduction) {
    return false;
  }
  injectFn({ mode: 'production', beforeSend: landingAbBeforeSend(win) });
  return true;
}

/**
 * Lista FECHADA do que pode ir na query, como em `public/gtag-init.js`: as rotas do app
 * carregam credencial e dado pessoal na URL (`?token=`, `#token=`, `?code=`, `?busca=`).
 * Sem `gclid` e afins: identificam o clique e o Vercel só lê os `utm_*`.
 */
const CAMPAIGN_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'utm_source_platform',
];

/**
 * `origin + pathname` mais os parâmetros de campanha; nunca o fragmento.
 * Valor com `@` cai fora (e-mail colado em `utm_content`). Endereço ilegível vira `null`.
 */
function campaignOnlyUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  const kept = new URLSearchParams();
  for (const name of CAMPAIGN_PARAMS) {
    const value = parsed.searchParams.get(name);
    if (value && !value.includes('@')) kept.set(name, value);
  }
  const query = kept.toString();
  return parsed.origin + parsed.pathname + (query ? `?${query}` : '');
}

/**
 * Limpa o endereço ANTES de marcar o teste A/B, então nem o caminho de erro de
 * `tagAnalyticsUrl` (que devolve a URL como veio) vê o valor bruto.
 * `null` faz o script da Vercel descartar o envio.
 */
export function landingAbBeforeSend(win: Window | undefined): BeforeSend {
  return (event) => {
    const url = campaignOnlyUrl(event.url);
    if (url === null) return null;
    if (!win) return { ...event, url };
    let storage: Storage | null = null;
    try {
      storage = win.sessionStorage;
    } catch {
      storage = null;
    }
    return { ...event, url: tagAnalyticsUrl(url, readVariant(win.document), storage) };
  };
}

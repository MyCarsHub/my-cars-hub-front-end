/**
 * Teste A/B da landing: qual versão a pessoa vê e de onde veio o clique que levou ao login.
 *
 * O sorteio acontece em `public/lp-variant.js`, antes da primeira pintura, e fica em
 * `<html data-lp="a|b">`. Daqui para a frente tudo lê esse atributo.
 *
 * A medição usa o Vercel Web Analytics, que no plano Hobby não aceita eventos
 * personalizados mas registra os parâmetros UTM. Por isso o resultado sai em
 * `utm_content`, só no que é enviado ao Vercel (a URL do navegador não muda):
 * - a visita à landing vai como `lp-a` ou `lp-b`;
 * - a visita ao login que veio de um clique na landing vai como `lp-<versão>-<seção>`.
 * Taxa de clique de uma versão = visitantes com `lp-b-*` no login ÷ visitantes com `lp-b` na landing.
 */

export type LandingVariant = 'a' | 'b';

/** Mesma chave de `public/lp-variant.js`. */
export const LP_VARIANT_KEY = 'mch:lp';
/** Clique da landing à espera da visita ao login (sessionStorage, morre com a aba). */
export const LP_CTA_KEY = 'mch:lp-cta';
export const LP_VARIANT_ATTR = 'data-lp';

const LOGIN_PATHS = ['/login', '/signup'];

export function readVariant(doc: Document | null | undefined): LandingVariant {
  const value = doc?.documentElement?.getAttribute(LP_VARIANT_ATTR);
  return value === 'b' ? 'b' : 'a';
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

/**
 * Nome do lugar do clique: o `data-cta` mais próximo; senão o `id` da seção;
 * senão `header`, `nav` ou `footer`. Clique fora de link ou botão não conta.
 */
export function ctaLabel(target: EventTarget | null): string | null {
  const el = target as Element | null;
  if (!el || typeof el.closest !== 'function') return null;
  const control = el.closest('a, button');
  if (!control) return null;

  const tagged = control.closest('[data-cta]');
  const fromTag = tagged?.getAttribute('data-cta');
  if (fromTag) return slug(fromTag) || null;

  const section = control.closest('section[id]');
  if (section?.id) return slug(section.id) || null;

  const landmark = control.closest('header, nav, footer');
  if (landmark) return landmark.tagName.toLowerCase();

  return 'outro';
}

/** Guarda o clique para a próxima visita ao login. Nunca lança. */
export function recordCta(
  variant: LandingVariant,
  label: string | null,
  storage: Storage | null | undefined,
): void {
  if (!label || !storage) return;
  try {
    storage.setItem(LP_CTA_KEY, `lp-${variant}-${label}`);
  } catch {
    /* sem medição do clique, a página segue */
  }
}

/**
 * Marca a URL que vai para o Vercel. Só mexe quando ainda não há `utm_content`,
 * para nunca apagar a origem real de quem chegou por um link com UTM.
 * Qualquer erro devolve a URL como veio.
 */
export function tagAnalyticsUrl(
  url: string,
  variant: LandingVariant,
  storage: Storage | null | undefined,
): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    const isLogin = LOGIN_PATHS.some((p) => path === p || path.startsWith(p + '/'));

    if (path !== '/' && !isLogin) return url;

    if (path === '/') {
      if (parsed.searchParams.has('utm_content')) return url;
      parsed.searchParams.set('utm_content', `lp-${variant}`);
      return parsed.toString();
    }

    let cta: string | null = null;
    try {
      cta = storage?.getItem(LP_CTA_KEY) ?? null;
      storage?.removeItem(LP_CTA_KEY);
    } catch {
      cta = null;
    }
    if (!cta || !/^lp-[ab]-[a-z0-9-]{1,32}$/.test(cta)) return url;
    if (parsed.searchParams.has('utm_content')) return url;
    parsed.searchParams.set('utm_content', cta);
    return parsed.toString();
  } catch {
    return url;
  }
}

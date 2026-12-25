/**
 * De qual botão da página pública veio a visita ao login.
 *
 * O Vercel Web Analytics, no plano Hobby, não aceita eventos personalizados mas registra os
 * parâmetros UTM. Por isso o clique sai em `utm_content`, só no que é enviado ao Vercel (a URL do
 * navegador não muda): a visita ao login que veio de um clique vai como `lp-<página>-<seção>`.
 * A visita à própria página já é contada pelo endereço, sem marca nenhuma.
 */

/** Clique à espera da visita ao login (sessionStorage, morre com a aba). */
export const LP_CTA_KEY = 'mch:lp-cta';

/** Versão sorteada pelo teste A/B que acabou: só existe para ser apagada de quem já a recebeu. */
const RETIRED_VARIANT_KEY = 'mch:lp';

const LOGIN_PATHS = ['/login', '/signup'];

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

  const fromTag = control.closest('[data-cta]')?.getAttribute('data-cta');
  if (fromTag) return slug(fromTag) || null;

  const section = control.closest('section[id]');
  if (section?.id) return slug(section.id) || null;

  const landmark = control.closest('header, nav, footer');
  if (landmark) return landmark.tagName.toLowerCase();

  return 'outro';
}

/** Guarda o clique para a próxima visita ao login. Nunca lança. */
export function recordCta(
  page: string,
  label: string | null,
  storage: Storage | null | undefined,
): void {
  if (!label || !storage) return;
  try {
    storage.setItem(LP_CTA_KEY, `lp-${slug(page)}-${label}`);
  } catch {
    /* sem medição do clique, a página segue */
  }
}

/**
 * Marca a visita ao login que vai para o Vercel com o clique guardado, uma vez só. Quem chegou por
 * um link com `utm_content` mantém a origem real. Qualquer erro devolve a URL como veio.
 */
export function tagLoginVisit(url: string, storage: Storage | null | undefined): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    if (!LOGIN_PATHS.some((p) => path === p || path.startsWith(p + '/'))) return url;

    const cta = storage?.getItem(LP_CTA_KEY) ?? null;
    storage?.removeItem(LP_CTA_KEY);
    if (!cta || !/^lp-[a-z0-9-]{1,66}$/.test(cta)) return url;
    if (parsed.searchParams.has('utm_content')) return url;
    parsed.searchParams.set('utm_content', cta);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Apaga do navegador a letra que o teste A/B gravava. Nunca lança. */
export function forgetRetiredVariant(storage: Storage | null | undefined): void {
  try {
    storage?.removeItem(RETIRED_VARIANT_KEY);
  } catch {
    /* storage bloqueado: não há o que apagar */
  }
}

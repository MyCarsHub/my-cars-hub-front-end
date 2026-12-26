/** Chaves de telas que já saíram do site. Ninguém as grava nem lê: só existem aqui para sumir. */
const RETIRED_KEYS = [
  /** Versão sorteada pelo teste A/B da página inicial antiga. */
  ['localStorage', 'mch:lp'],
  /** Plano clicado nos botões de plano da página inicial antiga. */
  ['sessionStorage', 'planIntent'],
] as const;

/** Apaga do navegador o que as telas que já saíram deixaram. Nunca lança. */
export function forgetRetiredKeys(view: Window | null): void {
  for (const [kind, key] of RETIRED_KEYS) {
    try {
      view?.[kind].removeItem(key);
    } catch {
      /* armazenamento bloqueado: não há o que apagar */
    }
  }
}

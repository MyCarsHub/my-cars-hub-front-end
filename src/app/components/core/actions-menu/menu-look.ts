/**
 * O que o menu impõe aos itens que recebe, no visual novo: os itens são de cada tela (mais de cem),
 * e é daqui que todos ficam com a mesma altura, letra, respiro e resposta ao toque.
 * A cor do texto continua sendo do item: é ela que deixa o Excluir vermelho.
 */
const ITEMS =
  '[&_[role=menuitem]]:content-center [&_[role=menuitem]:has(>app-icon)]:gap-4 [&_[role=menuitem]]:font-medium ' +
  '[&_[role=menuitem]]:hover:bg-chip-neutral [&_[role=menuitem]]:focus-visible:bg-chip-neutral ' +
  '[&_[role=menuitem]]:focus-visible:ring-2 [&_[role=menuitem]]:focus-visible:ring-inset ' +
  '[&_[role=menuitem]]:focus-visible:ring-primary-400';

/** Celular e tablet: dentro da folha, linhas altas para o polegar. */
export const MENU_IN_SHEET =
  '-mx-3 -mt-1 flex flex-col [&>*]:shrink-0 [&_[role=menuitem]]:min-h-14 [&_[role=menuitem]]:px-3 ' +
  `[&_[role=menuitem]]:rounded-inner [&_[role=menuitem]]:text-lg ${ITEMS}`;

/** Computador: ao lado do botão. */
export const MENU_BESIDE =
  'fixed z-[60] flex flex-col p-2 rounded-card bg-surface shadow-2xl ring-1 ring-chip-neutral ' +
  'overflow-y-auto overscroll-contain [&>*]:shrink-0 [&_[role=menuitem]]:min-h-12 ' +
  `[&_[role=menuitem]]:px-3 [&_[role=menuitem]]:rounded-inner [&_[role=menuitem]]:text-base ${ITEMS}`;

export const MENU_TODAY =
  'fixed z-[60] flex flex-col py-1 rounded-xl border border-edge dark:border-edge-strong bg-surface ' +
  'shadow-lg overflow-y-auto overscroll-contain [&>*]:shrink-0';

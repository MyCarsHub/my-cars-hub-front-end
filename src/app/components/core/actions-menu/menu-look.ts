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

/** As ações redondas numa linha só, no alto; os itens, um por linha. Quem manda na cor é a capa. */
const COVERED =
  'flex flex-wrap justify-center content-start [&_[data-round]]:flex-1 ' +
  '[&_[data-round]]:min-w-1/5 [&_[data-round]]:max-w-1/4 [&_[data-round]]:rounded-2xl ' +
  '[&_[role=menuitem]]:outline-none [&_[role=menuitem]]:focus-visible:ring-2 ' +
  '[&_[role=menuitem]]:focus-visible:ring-inset [&_[role=menuitem]]:focus-visible:ring-white ' +
  '[&_[role=menuitem]:not([data-round])]:font-medium [&_[role=menuitem]:not([data-round])]:rounded-field ';

/** Celular: embaixo da foto grande. */
export const MENU_IN_COVER =
  `${COVERED} mt-5 w-full shrink-0 pb-3 [&_[data-round]]:mb-2.5 ` +
  '[&_[role=menuitem]:not([data-round])]:min-h-12.5 [&_[role=menuitem]:not([data-round])]:gap-4.5 ' +
  '[&_[role=menuitem]:not([data-round])]:px-1 [&_[role=menuitem]:not([data-round])]:py-1 ' +
  '[&_[role=menuitem]:not([data-round])]:text-lg [&_[role=menuitem]:not([data-round])]:hover:bg-transparent';

/** Do tablet para cima: o painel pintado, escuro nos dois temas como a capa. */
export const MENU_PAINTED = {
  layer:
    'dark fixed inset-0 z-[60] text-left whitespace-normal m-0 block h-full max-h-none w-full max-w-none overflow-visible ' +
    'border-0 bg-transparent p-0 pointer-events-none',
  veil: 'absolute inset-0 bg-black/34',
  panel:
    'fixed flex flex-col overflow-y-auto overscroll-contain rounded-card bg-[hsl(240_4%_11%)] text-white ' +
    'shadow-2xl ring-[0.5px] ring-white/12 pointer-events-auto',
  head: 'flex shrink-0 items-center gap-3.5 px-4 pt-3.5 pb-3',
  wash: 'linear-gradient(to bottom, var(--tin), var(--tin2) 60%, transparent)',
  photo: 'size-16.5 shrink-0 overflow-hidden rounded-inner [&>*]:!size-full [&>*]:!rounded-none',
  menu:
    `${COVERED} shrink-0 px-2 pt-1.5 pb-2.5 [&_[data-round]]:mb-1.5 ` +
    '[&_[role=menuitem]:not([data-round])]:min-h-11 [&_[role=menuitem]:not([data-round])]:gap-3.5 ' +
    '[&_[role=menuitem]:not([data-round])]:px-2.5 [&_[role=menuitem]:not([data-round])]:py-1 ' +
    '[&_[role=menuitem]:not([data-round])]:text-base [&_[role=menuitem]:not([data-round])]:hover:bg-white/8',
} as const;

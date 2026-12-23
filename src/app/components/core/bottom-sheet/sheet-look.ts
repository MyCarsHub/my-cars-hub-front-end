export type SheetSize = 'sm' | 'md' | 'lg' | 'wide' | 'xl';

/** As classes de cada parte da folha: um `template` só, dois visuais. */
export interface SheetLook {
  readonly layer: string | null;
  readonly veil: string;
  readonly stage: string;
  readonly panel: string;
  /** O que muda no painel quando o conteúdo desenha tudo (`bare`) e quando não. */
  readonly bare: string;
  readonly framed: string;
  readonly width: Record<SheetSize, string>;
  readonly bareBody: string;
  readonly header: string;
  readonly grabber: string;
  readonly title: string;
  readonly subtitle: string;
  readonly close: string;
  readonly body: string;
  readonly footer: string;
  /** Largura a partir da qual a folha é um diálogo no centro (o `lg` do Tailwind, quase sempre). */
  readonly centeredFrom: string;
}

export const SHEET_TODAY: SheetLook = {
  layer: null,
  veil: 'backdrop fixed inset-0 z-[110] bg-black/45 backdrop-blur-sm',
  stage:
    'fixed inset-0 z-[120] flex items-end lg:items-center justify-center lg:p-6 pointer-events-none',
  panel:
    'panel relative overflow-hidden pointer-events-auto w-full shadow-2xl max-h-[92dvh] flex flex-col',
  bare: 'bare rounded-t-[28px] lg:rounded-[28px] lg:max-w-[480px] bg-surface pb-[env(safe-area-inset-bottom)] lg:pb-0',
  framed:
    'bg-surface border border-edge-soft rounded-t-3xl lg:rounded-2xl pb-[env(safe-area-inset-bottom)] lg:pb-0',
  width: {
    sm: 'lg:max-w-md',
    md: 'lg:max-w-md',
    lg: 'lg:max-w-2xl',
    wide: 'lg:max-w-[820px]',
    xl: 'lg:max-w-[1220px]',
  },
  bareBody: 'overflow-y-auto overscroll-contain grow',
  header: 'px-5 pt-3 lg:pt-6 lg:px-6 shrink-0',
  grabber: 'mx-auto mb-3 h-1.5 w-10 rounded-full bg-surface-strong lg:hidden',
  title: 'text-lg font-semibold text-fg break-words',
  subtitle: 'mt-0.5 text-sm text-fg-subtle break-words',
  close:
    'press -mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full ' +
    'text-fg-subtle hover:bg-canvas hover:text-fg ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400',
  body: 'px-5 lg:px-6 py-4 overflow-y-auto overscroll-contain grow',
  footer: 'px-5 lg:px-6 pb-5 lg:pb-6 shrink-0 empty:hidden',
  centeredFrom: '64rem',
};

/**
 * Celular: folha solta a 8px das bordas. O último botão fica acima do indicador do iPhone e, com o
 * teclado aberto, acima dele (`--sheet-keyboard` e `--sheet-view`, de `sheet-keyboard.ts`).
 */
export const SHEET_NEXT: SheetLook = {
  layer:
    'block fixed inset-0 z-[120] h-full w-full max-h-none max-w-none overflow-visible ' +
    'bg-transparent text-fg-body',
  veil: 'absolute inset-0 touch-none bg-black opacity-0 dark:bg-canvas',
  stage:
    'absolute inset-x-0 top-0 bottom-(--sheet-keyboard,0px) flex items-end justify-center p-2 ' +
    'pointer-events-none lg:items-center lg:p-6',
  panel:
    'relative flex w-full flex-col overflow-hidden pointer-events-auto rounded-sheet ' +
    'bg-surface shadow-2xl max-h-[calc(var(--sheet-view,100dvh)-4rem)]',
  bare: 'max-w-xl lg:max-w-[480px]',
  framed: '',
  width: {
    sm: 'max-w-xl lg:max-w-[22rem]',
    md: 'max-w-xl lg:max-w-[480px]',
    lg: 'max-w-3xl lg:max-w-2xl',
    wide: 'max-w-3xl lg:max-w-[820px]',
    xl: 'lg:max-w-[1220px]',
  },
  bareBody: 'overflow-y-auto overscroll-contain grow pb-[env(safe-area-inset-bottom)] lg:pb-0',
  header: 'px-5 pt-2.5 shrink-0 touch-none select-none lg:px-6 lg:pt-6 lg:select-auto',
  grabber: 'mx-auto mb-4 h-1.5 w-10 rounded-full bg-surface-strong lg:hidden',
  title: 'text-xl leading-tight font-semibold tracking-tight text-balance text-fg break-words',
  subtitle: 'mt-1.5 text-base leading-snug text-pretty text-fg-muted break-words',
  close:
    'press -mr-1.5 -mt-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full ' +
    'text-fg-subtle hover:text-fg ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400',
  body:
    'px-5 lg:px-6 py-4 overflow-y-auto overscroll-contain grow ' +
    '[&:has(+footer:empty)]:pb-[max(1.25rem,env(safe-area-inset-bottom))]',
  footer:
    'px-5 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))] shrink-0 empty:hidden lg:px-6 lg:pb-6',
  centeredFrom: '64rem',
};

/**
 * O Menu: de borda a borda e com os cantos de baixo retos no celular, diálogo de 460px a partir de
 * `md`. O título e o X ficam para leitores de tela e teclado: o puxador, o fundo e o Esc fecham.
 * A sombra cheia embaixo cobre o vão quando a mola ou o dedo levantam a folha.
 */
export const SHEET_EDGE: SheetLook = {
  ...SHEET_NEXT,
  stage:
    'absolute inset-x-0 top-0 bottom-(--sheet-keyboard,0px) flex items-end justify-center ' +
    'pointer-events-none md:items-center md:p-6',
  panel:
    'relative flex w-full flex-col overflow-hidden pointer-events-auto rounded-t-sheet md:rounded-sheet ' +
    '[--sheet-fill:var(--color-canvas)] ' +
    'dark:[--sheet-fill:color-mix(in_srgb,var(--color-surface-strong)_40%,var(--color-surface))] ' +
    'bg-(--sheet-fill) shadow-[0_20rem_0_0_var(--sheet-fill)] md:shadow-2xl ' +
    'max-h-[calc(var(--sheet-view,100dvh)-max(1.25rem,env(safe-area-inset-top)))] ' +
    'md:max-h-[calc(var(--sheet-view,100dvh)-4rem)]',
  width: {
    sm: 'md:max-w-[460px]',
    md: 'md:max-w-[460px]',
    lg: 'md:max-w-2xl',
    wide: 'md:max-w-[820px]',
    xl: 'md:max-w-[1220px]',
  },
  header: 'px-4 pt-3 shrink-0 touch-none select-none',
  grabber: 'mx-auto h-[5px] w-10 rounded-full bg-fg/25 md:hidden',
  close:
    'sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:right-3 ' +
    'focus-visible:z-10 focus-visible:grid focus-visible:size-11 focus-visible:place-items-center ' +
    'focus-visible:rounded-full focus-visible:bg-(--sheet-fill) focus-visible:text-fg ' +
    'focus-visible:outline-2 focus-visible:outline-primary-400',
  body: 'px-4 pt-4 pb-1 overflow-y-auto overscroll-contain grow',
  footer:
    'px-4 pt-4 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)+0.5rem))] shrink-0 md:pb-6',
  centeredFrom: '48rem',
};

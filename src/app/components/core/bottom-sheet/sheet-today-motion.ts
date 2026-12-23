/** Duração da saída; a entrada é 320ms (mola) no celular e 200ms no desktop. */
export const BOTTOM_SHEET_LEAVE_MS = 200;

/** Variante `bare` com "reduzir movimento": entra e sai com este fade, sem mola. */
export const BOTTOM_SHEET_REDUCED_FADE_MS = 160;

/** O movimento da folha no visual de hoje, em keyframes. No novo quem move é o `SheetMotion`. */
export const SHEET_TODAY_MOTION = `
  :host { display: contents; }
  /* quietScroll: o corpo rola sem barra visível (o conteúdo continua rolável). */
  .quiet { scrollbar-width: none; }
  .quiet::-webkit-scrollbar { display: none; }
  .backdrop { animation: bs-fade-in 220ms ease-out both; }
  .panel { animation: bs-rise 320ms cubic-bezier(0.32, 0.72, 0, 1) both; will-change: transform; }
  .leaving .backdrop { animation: bs-fade-out ${BOTTOM_SHEET_LEAVE_MS}ms ease-in both; }
  .leaving .panel { animation: bs-sink ${BOTTOM_SHEET_LEAVE_MS}ms cubic-bezier(0.4, 0, 1, 1) both; }
  @media (min-width: 1024px) {
    .panel { animation: bs-pop 200ms cubic-bezier(0.2, 0.9, 0.3, 1) both; }
    .leaving .panel { animation: bs-unpop 160ms ease-in both; }
  }
  @keyframes bs-fade-in { from { opacity: 0; } to { opacity: 1; } }
  @keyframes bs-fade-out { from { opacity: 1; } to { opacity: 0; } }
  @keyframes bs-rise { from { transform: translate3d(0, 100%, 0); } to { transform: translate3d(0, 0, 0); } }
  @keyframes bs-sink { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(0, 100%, 0); } }
  @keyframes bs-pop { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); } }
  @keyframes bs-unpop { from { opacity: 1; transform: scale(1); } to { opacity: 0; transform: scale(0.97); } }
  /* bare (novidade v2): mola mais longa no celular; no desktop, escala 0,96→1 com um leve quique. */
  .panel.bare { animation: bs-rise 520ms cubic-bezier(0.32, 0.72, 0, 1) both; }
  /* Saída igual à folha padrão (as regras de entrada acima teriam vencido a de saída). */
  .leaving .panel.bare { animation: bs-sink ${BOTTOM_SHEET_LEAVE_MS}ms cubic-bezier(0.4, 0, 1, 1) both; }
  @media (min-width: 1024px) {
    .panel.bare { animation: bs-pop-spring 440ms cubic-bezier(0.34, 1.32, 0.64, 1) both; }
    .leaving .panel.bare { animation: bs-unpop 160ms ease-in both; }
  }
  @keyframes bs-pop-spring { from { opacity: 0; transform: translateY(14px) scale(0.96); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) {
    .backdrop, .panel, .leaving .backdrop, .leaving .panel { animation: none !important; }
    .leaving:not(.is-bare) { opacity: 0; }
    /* bare: entra e sai só com um fade curto, sem mola. */
    .panel.bare { animation: bs-fade-in ${BOTTOM_SHEET_REDUCED_FADE_MS}ms linear both !important; }
    .is-bare.leaving .backdrop, .is-bare.leaving .panel.bare {
      animation: bs-fade-out ${BOTTOM_SHEET_REDUCED_FADE_MS}ms linear both !important;
    }
  }
`;

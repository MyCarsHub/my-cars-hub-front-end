/*
 * Teste A/B da landing: sorteia a versão ANTES da primeira pintura.
 *
 * As duas versões vão no HTML prerenderizado; este script só marca `<html data-lp="a|b">`
 * e o CSS da landing esconde a outra (`landing.component.css`). Assim nada pisca e o
 * Google continua lendo a versão A.
 *
 * Arquivo de mesma origem, e NAO script inline, pelo mesmo motivo de `theme-init.js`:
 * a CSP de producao (`vercel.json`) tem `script-src 'self'` sem `'unsafe-inline'`.
 *
 * Regras (espelhadas em `pages/landing/ab/lp-variant.ts`, `lp-variant.spec.ts` compara):
 * - `?lp=a` ou `?lp=b` na URL escolhe a versão e grava (para conferir as duas).
 * - Robo de busca e previa de link ficam sempre na A, sem gravar.
 * - Senao, a versao gravada em `localStorage['mch:lp']` vale; sem ela, sorteia 50/50 e grava.
 * - Qualquer erro (storage bloqueado, navegador antigo) cai na A, o estado do HTML.
 *
 * Grava so uma letra, sem identificador de pessoa: serve para a mesma pessoa ver sempre
 * a mesma versao.
 */
(function () {
  var root = document.documentElement;
  try {
    var KEY = 'mch:lp';
    var variant = null;
    var forced = /[?&]lp=(a|b)(?:&|$)/.exec(window.location.search || '');
    var ua = (window.navigator && window.navigator.userAgent) || '';
    var bot = /bot|crawl|spider|slurp|facebookexternalhit|lighthouse|headless|pagespeed|preview/i.test(ua);

    if (forced) {
      variant = forced[1];
      try {
        window.localStorage.setItem(KEY, variant);
      } catch (e) {
        /* fica so nesta visita */
      }
    } else if (bot) {
      variant = 'a';
    } else {
      try {
        variant = window.localStorage.getItem(KEY);
      } catch (e) {
        variant = null;
      }
      if (variant !== 'a' && variant !== 'b') {
        variant = Math.random() < 0.5 ? 'a' : 'b';
        try {
          window.localStorage.setItem(KEY, variant);
        } catch (e) {
          /* sorteia de novo na proxima visita */
        }
      }
    }
    root.setAttribute('data-lp', variant);
  } catch (e) {
    /* versao A */
  }
})();

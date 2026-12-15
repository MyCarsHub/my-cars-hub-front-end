/**
 * Inicialização do Google Analytics 4 (GA4).
 *
 * Este arquivo existe como script EXTERNO de mesma origem — e não como bloco
 * `<script>` inline no `index.html` — porque a CSP do site (`vercel.json`)
 * usa `script-src 'self' https://www.googletagmanager.com`, sem
 * `'unsafe-inline'` e sem pipeline de nonce. Um bloco inline seria inerte —
 * e foi exatamente isso que aconteceu em producao: o GA ficou meses sem
 * reportar nada porque o bootstrap vivia inline no `index.html`.
 *
 * NAO "conserte" isso com hash sha256 no lugar do arquivo: o hash muda com
 * qualquer edicao, inclusive espaco em branco, e o script volta a ficar inerte
 * em silencio na primeira vez que alguem editar sem recalcular.
 *
 * NÃO transformar em módulo/bundle: precisa continuar sendo um arquivo estático
 * servido na raiz do site (`/gtag-init.js`) para casar com `script-src 'self'`.
 *
 * Três invariantes que NÃO podem ser quebradas ao mexer aqui:
 *
 * 1. NENHUMA query string sai daqui, exceto os parametros de campanha da lista
 *    fechada `ATTRIBUTION_PARAMS` (utm_*, gclid...). Rotas do app carregam credencial na URL
 *    (`/convite?token=` em `pages/invite-landing/invite-landing.ts`, `?code=` de uso único em
 *    `pages/oauth-success/oauth-success.ts`). O default do GA4 é mandar
 *    `location.href` inteiro pro Google — por isso `send_page_view: false` +
 *    `page_view` manual com `page_location`/`page_referrer` já sanitizados.
 *    O `document.referrer` também é sanitizado: quem sai da tela de convite
 *    pra outra rota levaria o token no referrer.
 *
 * 2. Só o host de produção reporta. O measurement ID mora num asset de
 *    `public/`, fora do `fileReplacements` do `angular.json`, então sem esse
 *    gate `localhost:4200` e todo preview da Vercel sujariam a propriedade de
 *    produção. O loader do Google só é injetado depois do gate — fora de prod
 *    o navegador não fala com o Google nem uma vez.
 *
 * 3. Este arquivo NÃO tem hash no nome. O `vercel.json` serve `/gtag-init.js`
 *    com `no-cache, must-revalidate` de propósito (e o exclui da regra
 *    `immutable` de 1 ano dos demais `.js`). Não renomear nem "otimizar" isso.
 */
(function () {
  /*
   * MEDIDO na conta do dono: a propriedade MyCarsHub tem UM fluxo de dados,
   * para https://www.mycarshub.app.br, e o ID da metrica dele e este.
   *
   * O valor anterior deste arquivo (`G-BKLM44RJZY`) NAO e desta propriedade.
   * Commitado como estava, o GA passaria a "funcionar" mandando dados para uma
   * propriedade que ninguem olha — e o sintoma seria IDENTICO ao do bug que
   * este arquivo conserta: relatorio vazio. ID errado e ID bloqueado produzem
   * o mesmo relatorio vazio; so a causa muda. Conferir contra a conta antes de
   * trocar, nunca contra outro arquivo do repo.
   */
  var MEASUREMENT_ID = 'G-SW8RSDYTQN';

  /** Hosts que reportam. Preview da Vercel e localhost ficam de fora de propósito. */
  var PRODUCTION_HOSTS = ['mycarshub.app.br', 'www.mycarshub.app.br'];

  if (PRODUCTION_HOSTS.indexOf(window.location.hostname) === -1) {
    return;
  }

  /**
   * Devolve só `origin + pathname` — query string e fragmento são descartados.
   * Retorna `null` pra entrada vazia/inválida, pra nunca cair no caso em que
   * `new URL('', origin)` resolveria pro documento atual e mentiria o referrer.
   */
  function stripSensitiveParts(rawUrl) {
    if (!rawUrl) {
      return null;
    }
    try {
      var parsed = new URL(rawUrl, window.location.origin);
      return parsed.origin + parsed.pathname;
    } catch (error) {
      return null;
    }
  }

  /**
   * Parametros de CAMPANHA que o GA4 (e o Google Ads, via import de conversao)
   * le do `page_location` para atribuir a sessao. Lista FECHADA de proposito:
   * so estes atravessam; `?token=`, `?code=`, `?ref=` e qualquer outro continuam
   * descartados (invariante 1). Sem esta lista, toda visita paga chegava ao GA4
   * como "direta" — o `page_location` saia sem `utm_*` nem `gclid`.
   *
   * Como o `config` abaixo fixa o `page_location` para a vida da SPA, o MESMO
   * valor (com a campanha da entrada) acompanha todo evento disparado depois,
   * inclusive o `sign_up` no fim do cadastro, sem recarregar a pagina.
   */
  var ATTRIBUTION_PARAMS = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
    'utm_source_platform', 'gclid', 'gbraid', 'wbraid', 'gad_source', 'gad_campaignid'
  ];

  /**
   * Query string SO com os parametros de campanha da lista acima, ou `''`.
   * Valor com `@` e descartado: `utm_content` livre ja chegou com e-mail colado,
   * e e-mail e PII — nao vai para o Google nem para o storage.
   */
  function campaignQuery(rawUrl) {
    try {
      var source = new URL(rawUrl, window.location.origin).searchParams;
      var kept = [];
      for (var i = 0; i < ATTRIBUTION_PARAMS.length; i++) {
        var value = source.get(ATTRIBUTION_PARAMS[i]);
        if (value && value.indexOf('@') === -1) {
          kept.push(encodeURIComponent(ATTRIBUTION_PARAMS[i]) + '=' + encodeURIComponent(value));
        }
      }
      return kept.join('&');
    } catch (error) {
      return '';
    }
  }

  /**
   * A campanha da ENTRADA sobrevive na aba (sessionStorage, primeiro toque vence).
   * Motivo: o login do Google recarrega a SPA em `/oauth-success?code=`, sem utm e
   * com referrer `accounts.google.com`. Sem isto o `sign_up` que vem depois sairia
   * sem a origem paga. So o que passou pela lista fechada e guardado.
   * Storage bloqueado (modo privado) so faz a campanha nao atravessar o reload.
   */
  var CAMPAIGN_KEY = 'ga4Campaign';

  function readStoredCampaign() {
    try {
      return window.sessionStorage.getItem(CAMPAIGN_KEY) || '';
    } catch (error) {
      return '';
    }
  }

  function storeCampaign(query) {
    try {
      window.sessionStorage.setItem(CAMPAIGN_KEY, query);
    } catch (error) {
      // Sem storage a campanha vale so para esta carga da pagina.
    }
  }

  var currentCampaign = campaignQuery(window.location.href);
  var storedCampaign = readStoredCampaign();
  if (currentCampaign && !storedCampaign) {
    storeCampaign(currentCampaign);
  }
  var campaign = currentCampaign || storedCampaign;
  var pageBase = stripSensitiveParts(window.location.href);
  var pageLocation = pageBase && campaign ? pageBase + '?' + campaign : pageBase;
  var pageReferrer = stripSensitiveParts(document.referrer);

  /**
   * Params no `config` viram default de TODO evento desse measurement ID —
   * inclusive de eventos que a gente não dispara explicitamente. Sanitizar aqui
   * é a rede de segurança; o `page_view` manual abaixo é o caso principal.
   */
  var params = { send_page_view: false };
  if (pageLocation) {
    params.page_location = pageLocation;
  }
  if (pageReferrer) {
    params.page_referrer = pageReferrer;
  }

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = gtag;

  /*
   * CONSENTIMENTO NEGADO POR PADRAO — e tem de ser a PRIMEIRA coisa na fila.
   *
   * O `ConsentService` so faz `consent`/`update`; ele depende de alguem ter
   * posto o default como `denied` ANTES de o loader do Google rodar. Sem isto o
   * GA4 assume `granted` e grava cookie antes de a pessoa decidir, o que
   * contraria a frase do proprio servico: "denied por padrao, nao grava NADA
   * ate alguem decidir".
   *
   * Isto veio do bloco inline do `index.html`, que tinha o default certo e era
   * INERTE pela CSP. O conserto e a uniao dos dois: a sanitizacao de URL deste
   * arquivo mais o default de consentimento daquele. Adotar so um deles trocava
   * um defeito por outro.
   *
   * `wait_for_update` da meia tarde para a decisao salva chegar antes do
   * primeiro envio, em vez de mandar um hit sem consentimento e corrigir depois.
   */
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    wait_for_update: 500
  });

  gtag('js', new Date());
  gtag('config', MEASUREMENT_ID, params);
  gtag('event', 'page_view', params);

  /**
   * Loader injetado só aqui (depois do gate). Fica DEPOIS dos comandos acima de
   * propósito: `gtag/js` é `async` e processa o `dataLayer` que já estiver na
   * fila quando carregar — é o mesmo contrato do snippet oficial, onde o
   * `config` também roda antes do loader terminar de baixar.
   */
  var loader = document.createElement('script');
  loader.async = true;
  loader.src = 'https://www.googletagmanager.com/gtag/js?id=' + MEASUREMENT_ID;
  document.head.appendChild(loader);
})();

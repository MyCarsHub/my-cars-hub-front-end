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
 * As invariantes que NÃO podem ser quebradas ao mexer aqui:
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
 *    produção.
 *
 * 3. Este arquivo NÃO tem hash no nome. O `vercel.json` serve `/gtag-init.js`
 *    com `no-cache, must-revalidate` de propósito (e o exclui da regra
 *    `immutable` de 1 ano dos demais `.js`). Não renomear nem "otimizar" isso.
 *
 * 4. SEM ACEITE, NADA vai para o Google: nem o script, nem um aviso sem cookie. O script so
 *    entra na pagina quando a escolha gravada e `granted`, ou quando a pessoa aceita no
 *    banner. Quem avisa e o `ConsentService`, por `window.setAnalyticsConsent`; antes do
 *    aceite `window.gtag` nem existe, e evento disparado antes nao e guardado nem reenviado.
 *    Vale para o aparelho tambem: a campanha do link so e gravada na aba com aceite.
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
   * Como o `config` fixa o `page_location` a partir do aceite, o MESMO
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
   * Com aceite, a campanha da ENTRADA sobrevive na aba (sessionStorage, primeiro toque
   * vence). Motivo: o login do Google recarrega a SPA em `/oauth-success?code=`, sem utm e
   * com referrer `accounts.google.com`. Sem isto o `sign_up` que vem depois sairia
   * sem a origem paga. So o que passou pela lista fechada e guardado.
   *
   * Antes da escolha ela fica so nesta variavel: quem entra com o Google sem ter escolhido
   * perde a campanha (aceito). Recusar ou revogar apaga a gravada e esta.
   */
  var CAMPAIGN_KEY = 'ga4Campaign';
  var campaign = campaignQuery(window.location.href);

  function keepCampaign() {
    try {
      var first = window.sessionStorage.getItem(CAMPAIGN_KEY);
      if (campaign && !first) {
        window.sessionStorage.setItem(CAMPAIGN_KEY, campaign);
      }
      campaign = campaign || first || '';
    } catch (error) {
      // Sem storage (modo privado) a campanha vale so para esta carga da pagina.
    }
  }

  function eraseStoredCampaign() {
    try {
      window.sessionStorage.removeItem(CAMPAIGN_KEY);
    } catch (error) {
      // Sem storage nada foi gravado.
    }
  }

  /**
   * Chave da escolha no localStorage, a mesma do `ConsentService`. Lida aqui, e nao so la,
   * para o aceite de uma visita anterior valer desde o inicio da carga.
   */
  var CONSENT_KEY = 'analyticsConsent';
  /** Marca do proprio Google: em `true`, o gtag.js ja carregado para de enviar. */
  var DISABLE_FLAG = 'ga-disable-' + MEASUREMENT_ID;
  var loaded = false;

  function hasSavedConsent() {
    try {
      return window.localStorage.getItem(CONSENT_KEY) === 'granted';
    } catch (error) {
      return false;
    }
  }

  function gtag() {
    window.dataLayer.push(arguments);
  }

  /**
   * Params no `config` viram default de TODO evento desse measurement ID —
   * inclusive de eventos que a gente não dispara explicitamente. Sanitizar aqui
   * é a rede de segurança; o `page_view` manual é o caso principal. O endereco e lido na hora
   * do aceite: a pessoa pode ter mudado de tela desde a entrada.
   */
  function pageParams() {
    var pageBase = stripSensitiveParts(window.location.href);
    var pageReferrer = stripSensitiveParts(document.referrer);
    var params = { send_page_view: false };
    if (pageBase) {
      params.page_location = campaign ? pageBase + '?' + campaign : pageBase;
    }
    if (pageReferrer) {
      params.page_referrer = pageReferrer;
    }
    return params;
  }

  /**
   * O gtag.js mede sozinho troca de tela, clique em link, formulario e rolagem (a "medicao
   * otimizada" da conta), e nesses eventos ele le o endereco CRU: o `page_location` do config nao
   * vale. Sem isto sairiam a busca e o token da tela seguinte, o telefone de um link do WhatsApp e
   * o texto do link ou do botao de envio, que pode ter nome ou valor. Roda depois de o script
   * carregar, porque ele troca o `push` da fila.
   */
  function cleanAutomaticEvents() {
    var forward = window.dataLayer.push;
    window.dataLayer.push = function () {
      for (var i = 0; i < arguments.length; i++) {
        var item = arguments[i];
        if (!item || typeof item.event !== 'string' || item.event.indexOf('gtm.') !== 0) {
          continue;
        }
        ['gtm.oldUrl', 'gtm.newUrl'].forEach(function (key) {
          if (key in item) {
            item[key] = stripSensitiveParts(item[key]) || '';
          }
        });
        if ('gtm.elementUrl' in item) {
          item['gtm.elementUrl'] = originOf(item['gtm.elementUrl']);
        }
        ['gtm.elementText', 'gtm.formSubmitElementText'].forEach(function (key) {
          if (key in item) {
            item[key] = '';
          }
        });
      }
      return forward.apply(window.dataLayer, arguments);
    };
  }

  /** So o dominio do link; `tel:` e `mailto:` nao tem um e viram vazio. */
  function originOf(rawUrl) {
    try {
      var origin = new URL(rawUrl, window.location.origin).origin;
      return origin === 'null' ? '' : origin;
    } catch (error) {
      return '';
    }
  }

  /**
   * O gtag.js junta eventos e manda segundos depois, e a marca `ga-disable` nao segura o que ja
   * estava nessa fila. Por isso a saida para o Google fecha aqui, nos dois caminhos que ele usa,
   * enquanto o aceite estiver desligado. A resposta e de sucesso de proposito: recusado, o
   * gtag.js tenta de novo por imagem. O resto do site passa direto.
   */
  function closeExitWhileRevoked() {
    var send = window.fetch;
    window.fetch = function (input) {
      if (isBlocked(input && input.url ? input.url : input)) {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return send.apply(window, arguments);
    };
    var beacon = window.navigator.sendBeacon;
    if (beacon) {
      window.navigator.sendBeacon = function (url) {
        return isBlocked(url) || beacon.apply(window.navigator, arguments);
      };
    }
  }

  function isBlocked(rawUrl) {
    if (!window[DISABLE_FLAG]) {
      return false;
    }
    try {
      var host = new URL(rawUrl, window.location.origin).hostname;
      return /(^|\.)(google-analytics|googletagmanager|google|doubleclick)\.(com|net)$/.test(host);
    } catch (error) {
      return false;
    }
  }

  function start() {
    keepCampaign();
    window[DISABLE_FLAG] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = gtag;
    if (loaded) {
      gtag('consent', 'update', { analytics_storage: 'granted' });
      return;
    }
    loaded = true;
    closeExitWhileRevoked();

    // A PRIMEIRA coisa na fila: o aceite e so de analise, publicidade fica negada.
    gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    var params = pageParams();
    gtag('js', new Date());
    gtag('config', MEASUREMENT_ID, params);
    gtag('event', 'page_view', params);

    /*
     * Fica DEPOIS dos comandos acima de propósito: `gtag/js` é `async` e processa o
     * `dataLayer` que já estiver na fila quando carregar.
     *
     * `ngsw-bypass` tira este pedido do service worker. Ele refaz com `fetch()` tudo o que a
     * pagina pede, e o `fetch()` dele obedece ao `connect-src`, que nao libera este host: sem
     * isto, o script so carregava na primeira visita, antes de o worker assumir a pagina.
     */
    var loader = document.createElement('script');
    loader.async = true;
    loader.src = 'https://www.googletagmanager.com/gtag/js?id=' + MEASUREMENT_ID + '&ngsw-bypass=1';
    loader.onload = cleanAutomaticEvents;
    document.head.appendChild(loader);
  }

  /** Sem `gtag` na pagina, os eventos do app viram nada; a marca e a saida fechada calam o que ja carregou. */
  function stop() {
    campaign = '';
    eraseStoredCampaign();
    if (!loaded) {
      return;
    }
    window[DISABLE_FLAG] = true;
    gtag('consent', 'update', { analytics_storage: 'denied' });
    delete window.gtag;
  }

  window.setAnalyticsConsent = function (granted) {
    if (granted) {
      start();
    } else {
      stop();
    }
  };

  // Revogar em outra aba vale para esta tambem (`key` nulo = o storage inteiro foi limpo).
  window.addEventListener('storage', function (event) {
    if ((event.key === CONSENT_KEY || event.key === null) && event.newValue !== 'granted') {
      stop();
    }
  });

  // Pagina que volta inteira da memoria do navegador (Voltar): parada la, nao ouviu o aviso acima.
  // So a que tinha aceite: a que ainda nao escolheu guarda a campanha na variavel.
  window.addEventListener('pageshow', function (event) {
    if (event.persisted && loaded && !hasSavedConsent()) {
      stop();
    }
  });

  if (hasSavedConsent()) {
    start();
  } else {
    // Sobra de quando havia aceite: revogado em outra aba com esta fora do site.
    eraseStoredCampaign();
  }
})();

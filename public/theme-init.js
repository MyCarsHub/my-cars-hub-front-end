/*
 * Tema antes da primeira pintura (modo escuro sem piscar).
 *
 * Arquivo de mesma origem, e NAO script inline, pelo mesmo motivo de `gtag-init.js`:
 * a CSP de producao (`vercel.json`) tem `script-src 'self'` sem `'unsafe-inline'`, e um
 * bloco inline aqui seria ignorado em silencio.
 *
 * Le a escolha de `localStorage['mch:theme']` (a mesma chave de `ThemeService`):
 * `dark` / `light` valem como estao; ausente ou invalido = Automatico, que segue
 * `prefers-color-scheme`. Qualquer erro (storage bloqueado, navegador antigo) cai no
 * tema claro, que e o estado do HTML prerenderizado.
 *
 * Fora do app autenticado (landing, blog, legais, convite publico...) o tema e
 * SEMPRE claro: a lista de caminhos publicos abaixo repete `services/theme-scope.ts`
 * (`theme-init.spec.ts` as compara). Caminho publico nunca recebe `dark` e a escolha
 * salva NAO e tocada; o `AppShell` aplica a escolha quando a pessoa entra no app.
 */
(function () {
  var root = document.documentElement;
  try {
    var path = window.location.pathname || '/';
    // Escuras SEMPRE (login, status, area do proprietario e o codigo do convite dele):
    // repete ALWAYS_DARK_PATH_PREFIXES de `services/theme-scope.ts`. Vem antes da lista publica
    // porque `/convite/codigo` tambem e publico.
    var alwaysDark = ['/login', '/status', '/proprietario', '/convite/codigo'];
    for (var d = 0; d < alwaysDark.length; d++) {
      var a = alwaysDark[d];
      if (path === a || path.indexOf(a + '/') === 0) {
        root.classList.add('dark');
        root.style.colorScheme = 'dark';
        // Barra do navegador preta: vale a primeira `theme-color` do documento, e a da marca
        // vem depois deste script no index.html. `ThemeService` a tira ao sair da tela.
        var bar = document.createElement('meta');
        bar.name = 'theme-color';
        bar.content = 'black';
        bar.setAttribute('data-dark-bar', '');
        document.head.appendChild(bar);
        return;
      }
    }
    var publicPaths = [
      '/signup',
      '/oauth-success',
      '/invite',
      '/convite',
      '/administradora',
      '/blog',
      '/politica-de-privacidade',
      '/termos-de-uso',
      '/manutencao',
    ];
    var isPublic = path === '/' || path === '';
    for (var i = 0; i < publicPaths.length && !isPublic; i++) {
      var p = publicPaths[i];
      if (path === p || path.indexOf(p + '/') === 0) isPublic = true;
    }
    if (isPublic) {
      root.style.colorScheme = 'light';
      return;
    }
    var pref = null;
    try {
      pref = window.localStorage.getItem('mch:theme');
    } catch (e) {
      pref = null;
    }
    var dark =
      pref === 'dark' ||
      (pref !== 'light' &&
        !!window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) root.classList.add('dark');
    root.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) {
    /* tema claro */
  }
})();

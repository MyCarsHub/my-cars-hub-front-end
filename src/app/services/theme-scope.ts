/**
 * Onde o tema do usuário vale. Fora do app autenticado (landing, blog, páginas legais,
 * convite público...) o tema é SEMPRE claro; só dentro do `AppShell` vale a
 * preferência salva (Claro/Escuro/Automático).
 *
 * `public/theme-init.js` repete esta lista (é um asset estático, sem import) para decidir
 * antes da primeira pintura; `theme-init.spec.ts` roda o script contra cada caminho daqui
 * e falha se as duas listas divergirem.
 */
export const PUBLIC_PATH_PREFIXES: readonly string[] = [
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

/** `true` para a landing (`/`) e para qualquer rota pública conhecida. */
export function isPublicPath(pathname: string): boolean {
  if (pathname === '/' || pathname === '') return true;
  return PUBLIC_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

/**
 * Telas escuras SEMPRE, seja qual for a escolha salva: o login, a página de status, a área do
 * proprietário e o código do convite dele. `public/theme-init.js` repete esta lista para pintar escuro antes do boot (sem
 * piscar branco ao recarregar); depois, quem segura o escuro é a própria tela
 * (`holdDarkWhileAlive`). O `/convite` do proprietário só se sabe após o `validate`, então
 * não está aqui.
 */
export const ALWAYS_DARK_PATH_PREFIXES: readonly string[] = [
  '/login',
  '/status',
  '/proprietario',
  '/convite/codigo',
];

/** `true` para um caminho que abre escuro sempre. */
export function isAlwaysDarkPath(pathname: string): boolean {
  return ALWAYS_DARK_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

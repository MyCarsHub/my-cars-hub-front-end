import { inject, Injectable } from '@angular/core';

import { SessionResetRegistry } from './session-reset.registry';
import { TelemetryService } from './telemetry.service';
import { IMPERSONATED_ROLE, IMPERSONATION_CLAIM } from './impersonation.context';

/**
 * Chaves que sobrevivem a uma sessão que CAIU (token vencido, 401) e ao wipe do relogin: os
 * rascunhos do Novo aluguel. A chave já é escopada por usuário e empresa
 * (`rentalCreateDraft:{userId}:{companyId}`), então outro usuário nunca a lê. O "Sair" do
 * usuário continua limpando tudo (`clear()`).
 */
export const KEPT_ACROSS_EXPIRY_PREFIXES: readonly string[] = ['rentalCreateDraft:'];

/** Para onde voltar depois de entrar de novo: `{ userId, url }`, só para o mesmo usuário. */
export const RETURN_AFTER_LOGIN_KEY = 'returnAfterLogin';

@Injectable({
  providedIn: 'root'
})
export class SessionService {

  private readonly telemetry = inject(TelemetryService);
  private readonly resetRegistry = inject(SessionResetRegistry);
  private clearCount = 0;

  /** How many times this tab's session was taken down: the same person signing in again is a new one. */
  get clears(): number {
    return this.clearCount;
  }

  private get isBrowser(): boolean {
    return typeof window !== 'undefined' && typeof sessionStorage !== 'undefined';
  }

  setItem(key: string, value: string): void {
    if (this.isBrowser) {
      sessionStorage.setItem(key, value);
    }
    // Keep telemetry user context aligned when identity keys change.
    if (key === 'id' || key === 'email') {
      this.syncTelemetryUser();
    }
  }

  getItem(key: string): string | null {
    if (this.isBrowser) {
      return sessionStorage.getItem(key);
    }
    return null;
  }

  removeItem(key: string): void {
    if (this.isBrowser) {
      sessionStorage.removeItem(key);
    }
    if (key === 'id' || key === 'email') {
      this.syncTelemetryUser();
    }
  }

  /**
   * Derruba a sessão inteira.
   *
   * Zerar o armazenamento NÃO basta: os serviços `providedIn: 'root'` seguem
   * vivos na mesma aba com o estado em memória intacto. Por isso os ganchos do
   * `SessionResetRegistry` rodam aqui — é o que garante que a sessão de
   * impersonação e os caches por empresa morram em TODO caminho que zera a
   * sessão, e não só no `logout()`. Ver `session-reset.registry.ts`.
   *
   * Os ganchos rodam DEPOIS do wipe, de propósito: um gancho que releia o
   * armazenamento precisa enxergar a sessão já vazia.
   */
  clear(): void {
    this.clearCount++;
    if (this.isBrowser) {
      sessionStorage.clear();
    }
    // Logout / session drop — untag telemetry so subsequent errors are anonymous.
    try {
      this.telemetry.setUser(null);
    } catch {
      // Sentry may not be initialized (e.g. dev without DSN); safe to ignore.
    }
    this.resetRegistry.run();
  }

  /**
   * Guarda o que precisa atravessar um wipe da sessão (os rascunhos e o "voltar para") e devolve
   * a função que os recoloca. Mesmo idioma de `PlanIntentService.preserveAcrossSessionWipe`:
   * ler antes, recolocar depois.
   */
  preserveAcrossRelogin(): () => void {
    const kept: Array<[string, string]> = [];
    if (this.isBrowser) {
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (!key) continue;
        const keep = key === RETURN_AFTER_LOGIN_KEY || KEPT_ACROSS_EXPIRY_PREFIXES.some((p) => key.startsWith(p));
        const value = keep ? sessionStorage.getItem(key) : null;
        if (value !== null) kept.push([key, value]);
      }
    }
    return () => kept.forEach(([key, value]) => this.setItem(key, value));
  }

  /**
   * A sessão CAIU (token vencido ou 401), sem o usuário pedir: derruba tudo como `clear()`,
   * mas os rascunhos ficam e a tela de agora é lembrada para depois do login — um formulário
   * longo não se perde porque o token venceu no meio dele.
   */
  clearForExpiry(returnUrl: string | null): void {
    const userId = this.getUserId();
    const restore = this.preserveAcrossRelogin();
    this.clear();
    restore();
    const url = safeReturnUrl(returnUrl);
    if (userId && url) this.setItem(RETURN_AFTER_LOGIN_KEY, JSON.stringify({ userId, url }));
  }

  /** Lê e apaga o "voltar para": só vale para o MESMO usuário que perdeu a sessão. */
  takeReturnUrl(userId: string | null): string | null {
    const raw = this.getItem(RETURN_AFTER_LOGIN_KEY);
    if (raw === null) return null;
    this.removeItem(RETURN_AFTER_LOGIN_KEY);
    try {
      const saved = JSON.parse(raw) as { userId?: unknown; url?: unknown };
      if (!userId || saved.userId !== userId || typeof saved.url !== 'string') return null;
      return safeReturnUrl(saved.url);
    } catch {
      return null;
    }
  }

  /**
   * Quem entrou agora é `userId`: apaga os rascunhos (`rentalCreateDraft:{userId}:{companyId}`)
   * e o "voltar para" de QUALQUER outro usuário. Chamado assim que o `/auth/me` grava o id, nos
   * dois logins (OAuth e senha). Sem id, apaga todos (não há de quem guardar).
   */
  dropOtherUsersLeftovers(userId: string | null): void {
    if (!this.isBrowser) return;
    const stale: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (!key) continue;
      const prefix = KEPT_ACROSS_EXPIRY_PREFIXES.find((p) => key.startsWith(p));
      if (prefix && (!userId || key.slice(prefix.length).split(':')[0] !== userId)) stale.push(key);
      if (key === RETURN_AFTER_LOGIN_KEY && returnOwner(sessionStorage.getItem(key)) !== userId) stale.push(key);
    }
    stale.forEach((key) => this.removeItem(key));
  }

  setToken(token: string): void {
    this.setItem('token', token);
  }

  getToken(): string | null {
    return this.getItem('token');
  }

  setOnboardingCompleted(completed: boolean): void {
    this.setItem('onboardingCompleted', completed ? 'true' : 'false');
  }

  isOnboardingCompleted(): boolean {
    return this.getItem('onboardingCompleted') === 'true';
  }

  /**
   * Tour de produto — NÃO confundir com `onboardingCompleted`. Aquele é o wizard
   * obrigatório de cadastro (`pages/onboarding/`, coluna `onboardings.is_completed`);
   * este é o passeio guiado pelas funcionalidades, que o usuário pode pular.
   * Espelha o mesmo formato de gravação por simetria.
   */
  setTourSeen(seen: boolean): void {
    this.setItem('tourSeen', seen ? 'true' : 'false');
  }

  hasSeenTour(): boolean {
    return this.getItem('tourSeen') === 'true';
  }

  getUserId(): string | null {
    return this.getItem('id');
  }

  getSystemRole(): 'USER' | 'PLATFORM_ADMIN' {
    return this.getSystemRoleFromToken();
  }

  isPlatformAdmin(): boolean {
    return this.getSystemRoleFromToken() === 'PLATFORM_ADMIN';
  }

  /**
   * Reads `system_role` from the JWT payload — the JWT is HMAC-signed by the
   * backend, so the payload is trustworthy for gating admin UI surface.
   *
   * We intentionally do NOT trust `sessionStorage.systemRole` here: that key is
   * user-editable via DevTools (e.g. attacker sets it to 'PLATFORM_ADMIN' to
   * reveal the admin menu). The `sessionStorage.systemRole` cache remains for
   * display/analytics contexts, but authorization decisions come from the JWT.
   *
   * Fail-closed: any decode error or missing claim returns 'USER'. Signature is
   * not verified client-side (impossible without the HMAC secret); if the token
   * is forged the backend rejects the request with 401.
   *
   * ## Why `exp` is NOT checked here (nor in the other `*FromToken` getters)
   *
   * Comparing `exp` with `Date.now()` compares the SERVER's clock with the
   * CUSTOMER's. Tokens live one hour and carry no `iat`, so a PC whose clock or
   * timezone is off by an hour reads a token issued a second ago as expired: the
   * role becomes `null`, `roleGuard` sends the user to `/login` without any HTTP
   * call, and login lands on `/login` again — a loop no one can leave (incident
   * 2026-12-08, "Fkm login loop"). Expiry is the server's call: an expired token
   * gets 401 `TOKEN_EXPIRED`, and `error.interceptor.ts` clears the session and
   * goes to `/login`. A really expired token therefore opens the route, the
   * screen's first request is refused, and the user lands on `/login` once —
   * the FIX-0579 loop cannot come back, because the role is no longer `null`.
   * `exp` cannot be a defence either: whoever forges a payload also forges `exp`.
   */
  getSystemRoleFromToken(): 'USER' | 'PLATFORM_ADMIN' {
    if (!this.isBrowser) {
      return 'USER';
    }
    try {
      const token = sessionStorage.getItem('token');
      if (!token) {
        return 'USER';
      }
      const parts = token.split('.');
      if (parts.length !== 3) {
        return 'USER';
      }
      const payloadJson = this.base64UrlDecode(parts[1]);
      const payload = JSON.parse(payloadJson) as {
        system_role?: unknown;
      };
      return payload.system_role === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER';
    } catch {
      return 'USER';
    }
  }

  /**
   * Lê o claim `companyId` do JWT — a MESMA fonte que o backend usa para resolver
   * o tenant em `PUT /v1/companies/me` (`requireTenant()`).
   *
   * Existe porque `sessionStorage.selectedCompanyId` e o token PODEM divergir na
   * mesma sessão: `LayoutStore.selectTenant` troca a empresa selecionada e navega
   * sem pedir um token novo em `/auth/select-company/{id}`. Para uma tela que
   * apenas exibe, a divergência é cosmética; para uma que LÊ de `/companies/{id}`
   * e ESCREVE em `/companies/me`, ela significa gravar os dados de uma empresa por
   * cima de outra. Quem precisa que leitura e escrita caiam no mesmo tenant lê
   * daqui, não do sessionStorage.
   *
   * Fail-closed: token ausente ou malformado devolve `null`, e a tela trata isso
   * como "não deu para carregar" em vez de chutar uma empresa. Vencimento NÃO é
   * decidido aqui (relógio do cliente) — ver `getSystemRoleFromToken`.
   */
  getCompanyIdFromToken(): string | null {
    if (!this.isBrowser) {
      return null;
    }
    try {
      const token = sessionStorage.getItem('token');
      if (!token) {
        return null;
      }
      const parts = token.split('.');
      if (parts.length !== 3) {
        return null;
      }
      const payload = JSON.parse(this.base64UrlDecode(parts[1])) as {
        companyId?: unknown;
      };
      return typeof payload.companyId === 'string' && payload.companyId.length > 0
        ? payload.companyId
        : null;
    } catch {
      return null;
    }
  }

  /**
   * Lê o papel do usuário NA EMPRESA ATIVA a partir do claim `role` do JWT —
   * irmão de `getSystemRoleFromToken` (eixo de plataforma) e de
   * `getCompanyIdFromToken` (tenant ativo).
   *
   * FIX-0363 — existe porque `sessionStorage.selectedRole` é um ESPELHO, e um
   * espelho com dois defeitos: é editável pelo DevTools em dois cliques e fica
   * STALE. O token, ao contrário, é reemitido pelo backend em
   * `POST /auth/select-company/{id}` já com o papel da empresa nova, e é dele
   * que o servidor decide de verdade.
   *
   * Isto NÃO é a defesa: quem adulterar o espelho vê a rota abrir e leva 403 do
   * servidor, que nunca confiou nele (FIX-0360 / FIX-0361). O que se ganha é
   * coerência — a interface passa a decidir pela MESMA fonte que o backend.
   *
   * ## O caso da impersonação
   *
   * O token de "ver como empresa" NÃO tem claim `role` (o backend o omite de
   * propósito e ainda rebaixa `system_role` para USER) — ele se identifica pelo
   * claim `impersonation: true`. Sem reconhecer isso aqui, a sessão de suporte
   * deixaria de abrir qualquer rota no instante em que o guard parasse de ler o
   * `selectedRole`. O papel efetivo vem de `IMPERSONATED_ROLE`, e continua não
   * concedendo escrita nenhuma: o backend recusa toda mutação da sessão.
   *
   * Fail-closed: token ausente, malformado ou sem o claim devolve `null`, e quem
   * chama trata `null` como NEGAR. Papel desconhecido não vira permissão por
   * omissão. Vencimento NÃO é decidido aqui: com o relógio do cliente adiantado,
   * um token recém-emitido virava `null` e o `roleGuard` mandava ao `/login` em
   * laço — ver `getSystemRoleFromToken`.
   */
  getCompanyRoleFromToken(): string | null {
    if (!this.isBrowser) {
      return null;
    }
    try {
      const token = sessionStorage.getItem('token');
      if (!token) {
        return null;
      }
      const parts = token.split('.');
      if (parts.length !== 3) {
        return null;
      }
      const payload = JSON.parse(this.base64UrlDecode(parts[1])) as {
        role?: unknown;
        [key: string]: unknown;
      };
      // PRECEDÊNCIA, e ela é deliberada: o ramo da impersonação vem ANTES da
      // leitura de `role`. Hoje é indiferente, porque o token de impersonação
      // não carrega `role` (o backend o omite) — mas se algum dia carregar os
      // dois, a impersonação vence, em silêncio e sem ninguém decidir isso.
      // Quem for emitir `role` num token de impersonação decide aqui qual das
      // duas fontes manda, em vez de descobrir pela ordem das linhas.
      if (payload[IMPERSONATION_CLAIM] === true) {
        return IMPERSONATED_ROLE;
      }
      return typeof payload.role === 'string' && payload.role.length > 0 ? payload.role : null;
    } catch {
      return null;
    }
  }

  /**
   * Identidade (`sub`, `name`, `email`) lida dos claims do JWT da sessão — a mesma que o
   * backend confere (`accept-as-member` compara o e-mail do convite com o da conta do token).
   *
   * Existe porque `sessionStorage.id/name/email` só são gravados por `/auth/me`, e o caminho do
   * convite pula esse passo (a conta ainda não tem empresa; o `/me` desviaria para o onboarding
   * ou para outro tenant). Quem decide "esta aba já está logada como o convidado?" lê daqui,
   * não do espelho editável.
   *
   * Fail-closed: token ausente, malformado ou de impersonação devolve `null`. Um token de
   * suporte nunca é "a conta do convidado". Vencimento NÃO é decidido aqui (relógio do
   * cliente) — ver `getSystemRoleFromToken` e `isTokenPastExpiryByLocalClock`.
   */
  getIdentityFromToken(): { id: string | null; name: string | null; email: string | null } | null {
    if (!this.isBrowser) {
      return null;
    }
    try {
      const token = sessionStorage.getItem('token');
      if (!token) {
        return null;
      }
      const parts = token.split('.');
      if (parts.length !== 3) {
        return null;
      }
      const payload = JSON.parse(this.base64UrlDecode(parts[1])) as {
        sub?: unknown;
        name?: unknown;
        email?: unknown;
        [key: string]: unknown;
      };
      if (payload[IMPERSONATION_CLAIM] === true) {
        return null;
      }
      const text = (value: unknown): string | null =>
        typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
      return { id: text(payload.sub), name: text(payload.name), email: text(payload.email) };
    } catch {
      return null;
    }
  }

  /** E-mail da conta do token da sessão, ou `null`. Ver {@link getIdentityFromToken}. */
  getEmailFromToken(): string | null {
    return this.getIdentityFromToken()?.email ?? null;
  }

  /**
   * `true` when the token's `exp` is behind the LOCAL clock. ADVISORY ONLY: the local clock can be
   * hours off, so this must never deny a route, clear a session or redirect — that is how the
   * 2026-12-08 login loop happened (see `getSystemRoleFromToken`). It may only pick between two
   * paths that BOTH work whatever it answers, e.g. the invite page choosing "join with the tab's
   * session" vs "sign in with Google first" (a wrong answer costs one extra Google round-trip).
   */
  isTokenPastExpiryByLocalClock(): boolean {
    const token = this.getToken();
    const parts = token?.split('.') ?? [];
    if (parts.length !== 3) return false;
    try {
      const payload = JSON.parse(this.base64UrlDecode(parts[1])) as { exp?: unknown };
      return typeof payload.exp === 'number' && payload.exp * 1000 < Date.now();
    } catch {
      return false;
    }
  }

  private base64UrlDecode(input: string): string {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (padded.length % 4)) % 4;
    const base64 = padded + '='.repeat(padLength);
    const binary = atob(base64);
    // Decode UTF-8 bytes → string (handles non-ASCII claims safely).
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  }

  private syncTelemetryUser(): void {
    try {
      const id = this.getItem('id');
      const email = this.getItem('email');
      if (id) {
        this.telemetry.setUser({ id, email: email ?? undefined });
      } else {
        this.telemetry.setUser(null);
      }
    } catch {
      // Sentry not initialized — no-op.
    }
  }

}

/** Telas de entrada: voltar a elas depois do login seria um laço. */
const ENTRY_ROUTES = ['/', '/administradora', '/login', '/signup', '/oauth-success', '/landing'];

/**
 * Telas de passagem e de fluxo (troca de empresa, onboarding, convite): voltar a elas depois de
 * uma sessão vencida cairia numa tela morta. Casam o caminho e o que vem abaixo dele.
 */
const FLOW_ROUTE_PREFIXES = ['/trocando-empresa', '/onboarding', '/convite', '/invite', '/invite-onboarding'];

/**
 * Só um caminho DENTRO do app ("/alugueis/novo"), nunca outro site ("//x.com", "https://…"),
 * nem as telas de entrada ou de passagem; sem ele, o login segue para a casa de sempre.
 */
export function safeReturnUrl(url: string | null | undefined): string | null {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\')) return null;
  const path = url.split(/[?#]/)[0];
  if (ENTRY_ROUTES.includes(path)) return null;
  if (FLOW_ROUTE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  return url;
}

/** O dono do "voltar para" guardado, ou `null` quando ilegível. */
function returnOwner(raw: string | null): string | null {
  try {
    const saved = raw ? (JSON.parse(raw) as { userId?: unknown }) : null;
    return typeof saved?.userId === 'string' ? saved.userId : null;
  } catch {
    return null;
  }
}

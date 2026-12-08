import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { environment } from '../../../environments/environment';
import { BillingAccessService } from '../../services/billing-access.service';
import { SILENT_HTTP_ERRORS } from '../../services/http-errors.context';
import { IMPERSONATION_STATE_KEY } from '../../services/impersonation.context';
import { LoggerService } from '../../services/logger.service';
import { SessionService } from '../../services/session.service';
import { TOUR_TIPS, TipAction, TipId, TourTip } from './tour.types';

/** Intervalo entre duas procuras pela âncora enquanto a tela carrega. */
const ANCHOR_POLL_MS = 120;
/**
 * Quanto a dica espera a âncora aparecer. As âncoras das listas só existem depois da
 * resposta da API (o cartão do carro, a frota vazia); passado isto, a tela ficou sem dica e
 * as Novidades seguem.
 */
const ANCHOR_TIMEOUT_MS = 6000;

/** Dicas escondidas nesta aba ("Lembrar depois"), no `sessionStorage` via `SessionService`. */
const LATER_KEY = 'tipsLater';
/** Dicas desligadas para sempre ("Não mostrar mais"), no `localStorage`, por usuário. */
const OFF_KEY_PREFIX = 'mch:tips-off:';
/** "Rever o tour" no Perfil: as dicas voltam mesmo com `tourSeen` gravado no servidor. */
const REPLAY_KEY_PREFIX = 'mch:tips-replay:';

/** Só o caminho da URL: query e fragmento ficam de fora. */
function urlPath(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

/**
 * Dicas contextuais (redesenho do onboarding de 07/12): o tour numerado de nove passos virou
 * uma dica por tela, cada uma com uma ação, "Lembrar depois" e "Não mostrar mais".
 *
 * Nome deliberado: **tour**, nunca "onboarding". `onboarding` é o wizard obrigatório de
 * cadastro (`pages/onboarding/`), outra coisa, com outro ciclo de vida.
 *
 * <h4>Uma camada por visita</h4>
 * A dica é a ÚNICA camada da visita a uma tela: enquanto ela é procurada, está aberta ou já foi
 * fechada nesta visita, `holdsOverlays()` fica ligado, e o `AppShell` segura as Novidades até
 * a próxima navegação. Só uma dica por visita: o Dashboard tem duas (o resumo e o sino), e a
 * segunda espera a próxima vez que a pessoa voltar a ele.
 *
 * <h4>Onde cada escolha fica guardada</h4>
 * - "Lembrar depois" (e Esc, e tocar na ação): `sessionStorage`, por aba.
 * - "Não mostrar mais": `localStorage` chaveado pelo `sub` do token. O backend só tem um flag
 *   global (`POST /users/me/tour-seen`, lido de volta em `hasSeenTour`); guardar por dica nele
 *   pediria mudança de contrato. Quando TODAS as dicas do papel estão desligadas, o flag global
 *   é gravado, e é ele que esconde as dicas em outro aparelho.
 * - `hasSeenTour` já gravado (quem pulou o tour antigo, ou desligou todas as dicas) esconde
 *   tudo, até "Rever o tour" no Perfil.
 */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly session = inject(SessionService);
  private readonly access = inject(BillingAccessService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly logger = inject(LoggerService);

  private readonly _active = signal(false);
  private readonly _tip = signal<TourTip | null>(null);
  private readonly _action = signal<TipAction | null>(null);
  private readonly _target = signal<HTMLElement | null>(null);
  private readonly _holds = signal(false);

  /** Dica aberta. */
  readonly active = this._active.asReadonly();
  readonly tip = this._tip.asReadonly();
  /** A ação da dica aberta; `null` quando o destino dela não está na tela. */
  readonly action = this._action.asReadonly();
  /** Elemento destacado. `null` enquanto a dica não está aberta. */
  readonly target = this._target.asReadonly();
  /** A visita atual pertence a uma dica: as outras camadas (Novidades) esperam. */
  readonly holdsOverlays = this._holds.asReadonly();

  /** Caminho cuja visita já foi decidida: o efeito do shell reavalia a cada sinal lido. */
  private handledPath: string | null = null;
  /** Geração da procura em voo; uma navegação nova aposenta a anterior. */
  private generation = 0;
  /**
   * "Rever o tour" durante a impersonação: vale só nesta aba e nada é gravado, porque a
   * credencial é a do cliente (ver `canPersist()`).
   */
  private replayedInMemory = false;

  /**
   * Chamado pelo `AppShell` a cada navegação, de dentro de um `effect`: as leituras de
   * `access.loaded()` e `access.isBlocked()` aqui são o que faz o efeito voltar quando o
   * status de cobrança chega. Enquanto ele não chegou e a tela tem dica, a visita fica
   * segurada (as Novidades esperam) sem gastar a decisão.
   */
  onNavigate(url: string): void {
    if (!this.isBrowser) return;
    const path = urlPath(url);
    if (path === this.handledPath) return;

    // Outra tela: a dica da anterior sai sem gravar nada (quem navegou não escolheu).
    this.generation++;
    this.close();

    const candidates = this.eligibleTips(path);
    if (candidates.length === 0) {
      this.handledPath = path;
      this._holds.set(false);
      return;
    }

    // O paywall de bloqueio duro (`z-[70]`) fica ABAIXO do holofote (`z-[100]`): uma dica
    // aberta antes da resposta de acesso cobriria o "Ver planos".
    if (!this.access.loaded()) {
      this._holds.set(true);
      return;
    }
    this.handledPath = path;
    if (this.access.isBlocked()) {
      this._holds.set(false);
      return;
    }

    this._holds.set(true);
    void this.show(candidates[0], this.generation);
  }

  /** "Lembrar depois" e Esc: some nesta aba e volta na próxima sessão. */
  later(): void {
    const tip = this._tip();
    if (!tip) return;
    this.rememberLater(tip.id);
    this.close();
  }

  /** "Não mostrar mais": esta dica não volta. */
  never(): void {
    const tip = this._tip();
    if (!tip) return;
    this.close();
    const userKey = this.canPersist() ? this.userKey() : null;
    if (!userKey) {
      // Sem credencial própria (impersonação) ou sem `sub` no token: gravar seria marcar a
      // conta de outro ou numa chave ilegível. Vale como "Lembrar depois".
      this.rememberLater(tip.id);
      return;
    }
    const off = new Set(this.readOff(userKey));
    off.add(tip.id);
    this.writeLocal(OFF_KEY_PREFIX + userKey, JSON.stringify([...off]));

    const role = this.session.getCompanyRoleFromToken();
    const roleTips = TOUR_TIPS.filter((t) => !!role && t.roles.includes(role));
    if (roleTips.every((t) => off.has(t.id))) {
      this.removeLocal(REPLAY_KEY_PREFIX + userKey);
      this.session.setTourSeen(true);
      this.markSeenRemote();
    }
  }

  /**
   * O botão de ação: leva à ação e tira a dica desta aba, como "Lembrar depois" (tocar não é
   * pedir para nunca mais ver).
   */
  act(): void {
    const tip = this._tip();
    const action = this._action();
    const target = this._target();
    if (!tip) return;
    this.rememberLater(tip.id);
    this.close();
    if (!action) return;
    switch (action.kind) {
      case 'route':
        void this.router.navigateByUrl(action.route);
        return;
      case 'click': {
        const element = target?.matches(action.selector)
          ? target
          : target?.querySelector<HTMLElement>(action.selector);
        element?.click();
        return;
      }
      case 'press': {
        const control = this.document.querySelector<HTMLElement>(action.selector);
        control?.focus({ preventScroll: true });
        control?.click();
        return;
      }
      case 'scroll': {
        const block = this.document.querySelector<HTMLElement>(action.selector);
        if (!block) return;
        if (typeof block.scrollIntoView === 'function') {
          block.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
        if (!block.hasAttribute('tabindex')) block.setAttribute('tabindex', '-1');
        block.focus({ preventScroll: true });
        return;
      }
    }
  }

  /**
   * "Rever o tour" (Perfil): as dicas voltam, uma por tela, inclusive para quem já tinha
   * desligado todas. Não abre nada sozinho: a próxima tela com dica a mostra.
   */
  replay(): void {
    this.session.removeItem(LATER_KEY);
    const userKey = this.canPersist() ? this.userKey() : null;
    if (userKey) {
      this.removeLocal(OFF_KEY_PREFIX + userKey);
      this.writeLocal(REPLAY_KEY_PREFIX + userKey, 'true');
    } else {
      this.replayedInMemory = true;
    }
    this.handledPath = null;
  }

  /**
   * A âncora destacada saiu do DOM (a tela trocou o bloco num `resize`): procura de novo,
   * uma vez. Sem achar, a dica fecha sem gravar nada.
   */
  revalidateTarget(): void {
    const tip = this._tip();
    if (!this._active() || !tip || this._target()?.isConnected) return;
    const found = this.findAnchor(tip);
    if (!found) {
      this.close();
      return;
    }
    this._action.set(found.action);
    this._target.set(found.element);
  }

  /**
   * O shell autenticado foi destruído (logout, ou rota pública). O serviço é raiz e sobrevive
   * ao componente: sem isto, a próxima sessão nesta aba herdaria a visita "já decidida".
   */
  abandon(): void {
    this.generation++;
    this.close();
    this.handledPath = null;
    this.replayedInMemory = false;
    this._holds.set(false);
  }

  // ---- Internals -------------------------------------------------------

  private async show(tip: TourTip, generation: number): Promise<void> {
    const deadline = Date.now() + ANCHOR_TIMEOUT_MS;
    let found = this.findAnchor(tip);
    while (!found && Date.now() < deadline) {
      await this.wait(ANCHOR_POLL_MS);
      if (generation !== this.generation) return;
      found = this.findAnchor(tip);
    }
    if (generation !== this.generation) return;
    if (!found) {
      this.logger.warn('[tour] âncora da dica ausente; tela sem dica', { tip: tip.id });
      this._holds.set(false);
      return;
    }

    this.centre(found.element);
    await this.nextFrame();
    if (generation !== this.generation || !found.element.isConnected) return;

    this._tip.set(tip);
    this._action.set(found.action);
    this._target.set(found.element);
    this._active.set(true);
  }

  private findAnchor(tip: TourTip): { element: HTMLElement; action: TipAction | null } | null {
    for (const anchor of tip.anchors) {
      const element = this.document.querySelector<HTMLElement>(anchor.selector);
      if (!element) continue;
      if (anchor.when && !this.document.querySelector(anchor.when)) continue;
      const action = anchor.action;
      // Ação sem o bloco ou o controle na tela (o checklist desligado ou já concluído): a dica
      // sai sem botão de ação, em vez de um botão que não leva a lugar algum.
      if (
        (action?.kind === 'scroll' || action?.kind === 'press') &&
        !this.document.querySelector(action.selector)
      ) {
        return { element, action: null };
      }
      return { element, action };
    }
    return null;
  }

  /**
   * Quem vê dica: dono e gerente, numa sessão de empresa (token ACCESS), fora da sessão de
   * suporte e do admin da plataforma. O motorista continua sem: o tour antigo também nunca
   * abria para ele (só disparava no `/dashboard`, que é da frota).
   */
  private eligibleTips(path: string): readonly TourTip[] {
    const onPath = TOUR_TIPS.filter((tip) => tip.path === path);
    if (onPath.length === 0) return [];
    if (this.session.isPlatformAdmin()) return [];
    if (!this.isAccessSession()) return [];
    const role = this.session.getCompanyRoleFromToken();
    if (role !== 'OWNER' && role !== 'MANAGER') return [];
    if (this.isImpersonating() && !this.replayedInMemory) return [];

    const userKey = this.userKey();
    const replayed =
      this.replayedInMemory || (!!userKey && this.readLocal(REPLAY_KEY_PREFIX + userKey) === 'true');
    if (this.session.hasSeenTour() && !replayed) return [];

    const off = new Set(userKey && this.canPersist() ? this.readOff(userKey) : []);
    const later = new Set(this.readLater());
    return onPath.filter(
      (tip) => tip.roles.includes(role) && !off.has(tip.id) && !later.has(tip.id),
    );
  }

  private rememberLater(id: TipId): void {
    const later = new Set(this.readLater());
    later.add(id);
    this.session.setItem(LATER_KEY, JSON.stringify([...later]));
  }

  private readLater(): string[] {
    return this.parseList(this.session.getItem(LATER_KEY));
  }

  private readOff(userKey: string): string[] {
    return this.parseList(this.readLocal(OFF_KEY_PREFIX + userKey));
  }

  private parseList(raw: string | null): string[] {
    if (!raw) return [];
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }

  /** `sub` do token, a mesma identidade que o backend confere. `null` em impersonação. */
  private userKey(): string | null {
    return this.session.getIdentityFromToken()?.id ?? null;
  }

  // `localStorage` pode lançar (modo privado, armazenamento desligado): a dica é um extra e
  // nunca derruba a tela. Mesma guarda de `theme.service.ts`.
  private readLocal(key: string): string | null {
    try {
      return this.document.defaultView?.localStorage.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private writeLocal(key: string, value: string): void {
    try {
      this.document.defaultView?.localStorage.setItem(key, value);
    } catch {
      // Sem armazenamento: a escolha vale até o fim da sessão, por `close()`.
    }
  }

  private removeLocal(key: string): void {
    try {
      this.document.defaultView?.localStorage.removeItem(key);
    } catch {
      // idem
    }
  }

  /**
   * Traz o alvo para a vista ANTES de medir. `behavior: 'instant'` é obrigatório: um scroll
   * suave ainda estaria andando no quadro seguinte, que é quando o holofote mede.
   */
  private centre(element: HTMLElement): void {
    if (typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private nextFrame(): Promise<void> {
    const view = this.document.defaultView;
    if (!view?.requestAnimationFrame) return this.wait(0);
    return new Promise((resolve) => view.requestAnimationFrame(() => resolve()));
  }

  /**
   * Gravar pede a credencial do próprio usuário. Na impersonação o token é o do cliente:
   * gravar marcaria a conta DELE. E o token TEMPORALLY não alcança `/users/me/tour-seen`.
   */
  private canPersist(): boolean {
    return !this.isImpersonating() && this.isAccessSession();
  }

  /** Mesma leitura de `LayoutStore.isImpersonating()`: a chave de sessão. */
  private isImpersonating(): boolean {
    return this.session.getItem(IMPERSONATION_STATE_KEY) !== null;
  }

  /** Token de empresa (ACCESS), o único que alcança `/users/me/tour-seen`. */
  private isAccessSession(): boolean {
    return this.session.getCompanyIdFromToken() !== null;
  }

  private close(): void {
    this._active.set(false);
    this._tip.set(null);
    this._action.set(null);
    this._target.set(null);
  }

  /**
   * Único ponto de contato com o backend. `SILENT_HTTP_ERRORS`: a rede falhando não pode
   * subir um toast de erro por uma chamada que a pessoa nem pediu; a gravação local já valeu.
   */
  private markSeenRemote(): void {
    this.http
      .post<void>(
        `${environment.apiUrl}/users/me/tour-seen`,
        {},
        { context: new HttpContext().set(SILENT_HTTP_ERRORS, true) },
      )
      .subscribe({
        error: (error: unknown) => {
          this.logger.warn('[tour] não foi possível registrar tour-seen no backend', { error });
        },
      });
  }
}

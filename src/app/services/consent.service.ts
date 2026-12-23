import { DOCUMENT, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { analyticsCookieNames, expiryAssignments } from './analytics-cookies';

/**
 * Consentimento para o Google Analytics 4.
 *
 * <h4>Por que o servico existe, e nao so um booleano</h4>
 * Nada do Google entra na pagina antes do aceite: quem carrega a tag e
 * `public/gtag-init.js`, que le a escolha gravada no inicio de cada carga. Este
 * servico e o unico lugar que MUDA a escolha, nos dois sentidos, e avisa aquele
 * arquivo por `window.setAnalyticsConsent`. Um segundo caminho para o mesmo aviso
 * e como as duas metades divergem.
 *
 * <h4>localStorage, e nao sessionStorage</h4>
 * Diferente da intencao de plano, a escolha de consentimento NAO pode morrer com
 * a aba: perguntar de novo a cada visita e, alem de irritante, discutivel do
 * ponto de vista de consentimento informado. Ela persiste ate ser revogada.
 *
 * <h4>Revogar faz parte do contrato</h4>
 * A politica de privacidade afirma que da para revogar. `revoke()` e o que torna
 * essa frase verdadeira: desliga o envio na mesma visita, APAGA os cookies que o GA4
 * ja gravou, e reabre o banner. Sem isso, o documento voltaria a prometer algo
 * que o produto nao faz.
 *
 * Desligar a tag interrompe a coleta dali para a frente e NAO faz
 * limpeza retroativa — um `_ga` gravado num aceite anterior sobreviveria a
 * revogacao. Por decisao do dono, revogar limpa, e recusar tambem. Ver
 * `analytics-cookies.ts` para por que apagar cookie de terceiro dominio falha em silencio.
 */
export type ConsentDecision = 'granted' | 'denied';

/** A mesma chave e lida por `public/gtag-init.js`. */
const KEY = 'analyticsConsent';

type AnalyticsWindow = { setAnalyticsConsent?: (granted: boolean) => void };

@Injectable({ providedIn: 'root' })
export class ConsentService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _decision = signal<ConsentDecision | null>(this.read());

  /** `null` enquanto a pessoa ainda nao decidiu — e o que faz o banner aparecer. */
  readonly decision = this._decision.asReadonly();
  readonly undecided = computed(() => this._decision() === null);

  accept(): void {
    this.apply('granted');
  }

  /** Um `_ga` de um aceite antigo pode estar la com a escolha ja perdida: recusar tambem limpa. */
  reject(): void {
    this.apply('denied');
    this.clearAnalyticsCookies();
  }

  /**
   * Volta ao estado indeciso: tag desligada, cookies do GA4 apagados, banner de
   * novo na tela.
   *
   * Devolve os nomes que SOBRARAM depois da tentativa — vazio e o caso normal.
   * Devolver em vez de engolir e o que permite ao chamador (e ao spec) provar a
   * limpeza LENDO o cookie, em vez de confiar que a chamada aconteceu.
   */
  revoke(): string[] {
    this.write(null);
    this.tellTag(false);
    const remaining = this.clearAnalyticsCookies();
    this._decision.set(null);
    return remaining;
  }

  /**
   * Expira todo cookie de analytics presente, cobrindo as variantes de dominio e
   * o path raiz, e RELE o `document.cookie` para dizer o que sobrou.
   *
   * A releitura e o ponto: uma expiracao com o `domain` errado nao apaga nada e
   * nao lanca — sem conferir depois, a limpeza seria uma suposicao.
   */
  private clearAnalyticsCookies(): string[] {
    if (!this.isBrowser) return [];
    const hostname = this.document.defaultView?.location.hostname ?? '';
    for (const name of analyticsCookieNames(this.document.cookie)) {
      for (const assignment of expiryAssignments(name, hostname)) {
        this.document.cookie = assignment;
      }
    }
    return analyticsCookieNames(this.document.cookie);
  }

  private apply(decision: ConsentDecision): void {
    this.write(decision);
    this.tellTag(decision === 'granted');
    this._decision.set(decision);
  }

  /** Fora do host de producao (e no prerender) a tag nao existe: nao ha o que avisar. */
  private tellTag(granted: boolean): void {
    if (!this.isBrowser) return;
    (this.document.defaultView as AnalyticsWindow | null)?.setAnalyticsConsent?.(granted);
  }

  private read(): ConsentDecision | null {
    if (!this.isBrowser) return null;
    try {
      const stored = this.document.defaultView?.localStorage.getItem(KEY);
      return stored === 'granted' || stored === 'denied' ? stored : null;
    } catch {
      // localStorage pode lancar (modo privado, storage desabilitado). Sem
      // registro, a pessoa e tratada como indecisa — ninguem e rastreado por erro.
      return null;
    }
  }

  private write(decision: ConsentDecision | null): void {
    if (!this.isBrowser) return;
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) return;
      if (decision === null) storage.removeItem(KEY);
      else storage.setItem(KEY, decision);
    } catch {
      // Ver `read()`: falhar ao gravar nao pode quebrar a tela. O efeito e que a
      // pessoa sera perguntada de novo, que e o lado seguro do erro.
    }
  }
}

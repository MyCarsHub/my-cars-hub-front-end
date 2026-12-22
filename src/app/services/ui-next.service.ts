import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  Injector,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';

import { FeatureFlagsService } from './feature-flags.service';

/** Classe do `<html>` que liga a variante `next:` e os tokens `.ui-next` de `styles.css`. */
export const UI_NEXT_CLASS = 'ui-next';

/**
 * O visual novo está ligado? Único lugar que põe e tira a classe `ui-next` do `<html>`.
 *
 * Vale só enquanto uma casca AUTENTICADA existe (`AppShell` e a do proprietário) e a conta tem a
 * chave: landing, blog, login e o HTML do servidor nunca o recebem. Mesmo contrato de
 * `ThemeService.holdDark`: quem entra recebe a função que sai.
 *
 * A maioria dos componentes NÃO precisa deste serviço: muda por token e, na exceção, por classe
 * `next:` (ver o topo de `styles.css`). Injete-o só quando a ESTRUTURA muda
 * (`@if (ui.on())`). Só código preguiçoso o importa.
 */
@Injectable({ providedIn: 'root' })
export class UiNext {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  /**
   * As chaves são resolvidas SOB DEMANDA: elas trazem o `HttpClient` (pela sessão de suporte), e
   * um componente compartilhado fora da casca não pode passar a exigi-lo só para saber que o
   * visual novo está desligado.
   */
  private readonly injector = inject(Injector);
  private readonly shells = signal(0);

  readonly on = computed(
    () => this.shells() > 0 && this.injector.get(FeatureFlagsService).newInterface(),
  );

  constructor() {
    // A chave mudou com a casca viva (o `/auth/me` da carga ou da troca de empresa respondeu).
    if (this.isBrowser) effect(() => this.paint());
  }

  /** Uma casca subiu: pinta na hora, antes do primeiro quadro dela. Devolve quem sai (idempotente). */
  enterShell(): () => void {
    if (!this.isBrowser) return () => undefined;
    this.shells.update((n) => n + 1);
    this.paint();
    let left = false;
    return () => {
      if (left) return;
      left = true;
      this.shells.update((n) => n - 1);
      this.paint();
    };
  }

  private paint(): void {
    this.root.classList.toggle(UI_NEXT_CLASS, this.on());
  }
}

/**
 * Para o construtor de uma casca autenticada: o visual novo vale enquanto ela existir. No
 * construtor, e não no `ngOnInit`, para os filhos já nascerem com o valor certo. Precisa de
 * contexto de injeção.
 */
export function uiNextWhileAlive(): void {
  inject(DestroyRef).onDestroy(inject(UiNext).enterShell());
}

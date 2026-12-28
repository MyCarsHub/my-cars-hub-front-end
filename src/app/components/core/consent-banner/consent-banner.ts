import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';

import { ConsentService } from '../../../services/consent.service';
import { LayoutStore } from '../layouts/layout.store';

/** O `duration-change` do cartão. */
const LEAVE_MS = 220;

/**
 * Banner de consentimento do Google Analytics 4.
 *
 * <h4>O texto</h4>
 * Diz o minimo honesto e verificavel: qual ferramenta, para que, que grava
 * cookie, que so liga com aceite, e que da para recusar e seguir navegando. Sem
 * nenhuma afirmacao juridica que o produto nao possa sustentar — a politica de
 * privacidade e quem detalha, e o link vai para la.
 *
 * <h4>Um cartao solto, sempre escuro</h4>
 * Mesma cor, sombra e letra da barra de baixo, em toda pagina, clara ou escura: por isso leva os
 * tokens com ele (`ui-next dark`) em vez de herdar os da pagina. Os botoes sao classes e nao o
 * `appButton`, e nao ha `app-icon`: este componente mora no pacote inicial de todo mundo.
 *
 * <h4>Por que ele reserva espaco em vez de so flutuar</h4>
 * Ele e `fixed`, e no telefone ocupa quase a largura toda. Sem reservar altura, cobriria o fim do
 * documento, inclusive o rodape, onde mora o link da propria politica. Ja perdemos um node inteiro
 * para um botao `fixed` cobrindo o preco anual no telefone (FIX-0295).
 *
 * A caixa de fora e transparente e tem as margens do cartao: a altura DELA e o que se reserva. Fica
 * acima da barra de baixo (`--dock-h`, que ja traz 12px de respiro) ou, sem barra, da area segura;
 * quem le a variavel soma essas duas por conta propria.
 */
@Component({
  selector: 'app-consent-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (visible()) {
      <div
        #box
        class="ui-next dark pointer-events-none fixed inset-x-0 bottom-[calc(var(--dock-h,calc(env(safe-area-inset-bottom)_+_0.75rem))-0.75rem)] z-[35] p-3 font-body sm:right-auto sm:w-106 lg:p-6 lg:in-[.app-shell-active]:left-(--sidebar-w)"
        [style.--sidebar-w]="layout.sidebarWidth()"
        role="dialog"
        aria-modal="false"
        aria-labelledby="consent-title"
        data-consent-banner
      >
        <div
          class="enter-up pointer-events-auto rounded-card bg-[color-mix(in_srgb,var(--color-surface-strong)_40%,var(--color-surface))] p-4 shadow-xl transition-opacity duration-change [--enter-ms:340ms] [--enter-y:24px]"
          [class]="leaving() ? 'opacity-0' : ''"
          [inert]="leaving()"
          data-consent-card
        >
          <div class="flex items-center justify-between gap-3">
            <h2 id="consent-title" class="text-2xl font-medium tracking-tight text-fg">Cookies</h2>
            <a
              routerLink="/politica-de-privacidade"
              class="-my-1.5 inline-flex min-h-11 items-center rounded-lg text-sm text-fg-soft underline underline-offset-4 hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-400"
              >Política de privacidade</a
            >
          </div>
          <p class="mt-1 text-dock text-fg-soft">
            O Google Analytics grava um cookie para vermos como o site é usado. Só liga se você
            aceitar.
          </p>
          <div class="mt-3 flex gap-2">
            <button
              type="button"
              class="press min-h-12 flex-1 rounded-full bg-surface-strong text-base font-semibold text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400"
              (click)="choose(false)"
              data-consent-reject
            >
              Recusar
            </button>
            <button
              type="button"
              class="press min-h-12 flex-1 rounded-full bg-primary-500 text-base font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400"
              (click)="choose(true)"
              data-consent-accept
            >
              Aceitar
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConsentBanner {
  protected readonly consent = inject(ConsentService);
  protected readonly layout = inject(LayoutStore);

  /** A escolha já foi gravada e o cartão está saindo. */
  protected readonly leaving = signal(false);

  /**
   * Com o drawer do celular aberto o banner sai da tela: ele fica acima do drawer e cobria o
   * rodapé dele (Suporte, Perfil). Sair da tela não decide nada — o consentimento continua
   * pendente e o banner volta quando o drawer fecha. Subir o z do drawer não serviria: o
   * holofote do tour (mesmo z do drawer, depois no DOM) precisa continuar por cima dele.
   */
  protected readonly visible = computed(
    () => (this.consent.undecided() || this.leaving()) && !this.layout.isMobileOpen(),
  );

  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /**
   * A caixa do banner, quando está na tela. A altura dela vai para `--consent-banner-h` no
   * `<html>`: o `body` (styles.css), a rolagem do shell, o login, os avisos e o FAB somam esta
   * variável para o fim de tudo ficar acima do cartão. O z (35) fica abaixo de diálogos e sheets
   * (40/50), que cobrem o banner em vez de serem cobertos, e acima do FAB, da barra de baixo e da
   * sidebar fixa (30).
   */
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');
  private observer: ResizeObserver | null = null;
  private leaveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const open = this.consent.undecided();
      if (!this.isBrowser) return;
      this.document.body.classList.toggle('has-consent-banner', open);
    });

    effect(() => {
      // Saindo, o espaço já volta para a página.
      const el = this.consent.undecided() ? this.box()?.nativeElement : undefined;
      if (!this.isBrowser) return;
      this.observer?.disconnect();
      this.observer = null;
      if (!el) {
        this.publishHeight(null);
        return;
      }
      this.publishHeight(el.getBoundingClientRect().height);
      if (typeof ResizeObserver === 'function') {
        this.observer = new ResizeObserver(() =>
          this.publishHeight(el.getBoundingClientRect().height),
        );
        this.observer.observe(el, { box: 'border-box' });
      }
    });

    inject(DestroyRef).onDestroy(() => {
      this.observer?.disconnect();
      clearTimeout(this.leaveTimer);
      if (this.isBrowser) this.publishHeight(null);
    });
  }

  /** A escolha vale na hora; só o cartão demora a sair (e sai na hora com menos movimento). */
  protected choose(accepted: boolean): void {
    const view = this.document.defaultView;
    if (view?.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      this.leaving.set(true);
      this.leaveTimer = setTimeout(() => this.leaving.set(false), LEAVE_MS);
    }
    if (accepted) this.consent.accept();
    else this.consent.reject();
  }

  private publishHeight(px: number | null): void {
    const style = this.document.documentElement.style;
    if (px === null) style.removeProperty('--consent-banner-h');
    else style.setProperty('--consent-banner-h', `${Math.ceil(px)}px`);
  }
}

import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  type Type,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { isAdminAreaUrl } from '../../../pages/admin/shell/admin-menu';
import { injectAdminNav } from '../../../pages/admin/shell/admin-nav';
import { SessionService } from '../../../services/session.service';
import { UiNext } from '../../../services/ui-next.service';
import type { NavCreate, NavItem } from '../../sidebar/nav-items';
import { injectNavMenu } from '../../sidebar/nav-menu';
import { LayoutStore } from '../layouts/layout.store';
import { Dock, DockAction, dockPlaces } from './dock';
import { DOCK_SPACE, DockStore } from './dock.store';
import type { MenuArea } from './menu-plan';

/**
 * Telas com o próprio rodapé de ação: criar, editar, a captura da vistoria, os passos de cadastro e
 * do contrato, e o "Salvar preços" do admin. Nelas a barra sai, para haver uma ação só embaixo do polegar.
 */
const OWN_FOOTER =
  /^\/(?:onboarding|adicionar-locadora|configuracoes\/contratos|admin\/preco-multas)(?:\/|$)|\/(?:novo|nova|editar|captura)$/;

export function hasOwnFooter(url: string): boolean {
  return OWN_FOOTER.test(url.split(/[?#]/, 1)[0]);
}

/** O que se cria na página aberta: só na lista dela, nunca no detalhe de um registro. */
export function createFor(items: readonly NavItem[], url: string): NavCreate | null {
  const path = url.split(/[?#]/, 1)[0];
  const page = items
    .flatMap((item) => [item, ...(item.children ?? [])])
    .find((item) => item.route === path);
  return page?.create ?? null;
}

/**
 * A barra de baixo dentro da casca do app: escolhe o menu (empresa ou administração), diz onde a
 * pessoa está e abre a folha com o menu inteiro. Só no visual novo e abaixo de `lg`.
 *
 * A folha também é dela, e não depende da barra: quem abre o menu numa tela com rodapé próprio (o ☰,
 * "Trocar de empresa") chega à mesma folha. Vem num pedaço próprio do build, pedido com a barra.
 *
 * Publica `--dock-h` no `<html>` enquanto está na tela: é por ele que o conteúdo que rola termina
 * acima dela (e, com isso, o que gruda no pé da rolagem) e que os avisos sobem. `--action-bar-pb`
 * tira da barra de ação da página o respiro da área segura, que passa a ser desta.
 */
@Component({
  selector: 'app-shell-dock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dock, NgComponentOutlet],
  host: { class: 'contents' },
  template: `
    @if (shown()) {
      <app-dock
        class="absolute inset-x-0 bottom-0 z-30"
        [places]="places()"
        [action]="action()"
        [menuOpen]="layout.isMobileOpen()"
        (menuClick)="layout.openMobile()"
        (actionClick)="store.offer()?.run()"
      />
    }
    @if (menuOpen()) {
      <ng-container *ngComponentOutlet="sheet(); inputs: sheetInputs()" />
    }
  `,
})
export class ShellDock {
  /** "Teste · N dias" do bloco da empresa. */
  readonly trialLabel = input<string | null>(null);

  protected readonly layout = inject(LayoutStore);
  protected readonly store = inject(DockStore);
  private readonly ui = inject(UiNext);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly root = inject(DOCUMENT).documentElement;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      // A rota de passagem da troca de empresa: a barra espera a página de verdade.
      filter((url) => !url.startsWith('/trocando-empresa')),
    ),
    { initialValue: this.router.url },
  );

  private readonly company = injectNavMenu();
  private readonly admin = injectAdminNav();
  private readonly items = computed<readonly NavItem[]>(() =>
    isAdminAreaUrl(this.url()) ? this.admin() : this.company.items(),
  );

  protected readonly places = computed(() => dockPlaces(this.items(), this.url()));

  /** Sem lugar nenhum (sessão sem papel de empresa) não há barra: o ☰ do topo já é o menu. */
  protected readonly shown = computed(
    () =>
      this.ui.on() &&
      this.layout.isMobile() &&
      !hasOwnFooter(this.url()) &&
      this.session.isOnboardingCompleted() &&
      this.places().length > 0,
  );

  protected readonly action = computed<DockAction | null>(() => {
    const offer = this.store.offer();
    return offer ? { label: offer.label() } : createFor(this.items(), this.url());
  });

  protected readonly menuOpen = computed(
    () => this.ui.on() && this.layout.isMobile() && this.layout.isMobileOpen(),
  );
  protected readonly sheet = signal<Type<unknown> | null>(null);
  protected readonly sheetInputs = computed(() => {
    const area: MenuArea = isAdminAreaUrl(this.url())
      ? 'admin'
      : this.company.role() === 'DRIVER'
        ? 'driver'
        : 'company';
    return {
      area,
      items: area === 'admin' ? this.admin() : this.company.pages(),
      url: this.url(),
      trialLabel: this.trialLabel(),
    };
  });

  constructor() {
    effect(() => {
      if ((this.shown() || this.menuOpen()) && !untracked(this.sheet)) this.loadSheet();
    });
    effect(() => this.publish(this.shown()));
    inject(DestroyRef).onDestroy(() => this.publish(false));
  }

  private loadSheet(): void {
    import('./menu-sheet').then(
      (m) => this.sheet.set(m.MenuSheet),
      // Sem rede: o botão não fica preso em "aberto", e o próximo toque pede de novo.
      () => this.layout.closeMobile(),
    );
  }

  private publish(shown: boolean): void {
    this.store.visible.set(shown);
    const style = this.root.style;
    if (shown) {
      style.setProperty('--dock-h', DOCK_SPACE);
      style.setProperty('--action-bar-pb', '0px');
    } else {
      style.removeProperty('--dock-h');
      style.removeProperty('--action-bar-pb');
    }
  }
}

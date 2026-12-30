import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  Renderer2,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, NgOptimizedImage } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { LayoutStore, SwitcherEntry } from '../../components/core/layouts/layout.store';
import { PopupMotion } from '../../components/core/popup-motion/popup-motion';
import { AuthService } from '../../services/auth.service';
import { SessionService } from '../../services/session.service';
import { holdDarkWhileAlive } from '../../services/theme.service';
import { uiNextWhileAlive } from '../../services/ui-next.service';
import { initials } from '../../utils/owners-view';
import { focusLeft, isSheetViewport, trapTab } from './owner-account-focus';
import { OWNER_NAV } from './owner-area-nav';
import { OwnerNavIcon } from './owner-nav-icon';

/**
 * Shell PRÓPRIO da área do proprietário (`VEHICLE_OWNER`). Não é o `AppShell`: aquele monta
 * sidebar, sino, avisos, tour e paywall, e cada um chama uma API que o backend recusa a este
 * papel. Aqui só há o que ele usa: as quatro abas e a conta (trocar de perfil e sair). É escura
 * sempre, como a jornada do convite que leva até ela.
 *
 * Celular primeiro: barra de abas embaixo, no alcance do polegar, com a área segura do iPhone.
 * A partir de `lg` as mesmas abas sobem para o topo e o conteúdo ocupa a largura toda.
 */
@Component({
  selector: 'app-owner-area-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [NgOptimizedImage, RouterOutlet, RouterLink, RouterLinkActive, OwnerNavIcon, PopupMotion],
  host: {
    class: 'owner-area dark block min-h-dvh bg-canvas text-fg antialiased',
  },
  styleUrl: './owner-area.css',
  template: `
    <a
      href="#owner-main"
      class="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50
             focus:rounded-xl focus:bg-surface focus:px-4 focus:py-2 focus:text-sm"
      >Pular para o conteúdo</a
    >

    <header
      class="sticky top-0 z-30 bg-canvas/85 backdrop-blur-xl pt-[env(safe-area-inset-top)]"
      data-owner-header
    >
      <div class="flex h-16 items-center gap-3 px-4 lg:h-[72px] lg:px-8">
        <!-- A marca sempre no topo, nas duas cores do app (o mesmo SVG da sidebar da locadora). -->
        <a
          routerLink="/proprietario"
          class="owner-press flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl lg:flex-none
                 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          aria-label="MyCarsHub, início da área do proprietário"
          data-owner-logo
        >
          <img
            ngSrc="svg/logo-my-cars-hub-complete-dark.svg"
            width="151"
            height="20"
            priority
            alt=""
            class="h-5 w-auto"
          />
          <span
            class="hidden truncate rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-fg-muted sm:inline"
            >Proprietário</span
          >
        </a>

        <nav aria-label="Área do proprietário" class="hidden lg:flex flex-1 justify-center">
          <ul class="flex items-center gap-1 rounded-2xl bg-surface p-1">
            @for (item of nav; track item.route) {
              <li>
                <a
                  [routerLink]="item.route"
                  routerLinkActive="bg-canvas text-fg shadow-[0_1px_2px_rgb(0_0_0/0.12)] dark:bg-surface-strong"
                  [routerLinkActiveOptions]="{ exact: item.exact }"
                  ariaCurrentWhenActive="page"
                  class="owner-press flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold
                         text-fg-muted hover:text-fg focus-visible:outline-none
                         focus-visible:ring-2 focus-visible:ring-primary-500"
                  [attr.data-owner-tab]="item.icon"
                >
                  <app-owner-nav-icon [name]="item.icon" />
                  {{ item.label }}
                </a>
              </li>
            }
          </ul>
        </nav>

        <div class="flex items-center gap-2">
          <div class="relative">
            <button
              #accountTrigger
              type="button"
              (click)="toggleAccount()"
              [attr.aria-expanded]="accountOpen()"
              aria-controls="owner-account-menu"
              [attr.aria-label]="'Conta de ' + userName()"
              data-owner-account
              class="owner-press flex size-11 items-center justify-center rounded-full bg-surface-strong
                     text-[13px] font-bold text-fg focus-visible:outline-none focus-visible:ring-2
                     focus-visible:ring-primary-500"
            >
              <span aria-hidden="true">{{ userInitials() }}</span>
            </button>
          </div>
        </div>
      </div>
    </header>

    <!--
      Fora do <header> de propósito: o desfoque do cabeçalho (backdrop-filter) vira o bloco de
      referência de todo "fixed" dentro dele, e a folha do celular grudaria no cabeçalho.
    -->
    @if (accountOpen()) {
      <div
        appPopupMotion="veil"
        class="owner-backdrop fixed inset-0 z-40 bg-black/45 backdrop-blur-sm lg:bg-transparent lg:backdrop-blur-none"
        aria-hidden="true"
        (click)="closeAccount(true)"
      ></div>
      <div
        #accountMenu
        appPopupMotion="popup"
        [popupFrom]="accountTrigger"
        id="owner-account-menu"
        role="dialog"
        [attr.aria-modal]="menuModal() ? 'true' : null"
        (keydown)="onMenuKeydown($event)"
        (focusout)="onMenuFocusOut($event)"
        aria-labelledby="owner-account-title"
        class="owner-menu fixed inset-x-0 bottom-0 z-50 rounded-t-[28px] bg-surface px-3 pt-3
               pb-[calc(1rem+env(safe-area-inset-bottom))]
               shadow-[0_-12px_40px_rgb(0_0_0/0.35)]
               lg:inset-x-auto lg:bottom-auto lg:right-8 lg:top-[calc(4.5rem+env(safe-area-inset-top))] lg:w-80
               lg:rounded-3xl lg:p-2 lg:shadow-[0_12px_32px_rgb(0_0_0/0.28),0_2px_6px_rgb(0_0_0/0.12)]"
      >
        <div class="mx-auto mb-2 h-1.5 w-10 rounded-full bg-surface-strong lg:hidden" aria-hidden="true"></div>
        <div class="flex items-center gap-3 px-3 pb-3 pt-2">
          <span
            class="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-strong
                   text-[13px] font-bold text-fg"
            aria-hidden="true"
            >{{ userInitials() }}</span
          >
          <span class="min-w-0">
            <span id="owner-account-title" class="block truncate text-base font-semibold text-fg">{{
              userName()
            }}</span>
            <span class="block truncate text-[13px] text-fg-subtle">
              Proprietário · {{ currentCompanyName() }}
            </span>
          </span>
        </div>

        @if (otherProfiles().length > 0) {
          <p class="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">
            Outros perfis
          </p>
          <ul>
            @for (p of otherProfiles(); track p.id) {
              <li>
                <button
                  type="button"
                  (click)="switchTo(p)"
                  [disabled]="layout.switchingTenantId() !== null"
                  data-owner-switch
                  class="owner-press flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2.5
                         text-left hover:bg-canvas disabled:opacity-60
                         focus-visible:outline-none focus-visible:ring-2
                         focus-visible:ring-primary-500"
                >
                  <span
                    class="flex size-9 shrink-0 items-center justify-center rounded-xl
                           bg-canvas text-xs font-semibold text-fg-body"
                    aria-hidden="true"
                    >{{ p.initial }}</span
                  >
                  <span class="min-w-0">
                    <span class="block truncate text-[15px] font-medium text-fg">{{ p.name }}</span>
                    <span class="block truncate text-[13px] text-fg-subtle">{{ p.roleLabel }}</span>
                  </span>
                </button>
              </li>
            }
          </ul>
        }

        <button
          type="button"
          (click)="logout()"
          data-owner-logout
          class="owner-press mt-1 flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left
                 text-[15px] font-semibold text-fg-body hover:bg-canvas
                 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12l-3-3m0 6 3-3" />
          </svg>
          Sair
        </button>
      </div>
    }

    <main
      id="owner-main"
      tabindex="-1"
      class="mx-auto w-full max-w-[1440px] px-4 pt-2 pb-[calc(7rem+env(safe-area-inset-bottom))]
             lg:px-8 lg:pt-6 lg:pb-12 focus:outline-none"
    >
      <!--
        Uma "volta" por empresa: trocar de perfil entre DOIS proprietários termina na mesma URL
        (/proprietario), o roteador reaproveita a tela e os dados ficariam os da empresa anterior.
        A chave é a empresa da sessão; mudou, a tela é recriada e busca de novo.
      -->
      @for (key of [tenantKey()]; track key) {
        <router-outlet />
      }
    </main>

    <nav
      aria-label="Área do proprietário"
      class="fixed inset-x-0 bottom-0 z-30 bg-canvas/85 backdrop-blur-xl lg:hidden
             pb-[env(safe-area-inset-bottom)]"
      data-owner-tabbar
    >
      <ul class="grid grid-cols-4 px-2 pt-1.5">
        @for (item of nav; track item.route) {
          <li>
            <a
              [routerLink]="item.route"
              routerLinkActive="is-active text-primary-700 dark:text-primary-400"
              [routerLinkActiveOptions]="{ exact: item.exact }"
              ariaCurrentWhenActive="page"
              class="owner-tab group flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl
                     text-fg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset
                     focus-visible:ring-primary-500"
            >
              <span
                class="owner-tab-pill flex h-8 w-14 items-center justify-center rounded-full
                       group-[.is-active]:bg-primary-500/15"
              >
                <app-owner-nav-icon [name]="item.icon" />
              </span>
              <span class="text-[11px] font-semibold leading-none">{{ item.label }}</span>
            </a>
          </li>
        }
      </ul>
    </nav>
  `,
})
export class OwnerAreaShell {
  protected readonly layout = inject(LayoutStore);
  private readonly session = inject(SessionService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly renderer = inject(Renderer2);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly accountTrigger = viewChild<ElementRef<HTMLButtonElement>>('accountTrigger');
  private readonly accountMenu = viewChild<ElementRef<HTMLElement>>('accountMenu');
  private stopEscape: (() => void) | null = null;

  constructor() {
    // A área do proprietário é escura SEMPRE, seja qual for a escolha salva (até "Automático"
    // e "Claro"): segura o escuro no `<html>` enquanto existir e solta ao sair (logout, troca
    // de perfil). A escolha da pessoa não é tocada; ela volta a valer no `AppShell`.
    holdDarkWhileAlive();
    uiNextWhileAlive();
    // Como no `AppShell`: é daqui que vem o nome do acesso da equipe ("Financeiro") em "Outros perfis".
    this.layout.ensureMembershipsLoaded();
    inject(DestroyRef).onDestroy(() => this.stopEscape?.());
  }

  protected readonly nav = OWNER_NAV;
  protected readonly accountOpen = signal(false);
  /** Celular: o menu é uma folha modal (Tab preso nela); computador: balão que fecha no foco fora. */
  protected readonly menuModal = signal(false);

  protected readonly userName = computed(() => this.session.getItem('name') || 'Sua conta');
  protected readonly userInitials = computed(() => initials(this.userName()));
  /** Empresa da sessão: a chave que recria as telas na troca de perfil. */
  protected readonly tenantKey = computed(() => this.layout.currentCompanyId() ?? '');
  protected readonly currentCompanyName = computed(() => this.layout.selectedTenant().name);

  /** Os outros vínculos da conta (locadora, motorista, outro proprietário), já ordenados. */
  protected readonly otherProfiles = computed(() =>
    this.layout
      .switcherEntries()
      .filter((e) => e.status === 'ACTIVE' && e.id !== this.layout.currentCompanyId()),
  );

  protected toggleAccount(): void {
    if (this.accountOpen()) this.closeAccount();
    else this.openAccount();
  }

  /** Abre e leva o foco para a primeira ação do menu; o Escape só escuta enquanto aberto. */
  private openAccount(): void {
    this.menuModal.set(isSheetViewport(this.document.defaultView));
    this.accountOpen.set(true);
    this.stopEscape = this.renderer.listen(this.document, 'keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') this.closeAccount(true);
    });
    afterNextRender(
      () =>
        this.accountMenu()
          ?.nativeElement.querySelector<HTMLElement>('button:not([disabled])')
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    const menu = this.accountMenu()?.nativeElement;
    if (menu && this.menuModal()) trapTab(event, menu);
  }

  /** Balão (computador): o foco foi para fora dele, fecha sem roubar o foco de volta. */
  protected onMenuFocusOut(event: FocusEvent): void {
    const menu = this.accountMenu()?.nativeElement;
    if (!menu || this.menuModal()) return;
    if (focusLeft(event, menu, this.accountTrigger()?.nativeElement ?? null)) this.closeAccount();
  }

  /** Fecha; com `returnFocus` (Escape, toque fora) o foco volta ao botão da conta. */
  protected closeAccount(returnFocus = false): void {
    this.stopEscape?.();
    this.stopEscape = null;
    if (!this.accountOpen()) return;
    this.accountOpen.set(false);
    if (returnFocus) this.accountTrigger()?.nativeElement.focus();
  }

  protected switchTo(entry: SwitcherEntry): void {
    this.layout.selectTenant({
      id: entry.id,
      name: entry.name,
      role: entry.role,
      initial: entry.initial,
    });
  }

  protected logout(): void {
    this.closeAccount();
    this.auth.logout();
    void this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}

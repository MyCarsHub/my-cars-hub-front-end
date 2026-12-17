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
import { DOCUMENT } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { LayoutStore, SwitcherEntry } from '../../components/core/layouts/layout.store';
import { ThemeToggle } from '../../components/theme-toggle/theme-toggle';
import { AuthService } from '../../services/auth.service';
import { SessionService } from '../../services/session.service';
import { initials } from '../../utils/owners-view';
import { OWNER_NAV } from './owner-area-nav';
import { OwnerNavIcon } from './owner-nav-icon';

/**
 * Shell PRÓPRIO da área do proprietário (`VEHICLE_OWNER`). Não é o `AppShell`: aquele monta
 * sidebar, sino, avisos, tour e paywall, e cada um chama uma API que o backend recusa a este
 * papel. Aqui só há o que ele usa: as quatro abas, o tema e a conta (trocar de perfil e sair).
 *
 * Celular primeiro: barra de abas embaixo, no alcance do polegar, com a área segura do iPhone.
 * A partir de `lg` as mesmas abas sobem para o topo e o conteúdo ocupa a largura toda.
 */
@Component({
  selector: 'app-owner-area-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, OwnerNavIcon, ThemeToggle],
  host: {
    class: 'owner-area block min-h-dvh bg-canvas text-fg antialiased',
  },
  styles: `
    @keyframes owner-rise {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: none; }
    }
    @keyframes owner-fade {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes owner-pop {
      from { opacity: 0; transform: translateY(-4px) scale(0.97); }
      to { opacity: 1; transform: none; }
    }
    @keyframes owner-shimmer {
      from { background-position: 150% 0; }
      to { background-position: -50% 0; }
    }
    .owner-area .owner-rise {
      animation: owner-rise 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
      animation-delay: calc(var(--i, 0) * 55ms);
    }
    .owner-area .owner-pop {
      transform-origin: top right;
      animation: owner-pop 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .owner-area .owner-press {
      transition-property: transform, background-color, color;
      transition-duration: 160ms;
      transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    }
    .owner-area .owner-press:active { transform: scale(0.97); }
    .owner-area .owner-skeleton {
      background-image: linear-gradient(
        90deg,
        var(--color-placeholder-fill) 0%,
        var(--color-surface-strong) 50%,
        var(--color-placeholder-fill) 100%
      );
      background-size: 200% 100%;
      animation: owner-shimmer 1.4s ease-in-out infinite;
    }
    .owner-area .owner-num { font-variant-numeric: tabular-nums; }
    .owner-area .owner-balance { text-wrap: balance; }
    @media (prefers-reduced-motion: reduce) {
      .owner-area .owner-rise,
      .owner-area .owner-pop { animation: owner-fade 160ms ease-out both; animation-delay: 0ms; }
      .owner-area .owner-skeleton { animation: none; }
      .owner-area .owner-press:active { transform: none; }
    }
  `,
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
      <div class="flex h-14 items-center gap-3 px-4 lg:h-16 lg:px-8">
        <div class="min-w-0 flex-1 lg:flex-none">
          <p class="truncate text-[15px] font-semibold leading-tight text-fg">MyCarsHub</p>
          <p class="truncate text-xs leading-tight text-fg-subtle">Área do proprietário</p>
        </div>

        <nav aria-label="Área do proprietário" class="hidden lg:flex flex-1 justify-center">
          <ul class="flex items-center gap-1 rounded-2xl bg-surface p-1">
            @for (item of nav; track item.route) {
              <li>
                <a
                  [routerLink]="item.route"
                  routerLinkActive="bg-canvas text-fg shadow-[0_1px_2px_rgb(0_0_0/0.12)]"
                  [routerLinkActiveOptions]="{ exact: item.exact }"
                  ariaCurrentWhenActive="page"
                  class="owner-press flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium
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

        <div class="flex items-center gap-1">
          <app-theme-toggle />
          <div class="relative">
            <button
              #accountTrigger
              type="button"
              (click)="toggleAccount()"
              [attr.aria-expanded]="accountOpen()"
              aria-controls="owner-account-menu"
              [attr.aria-label]="'Conta de ' + userName()"
              data-owner-account
              class="owner-press flex size-11 items-center justify-center rounded-full
                     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <span
                class="flex size-9 items-center justify-center rounded-full bg-surface text-[13px]
                       font-semibold text-fg-body"
                aria-hidden="true"
                >{{ userInitials() }}</span
              >
            </button>

            @if (accountOpen()) {
              <div class="fixed inset-0 z-40" aria-hidden="true" (click)="closeAccount(true)"></div>
              <div
                #accountMenu
                id="owner-account-menu"
                class="owner-pop absolute right-0 top-12 z-50 w-72 rounded-2xl bg-surface p-2
                       shadow-[0_12px_32px_rgb(0_0_0/0.28),0_2px_6px_rgb(0_0_0/0.12)]"
              >
                <div class="px-3 pb-3 pt-2">
                  <p class="truncate text-[15px] font-semibold text-fg">{{ userName() }}</p>
                  <p class="truncate text-[13px] text-fg-subtle">
                    Proprietário · {{ currentCompanyName() }}
                  </p>
                </div>

                @if (otherProfiles().length > 0) {
                  <p class="px-3 pb-1 pt-2 text-xs font-semibold text-fg-subtle">Outros perfis</p>
                  <ul>
                    @for (p of otherProfiles(); track p.id) {
                      <li>
                        <button
                          type="button"
                          (click)="switchTo(p)"
                          [disabled]="layout.switchingTenantId() !== null"
                          data-owner-switch
                          class="owner-press flex w-full items-center gap-3 rounded-xl px-3 py-2.5
                                 text-left hover:bg-surface-strong/50 disabled:opacity-60
                                 focus-visible:outline-none focus-visible:ring-2
                                 focus-visible:ring-primary-500"
                        >
                          <span
                            class="flex size-8 shrink-0 items-center justify-center rounded-lg
                                   bg-canvas text-xs font-semibold text-fg-body"
                            aria-hidden="true"
                            >{{ p.initial }}</span
                          >
                          <span class="min-w-0">
                            <span class="block truncate text-sm font-medium text-fg">{{ p.name }}</span>
                            <span class="block truncate text-xs text-fg-subtle">{{ p.roleLabel }}</span>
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
                  class="owner-press mt-1 flex w-full items-center rounded-xl px-3 py-2.5 text-left
                         text-sm font-medium text-fg-body hover:bg-surface-strong/50
                         focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  Sair
                </button>
              </div>
            }
          </div>
        </div>
      </div>
    </header>

    <main
      id="owner-main"
      tabindex="-1"
      class="px-4 pt-2 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:px-8 lg:pt-6 lg:pb-12
             focus:outline-none"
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
      <ul class="grid grid-cols-4">
        @for (item of nav; track item.route) {
          <li>
            <a
              [routerLink]="item.route"
              routerLinkActive="text-primary-700 dark:text-primary-400"
              [routerLinkActiveOptions]="{ exact: item.exact }"
              ariaCurrentWhenActive="page"
              class="owner-press flex h-16 flex-col items-center justify-center gap-1 text-fg-subtle
                     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset
                     focus-visible:ring-primary-500"
            >
              <app-owner-nav-icon [name]="item.icon" />
              <span class="text-[11px] font-medium leading-none">{{ item.label }}</span>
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
    inject(DestroyRef).onDestroy(() => this.stopEscape?.());
  }

  protected readonly nav = OWNER_NAV;
  protected readonly accountOpen = signal(false);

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

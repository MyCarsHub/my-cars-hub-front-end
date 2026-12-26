import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  untracked,
  viewChild,
  type Type,
} from '@angular/core';
import { DOCUMENT, NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { animate, state, style, transition, trigger } from '@angular/animations';
import { filter, map, startWith } from 'rxjs';
import { signal } from '@angular/core';
import { LayoutStore, Tenant } from '../core/layouts/layout.store';
import { OWN_SPACE_LABEL } from '../../services/own-space';
import { SessionService } from '../../services/session.service';
import { PopupMotion } from '../core/popup-motion/popup-motion';
import { CompanySwitcher } from './company-switcher';
import { AccessService } from '../../services/access.service';
import { NavIcon } from './nav-icon';
import { ICON_LOGOUT } from './nav-icons';
import type { NavItem } from './nav-items';
import { injectNavMenu, isNavItemActive } from './nav-menu';
import { SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_WIDTH_EXPANDED } from './sidebar-width';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { NewsUnreadBadgeStore } from '../../services/news-unread-badge.store';
import { ClickOutsideDirective } from '../../utils/directives/click-outside.directive';
import { AuthService } from '../../services/auth.service';
import { UiNext } from '../../services/ui-next.service';
import {
  COMPANY_ACHIEVEMENTS_FEATURE,
  featuresSessionVersion,
  isFeatureListed,
} from '../../services/features-session';

export { NAV_ITEMS, buildDriverNavItems } from './nav-items';
export type { NavItem } from './nav-items';

/** Cartão do topo no lugar do seletor de empresa (a área de administração mostra a PESSOA). */
export interface SidebarHeaderCard {
  initial: string;
  name: string;
  /** Linha sob o nome (papel). */
  subtitle: string;
}

export { SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_WIDTH_EXPANDED } from './sidebar-width';

/** Duas iniciais do nome ("Marina Lopes" → "ML"). */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return (parts[0].charAt(0) + last).toUpperCase();
}

@Component({
  selector: 'app-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PersonNamePipe,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    CompanySwitcher,
    ClickOutsideDirective,
    NgComponentOutlet,
    NavIcon,
    PopupMotion,
  ],
  host: { '(document:keydown.escape)': 'onEscape()', '[@.disabled]': 'reducedMotion' },
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  animations: [
    trigger('sidebarWidth', [
      state('expanded', style({ width: SIDEBAR_WIDTH_EXPANDED })),
      state('collapsed', style({ width: SIDEBAR_WIDTH_COLLAPSED })),
      transition('expanded <=> collapsed', animate('300ms cubic-bezier(0.32, 0.72, 0, 1)')),
    ]),
    trigger('fadeLabel', [
      transition(':enter', [
        style({ opacity: 0, width: 0, overflow: 'hidden' }),
        animate('200ms 100ms ease-out', style({ opacity: 1, width: '*' })),
      ]),
      transition(':leave', [
        style({ opacity: 1, overflow: 'hidden' }),
        animate('150ms ease-in', style({ opacity: 0, width: 0 })),
      ]),
    ]),
    trigger('dropdownSlide', [
      transition(':enter', [
        style({ height: 0, opacity: 0, overflow: 'hidden' }),
        animate('300ms cubic-bezier(0.32, 0.72, 0, 1)', style({ height: '*', opacity: 1 })),
      ]),
      transition(':leave', [
        style({ overflow: 'hidden' }),
        animate('240ms cubic-bezier(0.32, 0.72, 0, 1)', style({ height: 0, opacity: 0 })),
      ]),
    ]),
    trigger('overlayFade', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('200ms ease-out', style({ opacity: 1 })),
      ]),
      transition(':leave', [animate('200ms ease-in', style({ opacity: 0 }))]),
    ]),
    trigger('mobileSlide', [
      transition(':enter', [
        style({ transform: 'translateX(-100%)' }),
        animate('340ms cubic-bezier(0.32, 0.72, 0, 1)', style({ transform: 'translateX(0)' })),
      ]),
      transition(':leave', [
        animate('280ms cubic-bezier(0.32, 0.72, 0, 1)', style({ transform: 'translateX(-102%)' })),
      ]),
    ]),
    trigger('rotateTenantChevron', [
      state('closed', style({ transform: 'rotate(0deg)' })),
      state('open', style({ transform: 'rotate(180deg)' })),
      transition('closed <=> open', animate('250ms cubic-bezier(0.4, 0, 0.2, 1)')),
    ]),
  ],
})
export class Sidebar {
  /**
   * FIX-0864 — a MESMA sidebar serve a área de administração: quem monta passa o modelo de menu
   * (já filtrado) no lugar do `NAV_ITEMS`. `null` = menu de empresa, como sempre foi.
   */
  readonly navModel = input<readonly NavItem[] | null>(null);
  /** Cartão do topo no lugar do seletor de empresa; `null` = o da empresa selecionada. */
  readonly headerCard = input<SidebarHeaderCard | null>(null);
  /** Gaveta do celular como diálogo modal (Tab preso, Esc fecha, foco volta ao ☰). */
  readonly modalDrawer = input(false);
  readonly menuLabel = input('Menu principal');
  /**
   * "Teste · N dias" ao lado do papel, no bloco da empresa (prancha `OnbFxTesteMenuProp`).
   * Quem monta calcula a partir do `access-status` já carregado; `null` = sem chip.
   */
  readonly trialLabel = input<string | null>(null);

  protected readonly layout = inject(LayoutStore);
  protected readonly logoutIcon = { icon: ICON_LOGOUT, glyph: 'logout' } as const;
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly drawer = viewChild<ElementRef<HTMLElement>>('drawer');
  private readonly accountMenu = viewChild<ElementRef<HTMLElement>>('accountMenu');
  private readonly accountTrigger = viewChild<ElementRef<HTMLButtonElement>>('accountTrigger');
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly newsBadge = inject(NewsUnreadBadgeStore);

  private readonly uiNext = inject(UiNext).on;
  /** A gaveta do celular. No visual novo o menu é a folha de `core/dock/menu-sheet`. */
  protected readonly drawerOpen = computed(
    () => !this.uiNext() && this.layout.isMobile() && this.layout.isMobileOpen(),
  );

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  private readonly userState = signal<ReadonlyMap<string, 'open' | 'closed'>>(new Map());

  /** Papel (do token) e itens da pessoa; o filtro é `visibleNavItems`, o mesmo da barra de baixo. */
  private readonly menu = injectNavMenu();
  private readonly access = inject(AccessService);

  /** Quem aparece no cartão do topo: a pessoa passada pela área, ou a empresa selecionada. */
  protected readonly headerView = computed<SidebarHeaderCard>(() => {
    const card = this.headerCard();
    if (card) return card;
    const tenant = this.layout.selectedTenant();
    const subtitle = this.menu.ownSpace() ? OWN_SPACE_LABEL : this.roleLabel(tenant.role);
    return { initial: tenant.initial, name: tenant.name, subtitle };
  });

  /** Bloco da empresa (papel em cinza, menu novo) ou cartão da área (papel em laranja, como era). */
  protected readonly isCompanyCard = computed(() => this.headerCard() === null);

  /**
   * Selo do nível ao lado do nome da empresa (canvas de selos, 07/12), só para dono e gerente
   * e só quando a lista `features` da sessão cita `COMPANY_ACHIEVEMENTS`. O selo em si vem num
   * import sob demanda (fora do bundle inicial); desligado, o bloco da empresa fica como antes.
   */
  protected readonly levelSealOn = computed(() => {
    featuresSessionVersion();
    const role = this.menu.role();
    return (
      this.isCompanyCard() &&
      (role === 'OWNER' || role === 'MANAGER') &&
      isFeatureListed(this.session.getItem('features'), COMPANY_ACHIEVEMENTS_FEATURE)
    );
  });

  /**
   * O componente do selo, importado sob demanda na primeira vez que a chave aparece: fica num
   * pedaço próprio do build, fora do bundle inicial. Chave desligada = nada é importado.
   */
  protected readonly levelSeal = signal<Type<unknown> | null>(null);
  protected readonly levelSealInputs = computed(() => ({
    companyId: this.layout.selectedTenant().id,
  }));
  private readonly loadLevelSeal = effect(() => {
    if (!this.levelSealOn() || untracked(this.levelSeal)) return;
    import('../achievements/sidebar-level-seal').then(
      (m) => this.levelSeal.set(m.SidebarLevelSeal),
      () => undefined,
    );
  });

  /**
   * Checklist "Comece por aqui" (canvas "Checklist: onde fica", 08/12, opção A): o chip
   * "Passo X de 4" embaixo do bloco da empresa e a folha dos passos, desenhada aqui fora da
   * gaveta para abrir em qualquer tela. Mesma chave e mesmo import sob demanda do selo.
   */
  protected readonly checklist = signal<{ chip: Type<unknown>; host: Type<unknown> } | null>(null);
  protected readonly checklistHostInputs = computed(() => ({
    isOwner: this.menu.role() === 'OWNER',
  }));
  private readonly loadChecklist = effect(() => {
    if (!this.levelSealOn() || untracked(this.checklist)) return;
    import('../achievements/sidebar-checklist').then(
      (m) => this.checklist.set({ chip: m.SidebarStepChip, host: m.ChecklistSheetHost }),
      () => undefined,
    );
  });

  /** Movimento reduzido pedido pelo sistema: as animações do menu ficam desligadas. */
  protected readonly reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Menu de três pontos da conta (Perfil, Suporte, Sair). */
  protected readonly accountMenuOpen = signal(false);

  /**
   * Label enter animation (`fadeLabel`: width 0 -> auto with `truncate`) must NOT play on the
   * first paint: on a hard reload the main thread is busy, the animation freezes part-way and
   * the owner saw 'Administra…', 'Dashbo…' until it finished. Disabled for the first render only.
   */
  protected readonly animationsDisabled = signal(true);

  constructor() {
    afterNextRender(() => this.animationsDisabled.set(false));
    // Gaveta modal aberta: o foco vai para o Fechar; fechada, volta para o ☰ de quem abriu.
    let wasOpen = false;
    let opener: HTMLElement | null = null;
    effect(() => {
      const open = this.modalDrawer() && this.drawerOpen();
      if (open && !wasOpen) {
        // Guarda quem tinha o foco ao abrir (o ☰ que o usuário tocou), sem saber que ele é o
        // ☰: o Sidebar não depende do marcador de nenhuma barra de topo.
        const active = this.doc.activeElement;
        opener = active instanceof HTMLElement && active !== this.doc.body ? active : null;
        afterNextRender(() => this.closeButton()?.nativeElement.focus(), {
          injector: this.injector,
        });
      } else if (!open && wasOpen) {
        if (opener?.isConnected) opener.focus();
        opener = null;
      }
      wasOpen = open;
    });
  }

  private readonly allowedItems = computed<readonly NavItem[]>(
    () => this.navModel() ?? this.menu.items(),
  );

  protected readonly navItems = computed(() =>
    this.allowedItems().filter((item) => !item.pinBottom),
  );

  /** Linhas do pé (Novidades; na área de administração, as do modelo dela). */
  protected readonly bottomNavItems = computed(() =>
    this.allowedItems().filter((item) => item.pinBottom && !item.account),
  );

  /** Perfil e Suporte: o menu de três pontos do bloco do usuário (rodapé V2). */
  protected readonly accountItems = computed(() =>
    this.allowedItems().filter((item) => item.pinBottom && item.account),
  );

  /**
   * Nome de quem está logado, para o bloco do usuário no pé — a mesma fonte do Perfil
   * (`sessionStorage.name`, gravado por `/auth/me`). Relido a cada troca de empresa.
   */
  protected readonly userName = computed(() => {
    this.layout.selectedTenant();
    return this.session.getItem('name') || 'Sua conta';
  });

  protected readonly userInitials = computed(() => initialsOf(this.userName()));

  /** Coluna do computador recolhida (só ícones). */
  protected readonly collapsedDesk = computed(
    () => this.layout.isCollapsed() && !this.layout.isMobile(),
  );

  protected isExpanded(item: NavItem): boolean {
    const state = this.userState().get(item.label);
    if (state) return state === 'open';
    if (item.defaultOpen) return true;
    const url = this.currentUrl();
    return item.children?.some((c) => !!c.route && url.startsWith(c.route)) ?? false;
  }

  /** Algum filho do grupo é a página atual. */
  protected groupHasActive(item: NavItem): boolean {
    return !!item.children && isNavItemActive(item, this.currentUrl());
  }

  /**
   * Grupo pintado como item ativo (o MESMO `.active-link`): fechado, ou com a coluna
   * recolhida, enquanto a página atual é de um filho — senão a pessoa não veria onde está.
   */
  protected groupPill(item: NavItem): boolean {
    return this.groupHasActive(item) && (this.collapsedDesk() || !this.isExpanded(item));
  }

  /** Item de `activeAlso` (Novidades): o realce é calculado aqui, não pelo `routerLinkActive`. */
  protected isActive(item: NavItem): boolean {
    return isNavItemActive(item, this.currentUrl());
  }

  /** Contador de Novidades (rodapé V2): só o número; some em zero. */
  protected badgeText(item: NavItem): string {
    if (item.badge !== 'news') return '';
    const n = this.newsBadge.unread();
    if (n <= 0) return '';
    return n > 99 ? '99+' : `${n}`;
  }

  /** Rótulo acessível do item com contador ("Novidades, 2 novas"). */
  protected itemAriaLabel(item: NavItem): string {
    const label = item.badge === 'news' ? this.newsBadge.label() : '';
    return label ? `${item.label}, ${label}` : item.label;
  }

  protected onMobileOverlayClick(): void {
    this.layout.closeMobile();
  }

  protected onNavClick(): void {
    if (this.layout.isMobile()) {
      this.layout.closeMobile();
    }
  }

  protected onParentClick(item: NavItem): void {
    // Coluna recolhida: o toque abre a coluna COM o grupo aberto — alternar fecharia o grupo da
    // página atual, que já estava aberto por baixo (review L5).
    const expandingColumn = this.layout.isCollapsed() && !this.layout.isMobile();
    if (expandingColumn) this.layout.isCollapsed.set(false);
    const open = expandingColumn ? true : !this.isExpanded(item);
    this.userState.update((prev) => {
      const next = new Map(prev);
      next.set(item.label, open ? 'open' : 'closed');
      return next;
    });
  }

  protected onEscape(): void {
    if (this.accountMenuOpen()) {
      this.closeAccountMenu(true);
      return;
    }
    if (this.modalDrawer() && this.drawerOpen()) {
      this.layout.closeMobile();
    }
  }

  /**
   * Mantém o Tab dentro da gaveta modal. Mesmo algoritmo e seletor do `core/bottom-sheet`
   * (lá o método é interno ao componente). `(keydown.tab)` não dispara com Shift, por isso o
   * ouvinte é o `keydown` inteiro e a tecla é conferida aqui.
   */
  protected trapTab(event: Event): void {
    const key = event as KeyboardEvent;
    if (!this.modalDrawer() || key.key !== 'Tab') return;
    const panel = this.drawer()?.nativeElement;
    if (!panel) return;
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (key.shiftKey && this.doc.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!key.shiftKey && this.doc.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Nome no bloco do usuário: abre o Perfil; com a coluna recolhida, abre a coluna e o menu. */
  protected onUserClick(): void {
    if (this.collapsedDesk()) {
      this.layout.isCollapsed.set(false);
      this.openAccountMenu();
      return;
    }
    const perfil = this.accountItems().find((i) => i.route === '/perfil');
    if (perfil?.route) void this.router.navigateByUrl(perfil.route);
    this.onNavClick();
  }

  protected toggleAccountMenu(): void {
    if (this.accountMenuOpen()) this.closeAccountMenu(false);
    else this.openAccountMenu();
  }

  private openAccountMenu(): void {
    this.accountMenuOpen.set(true);
    afterNextRender(
      () => this.accountMenu()?.nativeElement.querySelector<HTMLElement>('[role="menuitem"]')?.focus(),
      { injector: this.injector },
    );
  }

  protected closeAccountMenu(returnFocus: boolean): void {
    this.accountMenuOpen.set(false);
    if (returnFocus) this.accountTrigger()?.nativeElement.focus();
  }

  /** O `pointerdown` no próprio ⋮ não conta como "fora": o clique dele é quem alterna. */
  protected onAccountMenuOutside(event: Event): void {
    const trigger = this.accountTrigger()?.nativeElement;
    if (trigger && event.target instanceof Node && trigger.contains(event.target)) return;
    this.closeAccountMenu(false);
  }

  protected onAccountItem(): void {
    this.closeAccountMenu(false);
    this.onNavClick();
  }

  /** Setas para cima/baixo percorrem Perfil, Suporte e Sair. */
  protected onAccountMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(
      this.accountMenu()?.nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(this.doc.activeElement as HTMLElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    items[(current + step + items.length) % items.length].focus();
  }

  /**
   * Sair: o mesmo caminho do botão do Perfil. `AuthService` é pedido só aqui, no toque, para o
   * menu não passar a exigir `HttpClient` de quem o monta.
   */
  protected logout(): void {
    this.closeAccountMenu(false);
    this.layout.closeMobile();
    this.injector.get(AuthService).logout();
    void this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  /** Papel traduzido para exibição; string vazia quando não há papel. */
  protected roleLabel(role: string | undefined): string {
    return this.access.roleLabel(role);
  }

  /** Tooltip do switcher quando a sidebar está colapsada no desktop: "Empresa · Papel". */
  protected cardTitle(card: SidebarHeaderCard): string {
    return card.subtitle ? `${card.name} · ${card.subtitle}` : card.name;
  }

  protected onSelectTenant(tenant: Tenant): void {
    this.layout.selectTenant(tenant);
  }

  protected trackByKey(_index: number, item: NavItem): string {
    // Rótulo + rota: o menu de administração repete rota entre itens (ex.: grupo e filho).
    return `${item.label}|${item.route ?? ''}`;
  }

  protected trackByTenantId(_index: number, item: Tenant): string {
    return item.id;
  }
}

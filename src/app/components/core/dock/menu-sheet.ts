import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';

import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { AuthService } from '../../../services/auth.service';
import {
  COMPANY_ACHIEVEMENTS_FEATURE,
  featuresSessionVersion,
  isFeatureListed,
} from '../../../services/features-session';
import { NewsUnreadBadgeStore } from '../../../services/news-unread-badge.store';
import { OWN_SPACE_LABEL } from '../../../services/own-space';
import { SessionService } from '../../../services/session.service';
import { ThemeService } from '../../../services/theme.service';
import { AccessService } from '../../../services/access.service';
import { SidebarStepChip } from '../../achievements/sidebar-checklist';
import { SidebarLevelSeal } from '../../achievements/sidebar-level-seal';
import { CompanySwitcher } from '../../sidebar/company-switcher';
import type { NavItem } from '../../sidebar/nav-items';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { Icon } from '../icon/icon';
import { LayoutStore } from '../layouts/layout.store';
import { MenuLine, MenuLines } from './menu-lines';
import { MenuArea, MenuCard, MenuPage, currentPage, placeMenu } from './menu-plan';
import { placeTeamMenu } from './team-menu';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400';
/** O marcado é o mesmo da barra de baixo: branco no escuro, preto no claro. */
const ON = 'bg-black text-white dark:bg-white dark:text-black';

/** As cores do desenho, na ordem dos lugares. A do quarto fica escura também no claro. */
const TONES = [
  'bg-primary-500 text-white',
  'bg-brand-blue text-on-brand-blue',
  'bg-white text-black',
  'bg-black text-white dark:bg-[color-mix(in_srgb,var(--color-surface-strong)_83%,var(--color-surface))]',
] as const;

/** As medidas do desenho. O da locadora tem 25 páginas e é o apertado. */
const ROOMY = {
  card: 'p-4 pt-3.5 min-h-[92px]',
  name: 'text-[18px] leading-[22px]', // gate-ok: fe-loose-font-size size of the approved drawing
  title: 'px-1 pt-4 pb-2 text-[14.5px]', // gate-ok: fe-loose-font-size size of the approved drawing
  pills: 'gap-2',
  pill: 'gap-2 min-h-[44px] pl-3 pr-3.5',
};
const COMPACT = {
  card: 'px-4 py-2.5 min-h-[78px]',
  name: 'text-[17px] leading-[20px]', // gate-ok: fe-loose-font-size size of the approved drawing
  title: 'px-1 pt-3 pb-1.5 text-[14px]', // gate-ok: fe-loose-font-size size of the approved drawing
  pills: 'gap-1.5',
  // 42px no desenho; o `before` leva o toque a 44.
  pill: 'gap-1.5 min-h-[42px] pl-2.5 pr-3 before:absolute before:inset-x-0 before:-inset-y-0.5',
};
const PILL = `press relative inline-flex items-center rounded-full border-[1.5px] text-[15px] whitespace-nowrap ${FOCUS}`; // gate-ok: fe-loose-font-size size of the approved drawing
const ROUND = `press grid size-[52px] shrink-0 place-items-center rounded-full border-[1.5px] border-rule-strong text-fg [&_svg]:size-5.5 ${FOCUS}`;

/**
 * A folha do Menu no celular e no tablet (visual novo): quatro cartões, os grupos em pílulas e, fixo
 * no pé, quem está usando, o tema e o Sair. Substitui a gaveta e tem tudo o que ela tinha.
 *
 * O conteúdo sai dos mesmos modelos de menu da coluna e da barra; `menu-plan.ts` só diz o lugar.
 */
@Component({
  selector: 'app-menu-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BottomSheet,
    CompanySwitcher,
    Icon,
    PersonNamePipe,
    RouterLink,
    SidebarLevelSeal,
    SidebarStepChip,
  ],
  template: `
    <app-bottom-sheet title="Menu" [hideTitle]="true" edge [quietScroll]="true" (closed)="layout.closeMobile()">
      <nav [attr.aria-label]="area() === 'admin' ? 'Menu da administração' : 'Menu principal'">
        @if (menu().cards.length > 0) {
          <div class="grid grid-cols-2 gap-2">
            @for (card of menu().cards; track card.route; let i = $index) {
              <a
                [routerLink]="card.route"
                [class]="cardClass(i, card.route)"
                [attr.aria-current]="card.route === current() ? 'page' : null"
                (click)="layout.closeMobile()"
                data-menu-card
              >
                <span class="flex items-start justify-between">
                  <app-icon [name]="card.page.glyph!" [size]="24" class="[&_svg]:size-[25px]" />
                  <app-icon name="arrow-up-right" [size]="20" class="[&_svg]:size-4.5" />
                </span>
                <span class="block">
                  <span class="block tracking-[-0.015em]" [class]="size().name" data-menu-name>{{
                    card.page.label
                  }}</span>
                  <span
                    class="mt-0.5 block min-h-[18px] text-sm leading-[18px]"
                    [class.opacity-75]="i > 0"
                    data-menu-line
                    >{{ lineOf(card) }}</span
                  >
                </span>
              </a>
            }
          </div>
        }
        @for (group of menu().groups; track group.title; let i = $index) {
          <h3 [id]="'menu-group-' + i" class="text-fg-muted" [class]="size().title">
            {{ group.title }}
          </h3>
          <ul class="flex flex-wrap" [class]="size().pills" [attr.aria-labelledby]="'menu-group-' + i">
            @for (page of group.pages; track page.route) {
              <li class="flex">
                <a
                  [routerLink]="page.route"
                  [class]="pillClass(page.route)"
                  [attr.aria-label]="page.badge && news.label() ? page.label + ', ' + news.label() : null"
                  [attr.aria-current]="page.route === current() ? 'page' : null"
                  (click)="layout.closeMobile()"
                  data-menu-pill
                >
                  <app-icon [name]="page.glyph!" [size]="20" class="[&_svg]:size-4.5" />
                  <span data-menu-name>{{ page.label }}</span>
                  @if (page.badge && news.unread() > 0) {
                    <span
                      class="rounded-full bg-primary-500 px-1.5 text-xs leading-5 font-semibold text-white tabular-nums"
                      aria-hidden="true"
                      data-menu-badge
                      >{{ news.unread() > 99 ? '99+' : news.unread() }}</span
                    >
                  }
                </a>
              </li>
            }
          </ul>
        }
      </nav>

      <div sheetFooter>
        @if (layout.isTenantOpen()) {
          <div
            id="menu-account"
            class="enter-up mb-3 max-h-[45dvh] overflow-y-auto overscroll-contain"
            data-menu-account
          >
            @if (role(); as text) {
              <p class="flex items-center gap-1.5 px-1 pb-2 text-sm text-fg-muted">
                {{ text }}
                @if (achievements()) {
                  <app-sidebar-level-seal [companyId]="layout.selectedTenant().id" />
                }
              </p>
            }
            @if (switches()) {
              <app-company-switcher />
            } @else {
              <ul class="flex flex-wrap gap-2">
                @for (page of menu().account; track page.route) {
                  <li class="flex">
                    <a
                      [routerLink]="page.route"
                      [class]="pillClass(page.route)"
                      (click)="layout.closeMobile()"
                    >
                      <app-icon [name]="page.glyph!" [size]="20" class="[&_svg]:size-4.5" />
                      {{ page.label }}
                    </a>
                  </li>
                }
              </ul>
            }
          </div>
        }
        @if (area() === 'company') {
          <div class="flex flex-wrap items-center gap-x-2 not-empty:mb-2 empty:hidden">
            @if (trialLabel(); as trial) {
              <span
                class="rounded-lg bg-surface-strong px-2 text-xs leading-6 font-semibold text-fg-soft"
                data-trial-chip
                >{{ trial }}</span
              >
            }
            @if (achievements()) {
              <app-sidebar-step-chip class="[&_button]:m-0" [companyId]="layout.selectedTenant().id" />
            }
          </div>
        }
        <div class="flex items-center gap-2">
          <button
            type="button"
            [class]="whoClass"
            aria-controls="menu-account"
            [attr.aria-expanded]="layout.isTenantOpen()"
            [attr.aria-label]="(who().name | personName) + (switches() ? ', trocar de empresa' : ', sua conta')"
            (click)="layout.toggleTenant()"
            data-menu-who
          >
            <span
              class="grid size-10 shrink-0 place-items-center rounded-full bg-white text-base font-semibold text-black dark:bg-black dark:text-white"
              aria-hidden="true"
              >{{ who().initial }}</span
            >
            <span class="min-w-0 flex-1 truncate">{{ who().name | personName }}</span>
            <app-icon
              name="chevron-down"
              [size]="20"
              class="transition-transform duration-300 motion-reduce:transition-none [&_svg]:size-4.5"
              [class.rotate-180]="layout.isTenantOpen()"
            />
          </button>
          <button
            type="button"
            [class]="round"
            aria-label="Tema claro ou escuro"
            (click)="theme.toggle()"
            data-menu-theme
          >
            <app-icon [name]="theme.resolved() === 'dark' ? 'moon' : 'sun'" [size]="24" />
          </button>
          <button type="button" [class]="round" aria-label="Sair" (click)="logout()" data-menu-logout>
            <app-icon name="logout" [size]="24" />
          </button>
        </div>
      </div>
    </app-bottom-sheet>
  `,
})
export class MenuSheet implements OnInit {
  readonly area = input.required<MenuArea>();
  /** O modelo do menu, já filtrado para a pessoa (`injectNavMenu` ou `injectAdminNav`). */
  readonly items = input.required<readonly NavItem[]>();
  readonly url = input.required<string>();
  /** As rotas que a barra de baixo mostra nesta tela; vazio onde ela não está. */
  readonly bar = input<readonly string[]>([]);
  /** "Teste · N dias", só na empresa. */
  readonly trialLabel = input<string | null>(null);

  protected readonly layout = inject(LayoutStore);
  protected readonly news = inject(NewsUnreadBadgeStore);
  protected readonly theme = inject(ThemeService);
  private readonly session = inject(SessionService);
  private readonly caps = inject(AdminCapabilitiesService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly lineReader = inject(MenuLines);
  private readonly access = inject(AccessService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly menu = computed(() =>
    this.area() === 'company' && this.access.isTeam()
      ? placeTeamMenu(this.items(), this.bar(), this.access)
      : placeMenu(this.area(), this.items(), this.bar()),
  );
  protected readonly current = computed(() => {
    const path = this.url().split(/[?#]/, 1)[0];
    const card = this.menu().cards.find(({ route }) => route === path);
    return card?.route ?? currentPage(this.items(), this.url());
  });
  protected readonly size = computed(() => (this.area() === 'company' ? COMPACT : ROOMY));
  private readonly lines = signal<MenuLine>({});

  /** A empresa na locadora; a pessoa no menu do motorista e na administração. */
  protected readonly who = computed(() => {
    const tenant = this.layout.selectedTenant();
    if (this.area() === 'company') return tenant;
    const identity = this.session.getIdentityFromToken();
    const name = this.session.getItem('name') || identity?.name || identity?.email || 'Sua conta';
    return { name, initial: name.trim().charAt(0).toUpperCase() };
  });

  /** O que a gaveta dizia embaixo do nome. */
  protected readonly role = computed(() => {
    if (this.area() === 'admin') return this.caps.self()?.adminRoleLabel ?? '';
    if (this.area() === 'ownCar') return OWN_SPACE_LABEL;
    const { name, role } = this.layout.selectedTenant();
    const label = this.access.roleLabel(role);
    return this.area() === 'driver' && name ? [name, label].filter(Boolean).join(', ') : label;
  });

  /** Na administração não se troca de empresa: o bloco abre Perfil e a volta ao app. */
  protected readonly switches = computed(
    () => this.area() !== 'admin' && this.layout.showSwitcher(),
  );

  /** Selo do nível e "Passo X de 4": a mesma regra da coluna do menu. */
  protected readonly achievements = computed(() => {
    featuresSessionVersion();
    const role = this.session.getCompanyRoleFromToken();
    return (
      this.area() === 'company' &&
      (role === 'OWNER' || role === 'MANAGER') &&
      isFeatureListed(this.session.getItem('features'), COMPANY_ACHIEVEMENTS_FEATURE)
    );
  });

  protected readonly round = ROUND;
  protected readonly whoClass =
    `press flex min-h-[52px] min-w-0 flex-1 items-center gap-2 rounded-full pl-1.5 pr-3 text-left text-[15px] ${ON} ${FOCUS}`; // gate-ok: fe-loose-font-size size of the approved drawing

  constructor() {
    this.destroyRef.onDestroy(() => this.layout.closeTenant());
  }

  ngOnInit(): void {
    this.lineReader
      .read(
        this.area(),
        this.menu().cards.map((card) => card.route),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((line) => this.lines.update((all) => ({ ...all, ...line })));
  }

  /** Enquanto o número não chega, nada: a linha fixa não pisca antes dele. */
  protected lineOf({ route, live, text }: MenuCard): string {
    const line = this.lines()[route];
    return line === undefined && live ? '' : (line ?? text);
  }

  protected cardClass(index: number, route: string): string {
    const here = route === this.current() ? 'outline-2 -outline-offset-6 outline-current' : '';
    return `press flex flex-col justify-between rounded-[28px] ${this.size().card} ${TONES[index]} ${here} ${FOCUS}`;
  }

  protected pillClass(route: MenuPage['route']): string {
    const here = route === this.current() ? `border-transparent ${ON}` : 'border-rule-strong text-fg';
    return `${PILL} ${this.size().pill} ${here}`;
  }

  /** O mesmo caminho do Sair da coluna. */
  protected logout(): void {
    this.layout.closeMobile();
    this.injector.get(AuthService).logout();
    void this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}

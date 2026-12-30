import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
  Type,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs/operators';
import { animate, state, style, transition, trigger } from '@angular/animations';
import { SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_WIDTH_EXPANDED, Sidebar } from '../../sidebar/sidebar';
import { LayoutStore } from './layout.store';
import { BillingAccessService } from '../../../services/billing-access.service';
import { followAccess } from '../../../services/access-follow';
import { SessionService } from '../../../services/session.service';
import { accessSessionVersion } from '../../../services/staff-access-session';
import { PaywallDialog } from '../../paywall-dialog/paywall-dialog';
import { NoticesPopup } from '../../notices/notices-popup';
import { NewsNoticesService } from '../../notices/news-notices.service';
import { NewsFeedService } from '../../../services/news-feed.service';
import { NotificationBell } from '../../notification-bell/notification-bell';
import { ImpersonationService } from '../../../services/impersonation.service';
import { TourSpotlight } from '../../tour/tour-spotlight';
import { TourService } from '../../tour/tour.service';
import { ShellDock } from '../dock/shell-dock';
import { DriverTopBar } from '../../sidebar/driver-top-bar';
import { ThemeToggle } from '../../theme-toggle/theme-toggle';
import { AdminSidebar } from '../../../pages/admin/shell/admin-sidebar';
import { isAdminAreaUrl } from '../../../pages/admin/shell/admin-menu';
import { NotificationFeedService, hasNotifications } from '../../../services/notification-feed.service';
import { ThemeService } from '../../../services/theme.service';
import { UiNext, uiNextWhileAlive } from '../../../services/ui-next.service';
import { PastDueBannerStore } from '../../past-due-banner/past-due-banner';
import { formatDayMonthTime, parseServerTime } from '../../../utils/server-time';
import { trialChipLabel } from '../../../utils/trial-chip';
import { AsaasTestModeBar } from '../../asaas-test-mode-bar/asaas-test-mode-bar';
import { NgComponentOutlet } from '@angular/common';

/** The path of a router URL: query string and fragment left out. */
function urlPath(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

/**
 * Pure: whether a navigation from `previous` to `next` opens ANOTHER page, which then starts at the
 * top. Only the path counts: a filter in the query string or a jump to a fragment keeps the scroll.
 */
export function isPageChange(previous: string | null, next: string): boolean {
  return previous !== null && urlPath(previous) !== urlPath(next);
}

/** "Depois" no aviso de atraso vale 24h; nas últimas 24h do prazo ele não sai. */
const PAST_DUE_SNOOZE_MS = 24 * 60 * 60 * 1000;

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Sidebar, AdminSidebar, PaywallDialog, NoticesPopup, NotificationBell, TourSpotlight, DriverTopBar, ShellDock, ThemeToggle, AsaasTestModeBar, NgComponentOutlet],
  animations: [
    trigger('contentMargin', [
      // As MESMAS constantes da largura da sidebar: margem e coluna não podem divergir (o
      // menu cobriria a borda esquerda de toda página). `app-shell.spec.ts` mede a igualdade.
      state('expanded', style({ marginLeft: SIDEBAR_WIDTH_EXPANDED })),
      state('collapsed', style({ marginLeft: SIDEBAR_WIDTH_COLLAPSED })),
      state('mobile', style({ marginLeft: '0' })),
      transition('expanded <=> collapsed', animate('300ms cubic-bezier(0.32, 0.72, 0, 1)')),
      transition('* => mobile', animate('0ms')),
      transition('mobile => *', animate('0ms')),
    ]),
  ],
  template: `
    <!--
      pt-14 reserva os 56px da barra de impersonação (fixed no topo, montada na
      raiz da aplicação). Com box-sizing border-box, a altura do quadro continua
      valendo e é o CONTEÚDO que encolhe — sem isso a barra cobriria o topo da
      sidebar e o botão do menu no mobile.

      O cartão de cookies flutua acima da barra de baixo e não encurta o quadro. Aqui dentro o
      body não rola, então quem guarda o lugar dele é a rolagem do conteúdo, lá embaixo, com a
      altura que ele publica (\`--consent-banner-h\`).
    -->
    <!--
      Abaixo de lg (qualquer papel): coluna com a barra de topo do protótipo NO FLUXO e o conteúdo
      embaixo. \`--page-top\` troca a folga que o default-page-layout reserva para o ☰
      flutuante (que o motorista não tem) pelo respiro do protótipo (o ☰ não flutua mais sobre a página). \`--page-fill-offset\` é
      quanto do 100dvh fica ACIMA do conteúdo (a barra de topo + a \`--page-top\`): a tela que
      ocupa a altura toda (captura guiada da vistoria) desconta isso e cabe sem rolar.
    -->
    <div
      class="flex h-dvh overflow-hidden bg-canvas"
      [class.pt-14]="impersonating()"
      [class.flex-col]="layout.mobileTopBar()"
      [style.--page-top]="flatTop() ? '0.75rem' : layout.mobileTopBar() ? '1.25rem' : null"
      [style.--page-fill-offset]="flatTop() ? 'calc(0.75rem + env(safe-area-inset-top) + env(safe-area-inset-bottom) + var(--consent-banner-h, 0px))' : layout.mobileTopBar() ? 'calc(4.75rem + env(safe-area-inset-top) + env(safe-area-inset-bottom) + var(--consent-banner-h, 0px))' : null"
      [style.--page-top-lg]="layout.mobileTopBar() ? null : uiNext.on() ? '1.375rem' : '0.75rem'"
      [style.--page-header-end]="cornerInPage() ? '7.5rem' : null"
      [style.--sidebar-w]="layout.isMobile() ? '0px' : layout.sidebarWidth()"
    >
      @if (flatTop()) {
        <!-- Visual novo: sem barra de topo. O sino e a conta moram na linha do título de cada página
             (\`app-page-top\`); aqui fica só a faixa do relógio do aparelho, por onde a página não rola. -->
        <div class="h-[env(safe-area-inset-top)] shrink-0 bg-canvas" data-status-strip></div>
      } @else if (layout.mobileTopBar()) {
        <!-- Menu novo (13/11): no celular o tema e o sino ficam presos na barra de topo. -->
        <app-driver-top-bar>
          <app-theme-toggle [bare]="true" />
          @if (showBell()) {
            <app-notification-bell variant="bar" />
          }
        </app-driver-top-bar>
      }
      @if (adminArea()) {
        <app-admin-sidebar />
      } @else {
        <!-- Gaveta do celular como diálogo modal: foco entra, Tab preso, Esc fecha (review M4). -->
        <app-sidebar [modalDrawer]="true" [trialLabel]="trialLabel()" (click)="followAccess()" />
      }
      <!--
        Computador (menu novo, prancha 6): o tema e o sino ficam numa FAIXA PRÓPRIA no topo do
        <main>, que não rola — o conteúdo rola embaixo dela, num scroller só dele. Assim o sino
        não some ao rolar e também não flutua sobre a página: kebabs de linha, barras de
        ferramentas e cabeçalhos \`sticky\` das páginas nunca passam por baixo dele. A faixa
        entra no lugar do respiro de topo da página (\`--page-top-lg\`, lido pelo
        default-page-layout). No celular os dois moram na barra de topo (acima).
      -->
      <main
        class="group/main relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden transition-none"
        [@contentMargin]="contentState()"
      >
        <!-- Asaas de testes (só PLATFORM_ADMIN): faixa amarela no topo de todas as telas. -->
        <app-asaas-test-mode-bar />
        @if (!layout.mobileTopBar() && !cornerInPage()) {
          <header class="relative z-40 shrink-0" data-desktop-bar>
            <div class="max-w-8xl mx-auto flex justify-end px-4 pt-4 sm:px-6 lg:px-10" data-bell-row>
              <!-- O tema aparece SEMPRE (também no onboarding); o sino, só depois dele. -->
              <div class="flex items-center gap-2">
                <app-theme-toggle />
                @if (showBell()) {
                  <app-notification-bell />
                }
              </div>
            </div>
          </header>
        }
        <!--
          \`relative\`: o que a página posiciona com \`absolute\` (até um rádio \`sr-only\`) rola com o
          conteúdo. Sem ele, o bloco de referência é o <main>, que corta e não rola: focar esse
          campo empurra o <main> e a tela some.
        -->
        <div #mainScroller class="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip pb-[calc(var(--dock-h,0px)+var(--consent-banner-h,0px))] next:*:block" [attr.aria-busy]="layout.pageKeys().length ? null : 'true'" data-main-scroller>
          @if (cornerInPage()) {
            <!-- Visual novo, computador: tema e sino na linha do título, rolando com a página
                 (\`--page-header-end\` guarda o lugar deles). Página sem o cabeçalho comum: faixa própria. -->
            <header
              class="z-40 flex! items-center justify-end gap-2 px-4 pt-5.5 sm:px-6 lg:px-8 group-has-[app-default-page-layout]/main:absolute group-has-[app-default-page-layout]/main:right-0 group-has-[app-default-page-layout]/main:top-0"
              data-page-tools
            >
              <app-theme-toggle />
              @if (showBell()) {
                <app-notification-bell variant="round" />
              }
            </header>
          }
          <!-- Uma página por empresa: na troca a anterior é destruída na hora (\`pageKeys\`). -->
          @for (key of layout.pageKeys(); track key) {
            <router-outlet />
          }
        </div>
        <!-- Visual novo, abaixo de lg: a barra de baixo. Publica \`--dock-h\`, lido na rolagem acima. -->
        <app-shell-dock [trialLabel]="trialLabel()" />
      </main>
    </div>
    <app-notices-popup />
    <app-paywall-dialog
      [open]="paywallOpen()"
      [reason]="access.reason()"
      [hardBlock]="true"
      [canRegularize]="paywallCanRegularize()"
      [planName]="paywallPlanName()"
      [amountDue]="paywallAmount()"
      (confirmed)="goToBilling()"
      (changeCard)="goToBilling({ cartao: '1' })"
      (contactSupport)="goToSupport()"
      (acknowledged)="paywallOpen.set(false)"
    />
    <!-- Locadora adicionada esperando o 1º pagamento: folha própria, carregada sob demanda. -->
    @if (addedBlockReason(); as reason) {
      @if (addedBlockSheet(); as sheet) {
        <ng-container *ngComponentOutlet="sheet; inputs: { reason: reason }" />
      }
    }
    <!--
      Fora do main de propósito: o holofote usa coordenadas de viewport
      (position: fixed) e precisa cobrir o drawer do mobile, que também é
      fixed. Aninhá-lo no scroller do conteúdo o colocaria abaixo da sidebar na
      pilha de empilhamento.
    -->
    <app-tour-spotlight />
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
})
export class AppShell implements OnInit, OnDestroy {
  protected readonly layout = inject(LayoutStore);
  private readonly theme = inject(ThemeService);
  protected readonly uiNext = inject(UiNext);
  private readonly feed = inject(NotificationFeedService);
  protected readonly access = inject(BillingAccessService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly tour = inject(TourService);
  private readonly pastDue = inject(PastDueBannerStore);
  private readonly news = inject(NewsNoticesService);
  private readonly newsFeed = inject(NewsFeedService);
  /** "Depois" esconde o aviso de atraso até este instante (por empresa, nesta aba). */
  private readonly pastDueSnoozedUntil = signal(0);

  /** Reserva de espaço para a barra de impersonação — ver o comentário no template. */
  protected readonly impersonating = inject(ImpersonationService).active;

  /**
   * "Teste · N dias" no bloco da empresa (prancha `OnbFxTesteMenuProp`, 07/12), para dono e
   * gerente no plano de teste. Vem do `access-status` que este shell já carrega: nenhuma
   * chamada nova. Não depende de chave de liberação.
   */
  protected readonly trialLabel = computed(() => {
    const status = this.access.status();
    const role = this.session.getCompanyRoleFromToken();
    if (role !== 'OWNER' && role !== 'MANAGER') return null;
    return trialChipLabel(status, Date.now());
  });

  /** Celular no visual novo: nenhuma barra no topo. */
  protected readonly flatTop = computed(() => this.uiNext.on() && this.layout.mobileTopBar());

  /** Computador no visual novo: tema e sino dividem a linha do título. */
  protected readonly cornerInPage = computed(() => this.uiNext.on() && !this.layout.mobileTopBar());

  protected readonly paywallOpen = signal(false);
  /**
   * Only the OWNER can regularize the plan. Read from the TOKEN when the dialog opens — the
   * same source `roleGuard` and `billingAccessGuard` use — so the copy never offers
   * `/billing` to someone those guards will bounce away from it.
   */
  protected readonly paywallCanRegularize = signal(true);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /**
   * O sino só monta (e só então começa o polling do contador) depois do
   * onboarding concluído: em `/onboarding` o usuário ainda não tem empresa, e
   * pedir o feed sem tenant é ruído garantido. `sessionStorage` não é reativo,
   * por isso o cálculo é reavaliado a cada navegação via `currentUrl()`.
   *
   * O motorista não tem sino (`hasNotifications`); a troca de empresa ou de papel refaz a conta.
   */

  protected readonly showBell = computed(() => {
    const url = this.currentUrl();
    this.layout.selectedTenant();
    accessSessionVersion();
    if (url.startsWith('/onboarding') || !hasNotifications(this.session)) return false;
    return this.session.isOnboardingCompleted();
  });

  private resizeListener: (() => void) | null = null;

  /** The one element that scrolls inside the shell (the body is locked: `app-shell-active`). */
  private readonly mainScroller = viewChild<ElementRef<HTMLElement>>('mainScroller');

  /** O papel pode mudar com a aba aberta: o próximo clique já traz o menu certo. */
  protected readonly followAccess = followAccess(this.layout.isMobileOpen);

  constructor() {
    uiNextWhileAlive();

    // Sem barra de topo, cada página traz o próprio sino: o contador fica ligado aqui, para trocar de
    // página não o desligar nem pedir de novo.
    effect((onCleanup) => {
      if (!this.flatTop() || !this.showBell()) return;
      this.feed.startPolling();
      onCleanup(() => this.feed.stopPolling());
    });

    // O conteúdo rola num scroller próprio, não na janela, então a restauração de rolagem do
    // roteador não o alcança: sem isto, abrir Empresas do fim da Visão geral caía no fim da página.
    // Outra página (outro caminho) começa no topo; filtro na query e âncora mantêm a posição.
    // Voltar/avançar também volta ao topo.
    let previousUrl: string | null = this.router.url;
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        const next = e.urlAfterRedirects;
        const scroller = this.mainScroller()?.nativeElement;
        if (scroller && isPageChange(previousUrl, next)) scroller.scrollTop = 0;
        previousUrl = next;
      });

    // Lazy-load access status once the authenticated shell mounts.
    this.access.load().subscribe({ error: () => void 0 });

    // React to blocked-state transitions and show the paywall once per
    // session/day (brief §5.3).
    effect(() => {
      const blocked = this.access.isBlocked();
      // A company added through "Adicionar locadora" has its own waiting sheet.
      if (!blocked || this.access.blockedReason() !== null) {
        this.paywallOpen.set(false);
        return;
      }
      if (this.wasShownThisSession()) return;
      this.markShown();
      this.paywallCanRegularize.set(this.session.getCompanyRoleFromToken() === 'OWNER');
      this.paywallOpen.set(true);
    });

    // Aviso de cobrança recusada (dentro da carência), com o prazo de
    // `/access-status`. Bloqueado é o paywall; a Assinatura esconde o aviso.
    this.pastDue.payNow = () =>
      void this.router.navigate(['/billing'], { queryParams: { pagar: '1' } });
    this.pastDue.later = () => {
      const until = Date.now() + PAST_DUE_SNOOZE_MS;
      this.session.setItem(this.pastDueSnoozeKey(), String(until));
      this.pastDueSnoozedUntil.set(until);
    };
    effect(() => {
      const st = this.access.status();
      this.pastDueSnoozedUntil();
      const end = parseServerTime(st?.graceEndsAt ?? null);
      if (!st || st.status !== 'PAST_DUE' || st.blocked || !end) {
        this.pastDue.notice.set(null);
        return;
      }
      const lastDay = end.getTime() - Date.now() <= PAST_DUE_SNOOZE_MS;
      const snoozed = Number(this.session.getItem(this.pastDueSnoozeKey()) ?? 0) > Date.now();
      if (snoozed && !lastDay) {
        this.pastDue.notice.set(null);
        return;
      }
      this.pastDue.notice.set({
        deadline: formatDayMonthTime(end),
        canPay: this.session.getCompanyRoleFromToken() === 'OWNER',
        canDismiss: !lastDay,
      });
    });
    effect(() => this.pastDue.hidden.set(this.currentUrl().startsWith('/billing')));

    // Dicas (uma por tela) e Novidades num efeito SÓ, nesta ordem: a dica decide primeiro se
    // a visita é dela, e enquanto for (procurando a âncora, aberta, ou fechada nesta visita)
    // as Novidades esperam a próxima navegação. Uma camada por visita (redesenho de 07/12).
    // Quem merece ver cada dica, e em que tela, vive no próprio serviço.
    //
    // Novidades do produto: a mais antiga não lida, uma por sessão, no popup de avisos. Fora
    // do onboarding (ainda sem empresa) e fora de `/admin` (lá quem está é o admin da
    // plataforma). Vale para dono, gerente e motorista; o serviço ignora a sessão de suporte.
    effect(() => {
      const url = this.currentUrl();
      this.tour.onNavigate(url);
      if (this.tour.holdsOverlays()) return;
      if (url.startsWith('/onboarding') || isAdminAreaUrl(url)) return;
      if (!this.session.isOnboardingCompleted()) return;
      try {
        // Com o acesso bloqueado, a tela é do bloqueio.
        if (!this.access.isBlocked()) this.news.maybeShow();
        // "N novas" no item Novidades do menu (uma busca por pessoa e papel).
        this.newsFeed.loadUnreadCount();
      } catch {
        // A novidade é um extra: nada nela pode derrubar a casca do app.
      }
    });
  }

  /**
   * Locadora adicionada esperando o 1º pagamento. A folha sai do caminho enquanto "Suas
   * empresas" está aberta, que é para onde o "Trocar de empresa" dela leva.
   */
  protected readonly addedBlockReason = computed(() => {
    const reason = this.access.blockedReason();
    if (!reason || this.adminArea()) return null;
    return this.layout.isTenantOpen() ? null : reason;
  });

  /**
   * A folha, importada sob demanda na primeira vez que uma locadora adicionada aparece
   * bloqueada: fica num pedaço próprio do build, fora do bundle inicial (mesmo padrão do selo
   * da sidebar). Um `@defer` aqui tornaria o shell assíncrono para todos os testes que o montam.
   */
  protected readonly addedBlockSheet = signal<Type<unknown> | null>(null);
  private readonly loadAddedBlockSheet = effect(() => {
    if (!this.addedBlockReason() || untracked(this.addedBlockSheet)) return;
    import('../../added-company-block/added-company-block-sheet').then(
      (m) => this.addedBlockSheet.set(m.AddedCompanyBlockSheet),
      () => undefined,
    );
  });

  /** Em `/admin/**` a mesma casca mostra o menu da administração, de largura fixa. */
  protected readonly adminArea = computed(() => isAdminAreaUrl(this.currentUrl()));

  protected contentState(): string {
    if (this.layout.isMobile()) {
      return 'mobile';
    }
    return this.layout.isCollapsed() ? 'collapsed' : 'expanded';
  }

  /** Plano e valor da fatura em aberto, para o paywall de atraso. */
  protected readonly paywallPlanName = computed(() => {
    const name = this.access.status()?.plan?.name ?? null;
    return name ? name.charAt(0).toUpperCase() + name.slice(1).toLowerCase() : null;
  });
  protected readonly paywallAmount = computed(() => {
    const price = this.access.status()?.plan?.price ?? null;
    return price && price > 0
      ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(price).replace(/\u00A0/g, ' ')
      : null;
  });

  protected goToBilling(extra?: Record<string, string>): void {
    this.paywallOpen.set(false);
    const reason = this.access.reason();
    // Quem deve vai direto para o pagamento (mockup 07), nunca para a grade de planos.
    const owing = reason === 'PAYMENT_FAILED' || reason === 'PAST_DUE';
    const queryParams = extra ?? (owing ? { pagar: '1' } : { reason: reason ?? 'BLOCKED' });
    this.router.navigate(['/billing'], { queryParams });
  }

  protected goToSupport(): void {
    this.paywallOpen.set(false);
    this.router.navigate(['/suporte']);
  }

  ngOnInit(): void {
    this.checkBreakpoint();
    // The store is a root singleton and may already exist from BEFORE the session: the cookie
    // banner in the root component injects it on the login page, with an empty storage, and
    // login does not reload the page. Without this re-read the sidebar said "Sem Empresa" to
    // someone who owns companies (and, after logout + login, kept the previous user's). The
    // shell mounting is the one moment every session start passes through.
    this.layout.refreshTenants();
    this.layout.ensureMembershipsLoaded();
    this.resizeListener = () => this.checkBreakpoint();
    window.addEventListener('resize', this.resizeListener);
    // Trava scroll do body — só o main scrolla; sem isso ficam dois scrollbars.
    document.body.classList.add('app-shell-active');
    // Dentro do shell vale a preferência de tema; fora dele a página é sempre clara.
    this.theme.enterApp();
  }

  ngOnDestroy(): void {
    if (this.resizeListener) {
      window.removeEventListener('resize', this.resizeListener);
    }
    document.body.classList.remove('app-shell-active');
    this.theme.leaveApp();
  }

  private checkBreakpoint(): void {
    this.layout.setMobile(window.innerWidth < 1024);
  }

  private storageKey(): string {
    const companyId = this.session.getItem('selectedCompanyId') ?? 'none';
    const today = new Date().toISOString().slice(0, 10);
    return `mch:paywall-shown:${companyId}:${today}`;
  }

  private pastDueSnoozeKey(): string {
    return `mch:past-due-later:${this.session.getItem('selectedCompanyId') ?? 'none'}`;
  }

  private wasShownThisSession(): boolean {
    return this.session.getItem(this.storageKey()) === 'true';
  }

  private markShown(): void {
    this.session.setItem(this.storageKey(), 'true');
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  Type,
  untracked,
  afterNextRender,
  viewChild,
  viewChildren,
} from '@angular/core';
import { DOCUMENT, NgComponentOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { ClickOutsideDirective } from '../../utils/directives/click-outside.directive';
import { NotificationFeedService } from '../../services/notification-feed.service';
import { SessionService } from '../../services/session.service';
import { NotificationItem } from '../../types/notification-feed.types';
import { PopupMotion } from '../core/popup-motion/popup-motion';
import { BellIcon, bellIcon, bellRelativeTime, bellSections } from './bell-row';
import { BellView, DUE_ALERTS_ROLES, NotificationBellStore } from './notification-bell.store';

/** Quantidade de notificações mostradas no painel do sino. */
const PANEL_SIZE = 10;

/**
 * O painel do sino (canvas "Sino simples (opções)", prancha SimplesC), baixado na primeira
 * abertura: só o gatilho e o contador moram no pacote inicial (`NotificationBell`).
 *
 * Uma lista só de eventos de verdade (`category=EVENT`), em **Novas** (não lidas, com
 * "Marcar todas como lidas") e **Anteriores** (lidas). Cada linha: ícone do tipo, uma linha de
 * texto e o tempo relativo. Celular: folha que sobe de baixo; computador: popover.
 *
 * Dono e gerente têm, no fim, o link **Ver vencimentos**, que troca a lista pelo painel de
 * vencimentos de sempre (baixado à parte). Motorista não: `/v1/alerts/documents` é 403 para ele.
 *
 * Abre e fecha pelo `NotificationBellStore`. Recebe o foco ao nascer; `Escape` e a escolha
 * de um item fecham e devolvem o foco ao gatilho (`store.close(true)`).
 */
@Component({
  selector: 'app-bell-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ClickOutsideDirective, NgComponentOutlet, PopupMotion],
  templateUrl: './bell-panel.html',
  host: { class: 'contents' },
  styles: `
    /* Celular: folha que sobe de baixo. Computador: popover que desce do sino. */
    .bell-panel {
      animation: bell-sheet-in 320ms cubic-bezier(0.32, 0.72, 0, 1);
    }
    @media (min-width: 1024px) {
      .bell-panel {
        animation-name: bell-in;
        transform-origin: top right;
      }
      /* Vencimentos: painel largo para a tabela (sem passar da coluna de conteúdo). */
      .bell-panel[data-wide='true'] {
        width: min(780px, calc(100vw - var(--sidebar-w, 300px) - 3rem));
      }
    }
    @keyframes bell-sheet-in {
      from {
        opacity: 0.6;
        transform: translateY(40px);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @keyframes bell-in {
      from {
        opacity: 0;
        transform: translateY(-8px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bell-panel {
        animation: none;
      }
    }
  `,
})
export class BellPanel {
  /** O gatilho do sino: um toque nele não conta como "fora" (é ele quem alterna). */
  readonly trigger = input<HTMLElement | null>(null);

  private readonly feed = inject(NotificationFeedService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly store = inject(NotificationBellStore);
  private readonly doc = inject(DOCUMENT);

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly menuItems = viewChildren<ElementRef<HTMLElement>>('menuItem');

  /** O painel nasce ao abrir: o primeiro render leva o foco para dentro dele. */
  private focusOnRender = true;

  protected readonly items = this.feed.items;
  protected readonly loading = this.feed.loading;
  protected readonly error = this.feed.error;

  /** Novas (não lidas) e Anteriores (lidas); seção vazia não aparece. */
  protected readonly sections = computed(() => bellSections(this.items()));

  /** O painel nasce a cada abertura: o "agora" do tempo relativo é o da abertura. */
  private readonly now = Date.now();

  /** "Ver vencimentos" só para quem lê os vencimentos da frota (papel do TOKEN, fonte do `roleGuard`). */
  protected readonly canSeeDue = signal(
    DUE_ALERTS_ROLES.includes(this.session.getCompanyRoleFromToken() ?? ''),
  );

  /** Vista efetiva: sem acesso aos vencimentos, sempre a lista. */
  protected readonly view = computed<BellView>(() =>
    this.canSeeDue() ? this.store.view() : 'notificacoes',
  );

  /** O painel de vencimentos, baixado com `import()` na primeira vez que aparece. */
  protected readonly duePanel = signal<Type<unknown> | null>(null);
  /** O download falhou (deploy novo trocou os arquivos, rede caiu): erro + tentar de novo. */
  protected readonly duePanelFailed = signal(false);

  constructor() {
    untracked(() => {
      if (this.view() === 'notificacoes') this.loadNotifications();
    });

    // Vencimentos visível (pelo link, pelo Dashboard ou por um link antigo): baixa o painel.
    effect(() => {
      if (this.view() === 'vencimentos') untracked(() => this.ensureDuePanel());
    });

    // Foco ao abrir: depois do primeiro desenho, o primeiro item se a lista já veio; senão o
    // próprio painel (`tabindex="-1"`), e o primeiro item quando a lista chegar — desde que o
    // foco ainda esteja no painel (quem já foi para outro lugar não é puxado de volta).
    afterNextRender(() => this.focusFirst(true));
    effect(() => {
      this.menuItems();
      untracked(() => this.focusFirst(false));
    });
  }

  private focusFirst(initial: boolean): void {
    if (!this.focusOnRender) return;
    const panel = this.panel()?.nativeElement;
    const first = this.menuItems()[0]?.nativeElement;
    if (!panel) return;
    if (!initial && this.doc.activeElement !== panel) return;
    if (first) {
      this.focusOnRender = false;
      first.focus();
    } else if (initial) {
      panel.focus();
    }
  }

  /** "Ver vencimentos" e a volta para a lista. */
  protected show(view: BellView): void {
    if (this.store.view() === view) return;
    this.store.show(view);
    if (view === 'notificacoes') this.loadNotifications();
  }

  /** "Tentar de novo" do estado de erro da lista. */
  protected retryList(): void {
    this.loadNotifications();
  }

  protected icon(item: NotificationItem): BellIcon {
    return bellIcon(item.type);
  }

  /** Tempo relativo ("há 2 h", "ontem"), sem `new Date()` no template. */
  protected when(item: NotificationItem): string {
    return bellRelativeTime(item.createdAt, this.now);
  }

  /**
   * O directive escuta `pointerdown`, que dispara ANTES do `click` do gatilho. Sem ignorar
   * cliques no próprio gatilho o painel fecharia e o `click` seguinte o reabriria.
   */
  protected onClickOutside(event: Event): void {
    const triggerEl = this.trigger();
    const target = event.target;
    if (triggerEl && target instanceof Node && triggerEl.contains(target)) return;
    this.store.close();
  }

  /** Fecha e devolve o foco ao gatilho (Escape / seleção de item). */
  protected closeAndFocusTrigger(): void {
    this.store.close(true);
  }

  protected onItemClick(item: NotificationItem): void {
    const target = item.actionUrl;
    const navigate = (): void => {
      this.closeAndFocusTrigger();
      if (target) this.router.navigateByUrl(target);
    };
    if (item.read) {
      navigate();
      return;
    }
    // Nunca otimista: navega depois do 2xx, e navega mesmo se a marcação falhar.
    this.feed.markRead(item.id).subscribe({ next: navigate, error: navigate });
  }

  protected onMarkAllRead(): void {
    this.feed.markAllRead().subscribe({ error: () => void 0 });
  }

  /** Setas percorrem os itens da lista de notificações; Home/End vão às extremidades. */
  protected onPanelKeydown(event: KeyboardEvent): void {
    const elements = this.menuItems().map((ref) => ref.nativeElement);
    if (elements.length === 0) return;
    const current = elements.findIndex((el) => el === event.target);
    let next: number | null = null;

    if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % elements.length;
    else if (event.key === 'ArrowUp') next = current <= 0 ? elements.length - 1 : current - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = elements.length - 1;

    if (next === null) return;
    event.preventDefault();
    elements[next].focus();
  }

  /** "Tentar de novo" depois de o download do painel de vencimentos falhar. */
  protected retryDuePanel(): void {
    this.duePanelFailed.set(false);
    this.ensureDuePanel();
  }

  private ensureDuePanel(): void {
    if (this.duePanel() || this.duePanelFailed()) return;
    import('./due-alerts-panel').then(
      (m) => this.duePanel.set(m.DueAlertsPanel),
      () => this.duePanelFailed.set(true),
    );
  }

  private loadNotifications(): void {
    this.feed.list(false, 0, PANEL_SIZE).subscribe({ error: () => void 0 });
  }
}

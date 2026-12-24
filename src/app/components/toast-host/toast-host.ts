import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { animate, style, transition, trigger } from '@angular/animations';
import {
  NotificationCountdown,
  NotificationKind,
  NotificationService,
} from '../../services/notification.service';
import { ImpersonationService } from '../../services/impersonation.service';
import { TOP_RANK, raiseAboveAll, stayAbove } from '../core/bottom-sheet/top-layer';

interface ToastStyle {
  container: string;
  icon: string;
  /** Sobre a pílula do visual novo: preta no claro, branca no escuro. */
  iconNext: string;
  iconPath: string;
}

const KIND_STYLES: Record<NotificationKind, ToastStyle> = {
  info: {
    container: 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-200',
    icon: 'text-blue-500 dark:text-blue-300',
    iconNext: 'next:text-blue-400 next:dark:text-blue-700',
    iconPath:
      'M12 9v4m0 4h.01M12 2a10 10 0 100 20 10 10 0 000-20z',
  },
  success: {
    container: 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200',
    icon: 'text-emerald-500 dark:text-emerald-300',
    iconNext: 'next:text-emerald-400 next:dark:text-emerald-700',
    iconPath: 'M5 13l4 4L19 7',
  },
  warning: {
    container: 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200',
    icon: 'text-amber-500 dark:text-amber-300',
    iconNext: 'next:text-amber-400 next:dark:text-amber-700',
    iconPath:
      'M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
  },
  error: {
    container: 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-900 dark:text-red-200',
    icon: 'text-red-500 dark:text-red-300',
    iconNext: 'next:text-toast-danger',
    iconPath:
      'M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M12 22a10 10 0 100-20 10 10 0 000 20z',
  },
};

/** Visual novo: com mais texto que isto, o botão ao lado o espremeria em quatro linhas no celular. */
const ACTION_BESIDE_MAX = 32;

@Component({
  selector: 'app-toast-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './toast-host.html',
  // Desfaz o que o navegador põe em todo `popover`; sem o atributo nada disto se aplica.
  styles: `
    [popover] {
      height: auto;
      overflow: visible;
      background: none;
    }
    @media (max-width: 639.98px) {
      [popover] {
        top: auto;
        width: auto;
      }
    }
  `,
  animations: [
    trigger('toast', [
      // Visual novo (pranchas Luxo, `brinde`): sobe com um pulo curto e sai para baixo.
      transition('void => next', [
        style({ opacity: 0, transform: 'translateY(80px) scale(0.94)' }),
        animate('350ms cubic-bezier(0.3, 1.3, 0.5, 1)', style({ opacity: 1, transform: 'none' })),
      ]),
      transition('next => void', [
        animate('200ms ease-in', style({ opacity: 0, transform: 'translateY(40px)' })),
      ]),
      transition('void => still, still => void', []),
      transition(':enter', [
        style({ opacity: 0, transform: 'translateY(12px)' }),
        animate('180ms cubic-bezier(0.4, 0, 0.2, 1)', style({ opacity: 1, transform: 'translateY(0)' })),
      ]),
      transition(':leave', [
        animate('160ms ease-in', style({ opacity: 0, transform: 'translateY(-8px)' })),
      ]),
    ]),
  ],
})
export class ToastHost {
  private readonly notificationService = inject(NotificationService);
  private readonly impersonation = inject(ImpersonationService);
  private readonly document = inject(DOCUMENT);
  private readonly layer = viewChild.required<ElementRef<HTMLElement>>('layer');

  /**
   * No desktop os toasts moram no topo à direita — exatamente onde a barra de
   * impersonação fica. Sem este empurrão para 72px (56 da barra + 16 de
   * respiro) o aviso de "somente leitura" nasceria escondido atrás dela, e o
   * botão de encerrar a sessão ficaria coberto a cada toast.
   *
   * O `top` sai INTEIRO daqui (o template não traz `sm:top-4` estático) porque
   * duas utilities de `top` no mesmo elemento se decidiriam pela ordem do CSS
   * gerado, não pela intenção.
   */
  protected readonly topOffsetClass = computed(() =>
    this.impersonation.active() ? 'sm:top-18' : 'sm:top-4',
  );

  protected readonly toasts = computed(() => {
    const move = this.move();
    return this.notificationService.notifications().map((n) => ({
      ...n,
      styles: KIND_STYLES[n.kind],
      stacked: !!n.action && n.message.length > ACTION_BESIDE_MAX,
      move,
    }));
  });

  /** Lê a classe do `<html>`, e não o `UiNext`: este componente está no pacote inicial. */
  private move(): 'next' | 'still' | null {
    const { documentElement, defaultView } = this.document;
    if (!documentElement.classList.contains('ui-next')) return null;
    return defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'still' : 'next';
  }

  constructor() {
    afterRenderEffect(() => {
      if (this.toasts().length > 0) raiseAboveAll(this.layer().nativeElement, TOP_RANK.toast);
    });
    inject(DestroyRef).onDestroy(
      stayAbove(this.document, TOP_RANK.toast, () =>
        this.toasts().length > 0 ? this.layer().nativeElement : null,
      ),
    );
  }

  protected secondsLeft(time: NotificationCountdown): number {
    return Math.ceil(time.left() / 1000);
  }

  /** De 0 a 100. Com movimento reduzido, de segundo em segundo. */
  protected spent(time: NotificationCountdown): number {
    const left = this.move() === 'next' ? time.left() : this.secondsLeft(time) * 1000;
    return 100 * (1 - left / time.total);
  }

  protected dismiss(id: number): void {
    this.notificationService.dismiss(id);
  }

  protected ariaLive(kind: NotificationKind): 'assertive' | 'polite' {
    return kind === 'error' || kind === 'warning' ? 'assertive' : 'polite';
  }
}

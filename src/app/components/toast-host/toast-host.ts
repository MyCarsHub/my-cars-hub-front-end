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
  NotificationKind,
  NotificationService,
} from '../../services/notification.service';
import { ImpersonationService } from '../../services/impersonation.service';
import { hasTopLayer, lower, raise } from '../core/bottom-sheet/top-layer';

interface ToastStyle {
  container: string;
  icon: string;
  iconPath: string;
}

const KIND_STYLES: Record<NotificationKind, ToastStyle> = {
  info: {
    container: 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-200',
    icon: 'text-blue-500 dark:text-blue-300',
    iconPath:
      'M12 9v4m0 4h.01M12 2a10 10 0 100 20 10 10 0 000-20z',
  },
  success: {
    container: 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200',
    icon: 'text-emerald-500 dark:text-emerald-300',
    iconPath: 'M5 13l4 4L19 7',
  },
  warning: {
    container: 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200',
    icon: 'text-amber-500 dark:text-amber-300',
    iconPath:
      'M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
  },
  error: {
    container: 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-900 dark:text-red-200',
    icon: 'text-red-500 dark:text-red-300',
    iconPath:
      'M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M12 22a10 10 0 100-20 10 10 0 000 20z',
  },
};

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

  protected readonly toasts = computed(() =>
    this.notificationService.notifications().map((n) => ({
      ...n,
      styles: KIND_STYLES[n.kind],
    })),
  );

  constructor() {
    afterRenderEffect(() => {
      if (this.toasts().length > 0) this.riseAboveSheets();
    });
    // Uma folha que abre DEPOIS do aviso entra por cima dele: ele sobe de novo. O `toggle` do
    // popover não borbulha, por isso a captura.
    const onToggle = (event: Event) => {
      if (event.target === this.layer().nativeElement || this.toasts().length === 0) return;
      if ((event as ToggleEvent).newState === 'open') this.riseAboveSheets();
    };
    this.document.addEventListener('toggle', onToggle, true);
    inject(DestroyRef).onDestroy(() =>
      this.document.removeEventListener('toggle', onToggle, true),
    );
  }

  /**
   * No visual novo as folhas moram na camada do topo do navegador, acima de qualquer z-index: o
   * aviso entra nela também, por último. Lê a classe do `<html>` em vez de injetar `UiNext` porque
   * este componente está no pacote inicial.
   */
  private riseAboveSheets(): void {
    if (!hasTopLayer() || !this.document.documentElement.classList.contains('ui-next')) return;
    const layer = this.layer().nativeElement;
    layer.setAttribute('popover', 'manual');
    lower(layer);
    raise(layer);
  }

  protected dismiss(id: number): void {
    this.notificationService.dismiss(id);
  }

  protected ariaLive(kind: NotificationKind): 'assertive' | 'polite' {
    return kind === 'error' || kind === 'warning' ? 'assertive' : 'polite';
  }
}

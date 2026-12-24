import { Injectable, Signal, inject, signal } from '@angular/core';

import { TenantResetRegistry } from './tenant-reset.registry';

export type NotificationKind = 'info' | 'success' | 'warning' | 'error';

export interface Notification {
  id: number;
  kind: NotificationKind;
  message: string;
  /** Duration in ms before auto-dismiss. 0 disables the auto-dismiss. */
  duration: number;
  /** Um botão no aviso ("Desfazer"). O toque também o fecha. */
  action?: NotificationAction;
  /** O tempo que falta para a ação valer, num anel. Quem manda no tempo, e fecha, é quem avisou. */
  countdown?: NotificationCountdown;
}

export interface NotificationAction {
  readonly label: string;
  run(): void;
}

export interface NotificationCountdown {
  readonly total: number;
  /** Quanto falta, em ms. */
  readonly left: Signal<number>;
  /** O dedo ou o foco está no aviso: o tempo espera. */
  hold(on: boolean): void;
}

const DEFAULT_DURATION_MS = 5000;

/**
 * Lightweight signal-based notification bus.
 * UI layer (e.g. a mobile-first toast host) can subscribe to `notifications`
 * and render entries. Falls back to a no-op if no host is mounted, but the
 * signal always reflects the latest state so a host mounted later can catch up.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private nextId = 1;
  /** Alertas mandados nesta mesma volta do navegador. */
  private readonly fresh = new Set<number>();
  private readonly _notifications = signal<Notification[]>([]);

  readonly notifications = this._notifications.asReadonly();

  constructor() {
    // Sair da conta ou trocar de empresa: o que está na tela pode citar motorista, placa ou valor da
    // anterior. Só fica o alerta mandado neste mesmo instante, que é o motivo da saída: na entrada de
    // uma rota e na volta do Google, o interceptor avisa e quem chamou limpa em seguida. Um "salvo"
    // sai sempre: ele fala do registro, não da saída.
    inject(TenantResetRegistry).register(() => this._notifications.update((list) => list.filter((n) => this.fresh.has(n.id))));
  }

  push(
    kind: NotificationKind,
    message: string,
    duration = DEFAULT_DURATION_MS,
    action?: NotificationAction,
    countdown?: NotificationCountdown,
  ): number {
    const id = this.nextId++;
    const toast = {
      id,
      kind,
      message,
      duration,
      ...(action && { action }),
      ...(countdown && { countdown }),
    };
    this._notifications.update((list) => [...list, toast]);
    if (kind === 'warning' || kind === 'error') {
      this.fresh.add(id);
      queueMicrotask(() => this.fresh.delete(id));
    }
    if (duration > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => this.dismiss(id), duration);
    }
    return id;
  }

  dismiss(id: number): void {
    this._notifications.update((list) => list.filter((n) => n.id !== id));
  }

  info(message: string, duration?: number): void {
    this.push('info', message, duration);
  }

  success(message: string, duration?: number): void {
    this.push('success', message, duration);
  }

  warning(message: string, duration?: number): void {
    this.push('warning', message, duration);
  }

  error(message: string, duration?: number): void {
    this.push('error', message, duration);
  }
}

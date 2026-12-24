import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';

import { ApiErrorService } from '../../services/api-error.service';
import { ownedErrors } from '../../services/http-errors.context';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { isImpersonationToken } from '../company-settings/integrations/asaas-integration.viewer';
import { RentalService } from './rental.service';

/** O tempo de arrepender, na prancha `LuxoExcluir`. */
export const UNDO_MS = 5000;
const TICK_MS = 100;

const NOT_SENT = 'O aluguel não foi excluído: a sessão terminou antes.';
const REFUSED = 'Não foi possível excluir o aluguel.';
const STILL_THERE = 'O aluguel não foi excluído. Tente de novo.';
const UNKNOWN =
  'Não deu para confirmar se o aluguel foi excluído. Atualize a lista antes de tentar de novo.';

export interface RentalRemoval {
  readonly id: string;
  readonly removeOverdue: boolean;
}

/** A lista que pediu, enquanto ela está na tela. */
export interface RemovalPage {
  done(): void;
  failed(message: string): void;
}

interface Pending extends RentalRemoval {
  readonly page: RemovalPage;
  readonly who: string;
  readonly toast: number;
  readonly timer: ReturnType<typeof setInterval>;
}

/**
 * Excluir um aluguel com cinco segundos para desfazer. O servidor não devolve o que apagou, então o
 * pedido só sai quando o tempo acaba: até lá nada foi apagado, a linha é que saiu da vista.
 *
 * - Desfazer, fechar o app, sair da conta, trocar de empresa ou encerrar o suporte: não apaga nada.
 * - Sair da página: o pedido sai na hora. A pessoa já confirmou no diálogo, e o aviso com o Desfazer
 *   é da lista; esperar longe dela seria apagar sem ela ver.
 * - Um por vez: confirmar outro manda o primeiro.
 */
@Injectable({ providedIn: 'root' })
export class RentalRemovalService {
  private readonly rentals = inject(RentalService);
  private readonly notifications = inject(NotificationService);
  private readonly errors = inject(ApiErrorService);
  private readonly session = inject(SessionService);
  private readonly document = inject(DOCUMENT);

  private readonly hidden = signal<ReadonlySet<string>>(new Set());
  /** Os que saíram da vista: à espera, a caminho do servidor, ou já apagados. */
  readonly gone = this.hidden.asReadonly();

  private pending: Pending | null = null;
  /** As listas que já saíram da tela: o que faltar dizer vai no aviso. */
  private readonly left = new WeakSet<RemovalPage>();
  /** O suporte acabou com um à espera: a troca de sessão limpa os avisos, então este vem depois dela. */
  private owed = false;
  /** Muda quando a sessão muda: a resposta de um pedido da anterior não fala com a tela de agora. */
  private era = 0;

  constructor() {
    const registry = inject(TenantResetRegistry);
    registry.register(() => this.forget());
    registry.registerUnsent(() => {
      if (!this.pending) return;
      this.undo();
      this.owed = true;
    });
    this.document.defaultView?.addEventListener('pagehide', () => this.undo());
  }

  schedule(removal: RentalRemoval, page: RemovalPage): void {
    this.sendNow();
    const left = signal(UNDO_MS);
    let held = false;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      // Com o dedo no aviso, ou o app fora da tela, o tempo não anda.
      if (!held && !this.document.hidden) left.update((ms) => Math.max(0, ms - (now - last)));
      last = now;
      if (left() === 0) this.sendNow();
    }, TICK_MS);
    const toast = this.notifications.push(
      'success',
      'Aluguel excluído',
      0,
      { label: 'Desfazer', run: () => this.undo() },
      { total: UNDO_MS, left, hold: (on) => (held = on) },
    );
    this.pending = { ...removal, page, who: this.who(), toast, timer };
    this.hide(removal.id, true);
  }

  /** A lista saiu da tela. */
  leave(page: RemovalPage): void {
    this.left.add(page);
    if (this.pending?.page === page) this.sendNow();
  }

  private undo(): void {
    const { pending } = this;
    if (!pending) return;
    this.settle(pending);
    this.hide(pending.id, false);
  }

  private forget(): void {
    this.era++;
    if (this.pending) this.settle(this.pending);
    this.hidden.set(new Set());
    if (this.owed) this.notifications.warning(NOT_SENT);
    this.owed = false;
  }

  private sendNow(): void {
    const { pending } = this;
    if (!pending) return;
    if (pending.who !== this.who()) {
      this.undo();
      return;
    }
    this.settle(pending);
    const { era } = this;
    const mine = (then: () => void) => (): void => {
      if (era === this.era) then();
    };
    this.rentals.remove(pending.id, pending.removeOverdue, ownedErrors()).subscribe({
      next: mine(() => this.finished(pending)),
      error: (error: unknown) => mine(() => this.refused(pending, error))(),
    });
  }

  private refused(pending: Pending, error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 404) {
      this.finished(pending);
      return;
    }
    if (status !== 0 && status < 500) {
      this.bringBack(pending, this.errors.messageFor(error, REFUSED));
      return;
    }
    // A resposta se perdeu, e o pedido pode ter valido: antes de dizer qualquer coisa, lê de novo.
    const { era } = this;
    this.rentals.getById(pending.id, ownedErrors()).subscribe({
      next: () => {
        if (era === this.era) this.bringBack(pending, STILL_THERE);
      },
      error: (read: unknown) => {
        if (era !== this.era) return;
        if (read instanceof HttpErrorResponse && read.status === 404) this.finished(pending);
        else this.bringBack(pending, UNKNOWN);
      },
    });
  }

  private finished({ page }: Pending): void {
    if (!this.left.has(page)) page.done();
  }

  private bringBack(pending: Pending, message: string): void {
    this.hide(pending.id, false);
    if (this.left.has(pending.page)) this.notifications.error(message);
    else pending.page.failed(message);
  }

  private settle(pending: Pending): void {
    clearInterval(pending.timer);
    this.notifications.dismiss(pending.toast);
    this.pending = null;
  }

  private hide(id: string, hidden: boolean): void {
    this.hidden.update((ids) => {
      const next = new Set(ids);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** De quem é a sessão agora: pessoa, empresa, e se é o suporte olhando por ela. */
  private who(): string {
    const { session } = this;
    const support = isImpersonationToken(session.getToken());
    return JSON.stringify([session.getUserId(), session.getCompanyIdFromToken(), support]);
  }
}

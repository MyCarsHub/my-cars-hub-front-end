import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout } from 'rxjs';

import { ApiErrorService } from '../../../services/api-error.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { isAnswerLost } from '../../../services/record-write';
import { injectSameSession } from '../../../services/still-here';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { TURN_ON_TIMEOUT_MS } from './fine-lookup-turn-on';

/**
 * Desligar a busca automática, depois da pergunta. O limite do "Buscar agora" segue como está agora
 * no servidor, relido antes de gravar.
 * Resposta perdida: a situação é lida de novo antes de dizer qualquer coisa. Precisa de um contexto
 * de injeção.
 */
export class LookupTurnOff {
  private readonly service = inject(FineLookupSettingsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly toasts = inject(NotificationService);
  private readonly life = inject(DestroyRef);
  private readonly since = injectSameSession();

  readonly asking = signal(false);
  readonly busy = signal(false);

  constructor(private readonly read: (settings: FineLookupSettings) => void) {}

  ask(): void {
    this.asking.set(true);
  }

  cancel(): void {
    if (!this.busy()) this.asking.set(false);
  }

  confirm(): void {
    if (!this.asking() || this.busy()) return;
    this.busy.set(true);
    const same = this.since();
    this.service
      .get()
      .pipe(timeout(TURN_ON_TIMEOUT_MS), takeUntilDestroyed(this.life))
      .subscribe({
        next: (now) => {
          if (!same()) return;
          if (now.frequency === 'NONE') this.settle(now);
          else this.send(now.manualCapCents, same);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          if (!same()) return;
          this.finish();
          this.toasts.error('Não foi possível desligar a busca. Tente de novo.');
        },
      });
  }

  private send(manualCapCents: number, same: () => boolean): void {
    const body = { frequency: 'NONE', manualCapCents, dayOfMonth: null, weekday: null } as const;
    this.service
      .update(body, ownedErrors())
      .pipe(timeout(TURN_ON_TIMEOUT_MS), takeUntilDestroyed(this.life))
      .subscribe({
        next: (saved) => same() && this.settle(saved),
        error: (err: unknown) => {
          if (!same()) return;
          if (isAnswerLost(err)) {
            this.apiErrors.claim(err);
            this.reread(same);
            return;
          }
          this.finish();
          this.toasts.error(this.apiErrors.messageFor(err, 'Não foi possível desligar a busca. Tente de novo.'));
        },
      });
  }

  private reread(same: () => boolean): void {
    this.service
      .get()
      .pipe(timeout(TURN_ON_TIMEOUT_MS), takeUntilDestroyed(this.life))
      .subscribe({
        next: (now) => same() && this.settle(now, 'A busca ainda aparece ligada. Espere um minuto, recarregue a página e confira.'),
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          if (!same()) return;
          this.finish();
          this.toasts.error('Não conseguimos confirmar se a busca desligou. Recarregue a página e confira.');
        },
      });
  }

  private settle(now: FineLookupSettings, stillOn = 'A busca continua ligada. Tente desligar de novo.'): void {
    this.read(now);
    this.finish();
    if (now.frequency === 'NONE') this.toasts.success('Busca automática desligada.');
    else this.toasts.error(stillOn);
  }

  private finish(): void {
    this.busy.set(false);
    this.asking.set(false);
  }
}

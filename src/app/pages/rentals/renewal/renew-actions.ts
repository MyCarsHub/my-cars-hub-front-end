import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { UiNext } from '../../../services/ui-next.service';

/**
 * The buttons at the bottom of "Renovar aluguel", in both looks. It only draws: the sheet decides
 * what may be sent and sends it.
 */
@Component({
  selector: 'app-renew-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  host: { class: 'block' },
  styles: `
    .rn-act { display: flex; flex-direction: column; gap: 10px; }
    .rn-go {
      display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 52px; border: 0; border-radius: 12px;
      background: var(--color-primary-500); color: var(--color-white); font: inherit; font-size: 17px; line-height: 24px; font-weight: 600; cursor: pointer;
    }
    .rn-go:disabled { opacity: 0.45; cursor: not-allowed; }
    .rn-no {
      width: 100%; min-height: 48px; border: 0; border-radius: 12px; background: transparent; cursor: pointer;
      font: inherit; font-size: 16px; font-weight: 600; color: var(--color-fg-muted);
    }
    .rn-go:focus-visible, .rn-no:focus-visible { outline: 2px solid var(--color-primary-400); outline-offset: 2px; }
  `,
  template: `
    @if (next()) {
      <div class="flex flex-wrap-reverse gap-2">
        @if (taken()) {
          <button appButton="neutral" type="button" class="min-w-fit grow basis-2/5" data-testid="renew-back" (click)="dismiss.emit()">Voltar</button>
          @if (canFit()) {
            <button appButton="primary" type="button" class="min-w-fit grow basis-2/5" data-testid="renew-fit" (click)="fit.emit()">Renovar até {{ until() }}</button>
          }
        } @else {
          <button appButton="neutral" type="button" class="min-w-fit grow basis-2/5" data-testid="renew-cancel" [disabled]="saving()" (click)="dismiss.emit()">Cancelar</button>
          <button
            appButton="primary"
            type="button"
            class="min-w-fit grow basis-2/5"
            data-testid="renew-submit"
            [disabled]="!busy() && !canSubmit()"
            [phase]="busy() ? 'busy' : 'idle'"
            (click)="send.emit()"
          >Renovar e criar cobranças</button>
        }
      </div>
    } @else {
      <div class="rn-act">
        @if (taken()) {
          @if (canFit()) {
            <button type="button" class="rn-go" data-testid="renew-fit" (click)="fit.emit()">Renovar até {{ until() }}</button>
          }
          <button type="button" class="rn-no" data-testid="renew-back" (click)="dismiss.emit()">Voltar</button>
        } @else {
          <button
            type="button"
            class="rn-go"
            data-testid="renew-submit"
            [disabled]="!canSubmit()"
            [attr.aria-busy]="busy() ? 'true' : null"
            (click)="send.emit()"
          >
            {{ busy() ? 'Renovando…' : 'Renovar e criar cobranças' }}
          </button>
          <button type="button" class="rn-no" data-testid="renew-cancel" [disabled]="saving()" (click)="dismiss.emit()">Cancelar</button>
        }
      </div>
    }
  `,
})
export class RenewActions {
  protected readonly next = inject(UiNext).on;

  /** The car is taken before the new end: the only ways out are a shorter renewal or going back. */
  readonly taken = input(false);
  readonly canFit = input(false);
  readonly until = input('');
  readonly canSubmit = input(false);
  readonly busy = input(false);
  readonly saving = input(false);

  readonly fit = output<void>();
  readonly send = output<void>();
  readonly dismiss = output<void>();
}

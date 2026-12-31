import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface ReconcileNote {
  readonly chargeId: string;
  readonly tone: 'success' | 'info' | 'error';
  readonly message: string;
}

const TONE: Record<ReconcileNote['tone'], string> = {
  success: 'text-emerald-700 dark:text-emerald-300',
  info: 'text-fg-muted',
  error: 'text-rose-700 dark:text-rose-300',
};

/** O resultado da última consulta ao Asaas, na linha da cobrança dela (erro = alert, resto = status). */
@Component({
  selector: 'app-charge-reconcile-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (own(); as n) {
      <p class="mt-1 text-xs leading-relaxed" [attr.role]="n.tone === 'error' ? 'alert' : 'status'" [class]="tone[n.tone]">
        {{ n.message }}
      </p>
    }
  `,
})
export class ChargeReconcileNote {
  readonly chargeId = input.required<string>();
  readonly note = input.required<ReconcileNote | null>();
  protected readonly tone = TONE;
  protected readonly own = computed(() => {
    const note = this.note();
    return note?.chargeId === this.chargeId() ? note : null;
  });
}

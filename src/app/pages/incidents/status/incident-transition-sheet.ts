import { ChangeDetectionStrategy, Component, computed, input, model, output, signal } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { LOCKED_WHY, LockedFields, type LockedRow } from '../../../components/form-field/locked-fields';
import { IncidentMoneyField } from '../incident-money-field';
import type { OfferedTransition } from '../incident-status-card';

/** O gesto, no título e no botão da folha. */
const WORDS: Readonly<Record<string, readonly [title: string, subtitle: string]>> = {
  IN_REPAIR: ['Marcar em reparo', 'O carro está na oficina.'],
  RESOLVED: ['Marcar resolvido', 'O carro voltou a rodar. Não dá para reabrir depois.'],
  WRITTEN_OFF: ['Marcar perda total', 'O carro não volta a rodar. Não dá para reabrir depois.'],
  FILED: ['Acionar o seguro', 'Guarde o número que a seguradora deu.'],
  APPROVED: ['Marcar aprovado', 'A seguradora vai pagar.'],
  DENIED: ['Marcar negado', 'A seguradora não vai pagar. Não dá para reabrir depois.'],
  PAID: ['Marcar indenizado', 'A seguradora pagou. Não dá para reabrir depois.'],
};

const FIELD =
  'w-full rounded-field border border-edge-field bg-surface-muted px-4 py-3 text-base text-fg-body transition-colors ' +
  'focus:border-primary-600 focus:ring-2 focus:ring-primary-600';

/** A folha de um passo do sinistro no visual novo. Quem guarda, confere e envia é o `IncidentStatusCard`. */
@Component({
  selector: 'app-incident-transition-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BannerInView, BottomSheet, Button, IncidentMoneyField, LockedFields],
  template: `
    @let step = option();
    <app-bottom-sheet comesBack [title]="words()[0]" [subtitle]="words()[1]" [closable]="false" [busy]="saving()" (closed)="closed.emit()">
      <div class="space-y-5">
        @if (locked().length) {
          <app-locked-fields [rows]="locked()" [why]="why" />
        }
        @if (step.needsActualCost && values()) {
          <app-incident-money-field label="Custo real" controlId="incident-actual-cost" hint="Quanto o reparo ou a perda custou de fato."
            [required]="true" [(value)]="actualCost" (refused)="refuse('cost', $event)" />
        }
        @if (step.needsActualCost && report()) {
          <div>
            <label class="mb-1.5 block text-sm font-medium text-fg-soft" for="incident-notes">Observação do encerramento</label>
            <textarea id="incident-notes" rows="3" [class]="field" [value]="notes()" (input)="notes.set(read($event))"
              aria-describedby="incident-notes-hint"></textarea>
            <p id="incident-notes-hint" class="mt-1.5 text-sm text-fg-muted">Opcional. Entra junto das notas que já existem.</p>
          </div>
        }
        @if (step.needsClaimNumber) {
          <div>
            <label class="mb-1.5 block text-sm font-medium text-fg-soft" for="incident-claim-number">
              Número do sinistro na seguradora <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
            </label>
            <input id="incident-claim-number" type="text" maxlength="60" autocomplete="off" aria-required="true" [class]="field"
              [value]="claimNumber()" (input)="claimNumber.set(read($event))" />
          </div>
        }
        @if (step.needsIndemnified && values()) {
          <app-incident-money-field label="Valor indenizado" controlId="incident-indemnified" hint="Quanto a seguradora pagou."
            [required]="true" [(value)]="indemnified" (refused)="refuse('indemnified', $event)" />
        }
        @if (step.dimension === 'INSURANCE' && values()) {
          <app-incident-money-field label="Franquia paga" controlId="incident-deductible"
            hint="Opcional. Corrija se a seguradora cobrou outro valor." [(value)]="deductible" (refused)="refuse('deductible', $event)" />
        }
        @if (error(); as message) {
          <app-alert-banner appInView variant="error" [message]="message" />
        }
      </div>
      <div sheetFooter class="flex flex-wrap-reverse gap-2">
        <button appButton="neutral" type="button" class="min-w-fit grow basis-1/4" [disabled]="saving()" (click)="closed.emit()">Voltar</button>
        <button appButton type="button" class="min-w-fit grow basis-2/5" data-confirm [disabled]="!saving() && (!ready() || refused().length > 0)"
          [phase]="saving() ? 'busy' : 'idle'" (click)="confirmed.emit()">{{ words()[0] }}</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class IncidentTransitionSheet {
  readonly option = input.required<OfferedTransition>();
  readonly saving = input(false);
  readonly ready = input(false);
  readonly error = input<string | null>(null);
  /** Stored values that the person reads and does not write. */
  readonly locked = input<readonly LockedRow[]>([]);
  readonly values = input(true);
  /** Without it, only the values of the step are sent. */
  readonly report = input(true);
  protected readonly why = LOCKED_WHY.expenses;
  readonly actualCost = model<number | null>(null);
  readonly claimNumber = model('');
  readonly indemnified = model<number | null>(null);
  readonly deductible = model<number | null>(null);
  readonly notes = model('');
  readonly closed = output<void>();
  readonly confirmed = output<void>();

  protected readonly field = FIELD;
  protected readonly words = computed(() => WORDS[this.option().target] ?? [this.option().targetLabel, '']);
  /** Os valores escritos de um jeito que não é dinheiro: enquanto houver um, a folha não envia. */
  protected readonly refused = signal<readonly string[]>([]);

  protected refuse(name: string, yes: boolean): void {
    this.refused.update((all) => [...all.filter((one) => one !== name), ...(yes ? [name] : [])]);
  }

  protected read(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }
}

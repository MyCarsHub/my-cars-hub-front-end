import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';

import { SwitchRow } from '../../../components/access-row/switch-row';
import { DateField } from '../../../components/core/date-field/date-field';
import { FormDate } from '../../../components/form-field/form-date';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { type FieldsLock, LockedFields } from '../../../components/form-field/locked-fields';
import type { RentalGroup } from './rental-form-next';

/** A retirada em pedaços: a hora, e o dia só quando ele não é o primeiro do aluguel. */
export interface PickupParts {
  readonly time: string;
  readonly otherDay: boolean;
  readonly day: string;
}

/** "2026-12-24T09:00" de um aluguel que começa dia 23 → 09:00, em outro dia, 24/12. */
export function splitPickup(pickup: string, start: string): PickupParts {
  const day = pickup.slice(0, 10);
  return { time: pickup.slice(11, 16), otherDay: day !== '' && day !== start, day };
}

/** O texto que o formulário sempre guardou; `''` enquanto falta o dia ou a hora. */
export function joinPickup(parts: PickupParts, start: string): string {
  const day = parts.otherDay ? parts.day : start;
  return day && parts.time ? `${day}T${parts.time}` : '';
}

/**
 * Cartão Período: o primeiro dia, a hora, a devolução e, quando ele pega o carro em outro dia, o dia
 * da retirada. O controle continua sendo um só (`pickupDate`, dia e hora); com a chave desligada o
 * dia dele é o primeiro do aluguel e o acompanha.
 */
@Component({
  selector: 'app-rf-period',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DateField, FieldControl, FormDate, FormField, LockedFields, SwitchRow],
  host: { class: '@container block' },
  template: `
    @if (dates(); as l) {
      <app-locked-fields class="mb-5" data-testid="dates-locked" [rows]="l.rows" [why]="l.why" />
    }
    <div class="grid gap-x-4 gap-y-5 @lg:grid-cols-2">
      <div [class]="dates() ? 'min-w-0' : 'grid grid-cols-[minmax(0,8fr)_minmax(0,5fr)] gap-3'">
        @if (!dates()) {
        <app-form-date
          label="Pega o carro em"
          controlId="rental-start"
          [required]="true"
          [control]="group().controls.startDate"
          [messages]="startMessages()"
        />
        }
        <app-form-field
          [label]="dates() ? 'Hora da retirada' : 'Às'"
          controlId="rental-pickup-time"
          [required]="true"
          [error]="parts().otherDay ? null : pickupError()"
        >
          <input
            appFieldControl
            [type]="locked() ? 'text' : 'time'"
            class="w-full min-w-0 border bg-surface-muted px-4 text-fg-body tabular-nums disabled:opacity-60"
            [value]="parts().time"
            [disabled]="locked()"
            (input)="change({ time: time.value })"
            (blur)="group().controls.pickupDate.markAsTouched()"
            #time
          />
        </app-form-field>
      </div>
      @if (!dates()) {
      <div class="min-w-0">
        <app-form-date
          label="Devolve em"
          controlId="rental-end"
          [required]="true"
          [hint]="endBeforeStart() ? '' : length()"
          [control]="group().controls.endDate"
          [messages]="endMessages()"
        />
        @if (endBeforeStart()) {
          <p class="mt-1 text-sm text-rose-600 dark:text-rose-300" role="alert">
            A data final deve ser igual ou depois do início.
          </p>
        }
      </div>
      }
      <app-switch-row
        class="@lg:col-span-2"
        label="Ele pega o carro em outro dia"
        hint="Quando a retirada não é no primeiro dia do aluguel."
        [tip]="pickupHint() ?? ''"
        [checked]="parts().otherDay"
        [disabled]="locked()"
        (checkedChange)="change({ otherDay: $event })"
      />
      @if (parts().otherDay) {
        <app-date-field
          label="Dia da retirada"
          controlId="rental-pickup-day"
          testId="rental-pickup-day"
          [hint]="pickupHint() ?? ''"
          [min]="start() || null"
          [max]="end() || null"
          [disabled]="locked()"
          [message]="pickupError()"
          [value]="parts().day"
          (valueChange)="change({ day: $event })"
          (left)="group().controls.pickupDate.markAsTouched()"
        />
      }
    </div>
  `,
})
export class PeriodFields {
  readonly group = input.required<RentalGroup>();
  readonly start = input('');
  readonly end = input('');
  /** O valor de `pickupDate`. */
  readonly pickup = input('');
  readonly locked = input(false);
  /** First and last day as text, for who does not change charges; the pickup stays a field. */
  readonly dates = input<FieldsLock | null>(null);
  /** "204 dias, 29 semanas." */
  readonly length = input('');
  readonly endBeforeStart = input(false);
  readonly pickupHint = input<string | null>(null);
  readonly pickupError = input<string | null>(null);
  readonly startMessages = input<Readonly<Record<string, string>>>({});
  readonly endMessages = input<Readonly<Record<string, string>>>({});

  /** O que veio do formulário; enquanto falta um pedaço (o controle está vazio), o que já se digitou. */
  protected readonly parts = linkedSignal<string, PickupParts>({
    source: this.pickup,
    computation: (pickup, previous) => {
      const start = untracked(this.start);
      const held = previous?.value;
      // Só o formulário inteiro em branco leva a hora: apagar o primeiro dia não é apagar a retirada.
      const cleared = pickup === '' && untracked(this.group).pristine;
      return held && !cleared && joinPickup(held, start) === pickup ? held : splitPickup(pickup, start);
    },
  });

  constructor() {
    // O primeiro dia mudou: com a chave desligada, a retirada vai junto.
    effect(() => {
      this.start();
      untracked(() => this.write());
    });
  }

  protected change(part: Partial<PickupParts>): void {
    this.group().controls.pickupDate.markAsDirty();
    // Ligou a chave: o dia começa no primeiro do aluguel, à espera do certo.
    const day = part.otherDay ? { day: this.start() } : {};
    this.parts.update((now) => ({ ...now, ...part, ...day }));
    this.write();
  }

  private write(): void {
    const control = this.group().controls.pickupDate;
    const value = joinPickup(this.parts(), this.start());
    if (control.enabled && control.value !== value) control.setValue(value);
  }
}

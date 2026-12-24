import { ChangeDetectionStrategy, Component, DestroyRef, type OnInit, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, StatusChangeEvent, TouchedChangeEvent, Validators } from '@angular/forms';

import { FormDate } from '../../../components/form-field/form-date';
import { FieldControl, FormField } from '../../../components/form-field/form-field';

const DAY = { required: 'Informe o dia.' };
const HOUR = { required: 'Informe a hora.' };

/**
 * O "quando" do sinistro no visual novo: o dia e a hora em dois campos, no mesmo controle
 * `yyyy-MM-ddTHH:mm` do campo único de hoje. Com só um dos dois o controle fica vazio.
 */
@Component({
  selector: 'app-incident-when-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldControl, FormDate, FormField, ReactiveFormsModule],
  // Dois itens da grade de quem usa.
  host: { class: 'contents' },
  template: `
    <app-form-date label="Quando aconteceu" controlId="incident-day" data-control="occurredAt" [required]="true" hint="Não pode ser no futuro."
      [control]="day" [max]="max()" [messages]="dayMessages" />
    <app-form-field label="Às" controlId="incident-hour" hint="Ex.: 14:30" [required]="true" [control]="hour" [messages]="hourMessages">
      <input appFieldControl type="time" [formControl]="hour" aria-label="Hora em que aconteceu"
        class="w-full rounded-xl border bg-surface-muted px-4 py-3 text-base text-fg-body tabular-nums transition-colors
               focus:border-primary-600 focus:ring-2 focus:ring-primary-600" />
    </app-form-field>
  `,
})
export class IncidentWhenField implements OnInit {
  readonly control = input.required<FormControl<string>>();
  /** Hoje, `yyyy-MM-dd`: o calendário não oferece os dias depois dele. */
  readonly max = input<string | null>(null);

  private readonly destroyRef = inject(DestroyRef);
  protected readonly dayMessages = DAY;
  protected readonly hourMessages = HOUR;
  protected readonly day = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  protected readonly hour = new FormControl('', { nonNullable: true, validators: [Validators.required] });

  /** O valor veio do formulário: os dois campos o mostram, sem devolvê-lo. */
  private showing = false;

  ngOnInit(): void {
    const outer = this.control();
    this.show(outer.value);
    if (outer.touched) this.touch();
    outer.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (value !== this.joined()) this.show(value);
    });
    outer.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof TouchedChangeEvent && event.touched) this.touch();
      // O que o servidor recusou (dia no futuro) aparece embaixo do dia.
      const refused = outer.errors?.['serverError'];
      if (event instanceof StatusChangeEvent) {
        if (refused) this.day.setErrors({ serverError: refused });
        else if (this.day.errors?.['serverError']) this.day.updateValueAndValidity();
      }
    });
    for (const part of [this.day, this.hour]) {
      part.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        if (this.showing) return;
        outer.setValue(this.joined());
        outer.markAsDirty();
      });
    }
  }

  private joined(): string {
    return this.day.value && this.hour.value ? `${this.day.value}T${this.hour.value}` : '';
  }

  private show(value: string): void {
    this.showing = true;
    this.day.setValue(value.slice(0, 10));
    this.hour.setValue(value.slice(11, 16));
    this.showing = false;
  }

  private touch(): void {
    this.day.markAsTouched();
    this.hour.markAsTouched();
  }
}

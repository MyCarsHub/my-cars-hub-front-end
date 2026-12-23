import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { Icon } from '../core/icon/icon';
import type { IconName } from '../core/icon/icon-set';

export type AlertVariant = 'error' | 'warning' | 'success' | 'info';

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  error: 'bg-rose-50 dark:bg-rose-500/10 border-rose-100 dark:border-rose-500/20 text-rose-800 dark:text-rose-200',
  warning: 'bg-amber-50 dark:bg-amber-500/10 border-amber-100 dark:border-amber-500/20 text-amber-800 dark:text-amber-200',
  success: 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-100 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-200',
  info: 'bg-sky-50 dark:bg-sky-500/10 border-sky-100 dark:border-sky-500/20 text-sky-800 dark:text-sky-200',
};

/** Visual novo: pintado, com o par de texto que passa AA sobre cada cor. */
const PAINTED: Record<AlertVariant, { readonly paint: string; readonly icon: IconName }> = {
  error: { paint: 'bg-rose-700 text-white', icon: 'alert' },
  warning: { paint: 'bg-amber-300 text-black', icon: 'alert' },
  success: { paint: 'bg-emerald-700 text-white', icon: 'check-circle' },
  info: { paint: 'bg-brand-blue text-on-brand-blue', icon: 'info' },
};

/**
 * Inline banner for form-level / screen-level messages that have no single field
 * to attach to (business rules, load failures, permission notices).
 *
 * Errors and warnings get `role="alert"` (interrupts the screen reader); success and
 * info get `role="status"` (polite). Render it inside an `@if` so the role is present
 * at insertion time — that is what makes it announce.
 *
 * Business errors go HERE, never in a toast.
 */
@Component({
  selector: 'app-alert-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  // Alcança o conteúdo projetado: sobre a tinta, link, botão e texto sem fundo próprio usam a cor
  // do aviso (a cor que a tela escreveu foi pensada para o fundo claro de hoje).
  encapsulation: ViewEncapsulation.None,
  styles: `
    .alert-painted :is(a, button, p, span, strong, b, li):not([class^='bg-'], [class*=' bg-']) { color: inherit; }
    .alert-painted .text-xs { font-size: 0.875rem; line-height: 1.25rem; }
  `,
  template: `
    <div
      [class]="classes()"
      [attr.role]="role()"
      class="p-3 text-sm flex items-start gap-2"
    >
      @if (next()) {
        <app-icon [name]="painted().icon" [size]="20" />
      }
      <span class="flex-1 min-w-0 break-words">
        @if (message()) {
          {{ message() }}
        }
        <ng-content />
      </span>
    </div>
  `,
})
export class AlertBanner {
  readonly variant = input<AlertVariant>('error');
  readonly message = input('');

  protected readonly next = inject(UiNext).on;
  protected readonly painted = computed(() => PAINTED[this.variant()]);
  protected readonly classes = computed(() =>
    this.next()
      ? `alert-painted rounded-inner font-medium ${this.painted().paint}`
      : `rounded-xl border ${VARIANT_CLASSES[this.variant()]}`,
  );
  protected readonly role = computed(() =>
    this.variant() === 'error' || this.variant() === 'warning' ? 'alert' : 'status',
  );
}

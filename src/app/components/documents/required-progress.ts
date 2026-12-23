import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * "2 de 3 documentos essenciais anexados.": o número que responde "o que ainda falta?" antes de o
 * usuário abrir qualquer coisa. Conta só os tipos essenciais.
 */
@Component({
  selector: 'app-required-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div
      class="flex items-center gap-3 rounded-inner border p-3 next:border-0"
      [class.border-success-100]="complete()"
      [class.dark:border-success-500/20]="complete()"
      [class.bg-success-50]="complete()"
      [class.dark:bg-success-500/10]="complete()"
      [class.border-primary-100]="!complete()"
      [class.dark:border-primary-500/20]="!complete()"
      [class.bg-primary-50]="!complete()"
      [class.dark:bg-primary-500/10]="!complete()"
      role="status"
      aria-live="polite"
    >
      <span
        class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        [class.bg-success-700]="complete()"
        [class.text-white]="complete()"
        [class.bg-primary-100]="!complete()"
        [class.dark:bg-primary-500/15]="!complete()"
        [class.text-primary-800]="!complete()"
        [class.dark:text-primary-400]="!complete()"
        aria-hidden="true"
      >
        @if (complete()) {
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        } @else {
          <span class="text-xs font-semibold tabular-nums">{{ filled() }}</span>
        }
      </span>
      <p
        class="text-sm font-medium"
        [class.text-success-900]="complete()"
        [class.dark:text-emerald-300]="complete()"
        [class.text-primary-900]="!complete()"
        [class.dark:text-primary-400]="!complete()"
      >
        @if (complete()) {
          Todos os documentos essenciais foram anexados.
        } @else {
          {{ filled() }} de {{ total() }} documentos essenciais anexados.
        }
      </p>
    </div>
  `,
})
export class RequiredProgress {
  readonly filled = input.required<number>();
  readonly total = input.required<number>();

  protected readonly complete = computed(() => this.filled() === this.total());
}

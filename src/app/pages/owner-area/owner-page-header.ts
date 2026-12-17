import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Título grande, estilo iOS, com uma linha de apoio. Ações à direita por projeção. */
@Component({
  selector: 'app-owner-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="owner-rise flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pb-5 pt-2 lg:pb-7">
      <div class="min-w-0">
        <h1 class="owner-balance text-[28px] font-bold leading-tight tracking-tight text-fg lg:text-[32px]">
          {{ title() }}
        </h1>
        @if (subtitle()) {
          <p class="owner-balance mt-1 text-[15px] text-fg-subtle">{{ subtitle() }}</p>
        }
      </div>
      <ng-content />
    </div>
  `,
})
export class OwnerPageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input('');
}

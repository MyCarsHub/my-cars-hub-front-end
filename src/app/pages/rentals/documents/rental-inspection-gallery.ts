import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface InspectionShot {
  readonly angle: string;
  readonly label: string;
  readonly photo: { readonly signedUrl?: string | null } | null;
}

/** The photos of an inspection for who only follows the rental: what was taken, nothing to press. */
@Component({
  selector: 'app-rental-inspection-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (taken().length > 0) {
      <ul role="list" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        @for (shot of taken(); track shot.angle) {
          <li class="relative aspect-square overflow-hidden rounded-xl bg-surface-muted">
            @if (shot.photo?.signedUrl; as url) {
              <img [src]="url" [alt]="shot.label" class="absolute inset-0 size-full object-cover" />
            }
            <span
              aria-hidden="true"
              class="absolute inset-x-0 bottom-0 truncate bg-black/60 px-2 py-1 text-xs font-medium text-white"
              >{{ shot.label }}</span
            >
          </li>
        }
      </ul>
    } @else {
      <p class="text-sm text-fg-muted">Nenhuma foto enviada ainda.</p>
    }
  `,
})
export class RentalInspectionGallery {
  readonly shots = input.required<readonly InspectionShot[]>();
  protected readonly taken = computed(() => this.shots().filter((s) => s.photo));
}

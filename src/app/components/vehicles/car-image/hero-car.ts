import type { ImageLoaderConfig } from '@angular/common';

/**
 * The large car of a scene (log-in, status page). `app-car-image` stops at 960 px and frames the
 * car for cards; this one goes up to 1900 px. Same rule as there: new artwork goes in a new
 * folder, never over the old.
 */
export const HERO_CAR = '/cars/hero/v1/sedan-white-three-quarter-light';

/** `IMAGE_LOADER` of the component that draws it: 960, 1536 and 1900 px files. */
export function heroCarFile({ src, width }: ImageLoaderConfig): string {
  return src === HERO_CAR ? `${HERO_CAR}-${width ?? 960}.webp` : src;
}

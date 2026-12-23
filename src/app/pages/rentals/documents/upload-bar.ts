import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The bar of an upload with no percentage: `withFetch()` never reports upload progress, so the bar
 * only says that the file is on its way. Both looks of the contract use it.
 *
 * Reduced motion: the bar stands still at a PARTIAL width on purpose, because a full one would read
 * as finished.
 */
@Component({
  selector: 'app-upload-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'progressbar',
    'aria-label': 'Enviando contrato',
    class:
      'block h-1.5 rounded-full bg-primary-100 dark:bg-primary-500/15 overflow-hidden ' +
      'next:h-3 next:bg-surface-strong',
  },
  template: `<div
    class="h-full w-1/3 rounded-full bg-primary-500 next:bg-brand-blue indeterminate-bar"
  ></div>`,
  styles: `
    .indeterminate-bar {
      animation: contract-upload-indeterminate 1.2s ease-in-out infinite;
    }
    @keyframes contract-upload-indeterminate {
      0% {
        transform: translateX(-110%);
      }
      100% {
        transform: translateX(310%);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .indeterminate-bar {
        animation: none;
        width: 40%;
        opacity: 0.7;
      }
    }
  `,
})
export class UploadBar {}

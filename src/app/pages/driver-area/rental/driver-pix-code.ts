import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { UiNext } from '../../../services/ui-next.service';
import { DriverPix } from './driver-pix';

/**
 * What the driver sees of the Pix he asked for: the QR where it fits, the "copia e cola", until when
 * it is valid, and the loading and error states. The popup and the card of the rental page share it;
 * the buttons are theirs. Not `app-pix-payment`: that one counts down seconds and shows its own amount.
 */
@Component({
  selector: 'app-driver-pix-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, NgTemplateOutlet],
  host: { class: 'contents' },
  template: `
    @if (pix.payload(); as payload) {
      @if (pix.qr(); as qr) {
        <!-- O QR só aparece onde cabe e faz sentido (tela de tablet/computador): no celular, quem paga
           é o próprio aparelho, e o copia e cola é o que importa. -->
        <img
          [src]="qr"
          alt="QR code do Pix"
          width="160"
          height="160"
          class="theme-paper mx-auto hidden sm:block w-40 h-40 rounded-xl border border-edge bg-surface p-2"
          data-pix-qr
        />
      }
      <div role="group" aria-label="Pix copia e cola" class="flex min-w-0 flex-col gap-2">
        <span
          aria-hidden="true"
          class="text-xs font-medium uppercase tracking-wide text-fg-subtle next:text-sm next:font-normal next:normal-case next:tracking-normal next:text-fg-muted"
        >
          Pix copia e cola
        </span>
        <p
          #pixCode
          class="m-0 rounded-xl border border-edge bg-surface-muted p-3 font-mono text-xs leading-relaxed text-fg-soft break-all next:border-0 next:bg-transparent next:p-0 next:text-sm next:text-fg"
          data-pix-code
          [textContent]="payload"
        ></p>
        @if (pix.validUntil(); as until) {
          <span
            class="text-xs text-fg-subtle tabular-nums next:text-base next:text-fg"
            data-pix-valid
            >{{ next() ? asDrawn(until) : until }}</span
          >
        }
        @if (pix.copyHint(); as hint) {
          <p role="status" class="text-sm text-fg-body" data-copy-hint>{{ hint }}</p>
        }
        <ng-container [ngTemplateOutlet]="note" />
      </div>
    } @else if (pix.error(); as message) {
      <div class="flex flex-col gap-2" data-pix-error>
        <app-alert-banner variant="error" [message]="message" />
        @if (pix.retryable()) {
          <button
            type="button"
            (click)="pix.retry()"
            [disabled]="pix.retryIn() > 0"
            class="self-start min-h-11 px-3 rounded-lg text-sm font-semibold text-primary-700 dark:text-primary-400 underline underline-offset-2 disabled:text-fg-subtle disabled:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 cursor-pointer disabled:cursor-not-allowed"
            data-pix-retry
          >
            {{ pix.retryIn() > 0 ? 'Tentar de novo em ' + pix.retryIn() + ' s' : 'Tentar de novo' }}
          </button>
        }
        <ng-container [ngTemplateOutlet]="note" />
      </div>
    } @else {
      <div
        class="flex flex-col gap-2"
        role="status"
        aria-label="Gerando o código Pix"
        data-pix-loading
      >
        <span
          class="text-xs font-medium uppercase tracking-wide text-fg-subtle next:text-sm next:font-normal next:normal-case next:tracking-normal next:text-fg-muted"
          >Pix copia e cola</span
        >
        <div class="h-16 rounded-xl bg-placeholder-fill animate-pulse"></div>
        <ng-container [ngTemplateOutlet]="note" />
      </div>
    }
    <!-- What the owner of the card has to say goes under the code, beside the QR. -->
    <ng-template #note><ng-content /></ng-template>
  `,
})
export class DriverPixCode {
  protected readonly pix = inject(DriverPix);
  protected readonly next = inject(UiNext).on;
  private readonly code = viewChild<ElementRef<HTMLElement>>('pixCode');

  constructor() {
    effect(() => this.pix.shownIn(this.code()?.nativeElement ?? null));
  }

  /** "Válido até 26/12, 23:59" in the words of the new look: "Vale até 26/12, às 23:59." */
  protected asDrawn(until: string): string {
    return until.replace('Válido', 'Vale').replace(', ', ', às ') + '.';
  }
}

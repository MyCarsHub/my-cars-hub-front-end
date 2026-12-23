import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, map, of, startWith, switchMap } from 'rxjs';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverRentalChargesService } from '../../../services/driver-rental-charges.service';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import { NotificationService } from '../../../services/notification.service';
import { DriverCharge } from '../../../types/driver-charges.types';
import { BUSINESS_TIME_ZONE } from '../../../utils/business-clock';

export const PIX_COPIED = 'Código Pix copiado. Cole no app do seu banco.';
export const PIX_COPY_FALLBACK =
  'Não deu para copiar sozinho. O código está selecionado: toque e segure para copiar.';
const PIX_ERROR = 'Não foi possível gerar o código Pix agora.';

/**
 * The gateway's 503 can repeat for a few seconds (contract: up to ~5 s). "Tentar de novo"
 * only unlocks after this wait, so an impatient tap does not hit the same failure again.
 */
export const PIX_RETRY_WAIT_S = 5;

const VALID_UNTIL = new Intl.DateTimeFormat('pt-BR', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** "Válido até 22/10, 23:59", read in the business zone; empty when absent or unreadable. */
export function validUntil(expiresAt: string | null): string {
  if (!expiresAt) return '';
  const when = new Date(expiresAt);
  if (Number.isNaN(when.getTime())) return '';
  const parts = Object.fromEntries(VALID_UNTIL.formatToParts(when).map((p) => [p.type, p.value]));
  return `Válido até ${parts['day']}/${parts['month']}, ${parts['hour']}:${parts['minute']}`;
}

/** Only a base64 PNG becomes an image source: nothing else is interpolated into `src`. */
function qrSource(base64: string | null): string {
  const clean = (base64 ?? '').replace(/\s+/g, '');
  return clean && /^[A-Za-z0-9+/]+={0,2}$/.test(clean) ? `data:image/png;base64,${clean}` : '';
}

/** A second tap inside this window is the same tap: it would open the page twice. */
const DOUBLE_TAP_LOCK_MS = 1000;

type PixState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'ready';
      readonly payload: string;
      readonly qrSrc: string;
      readonly validUntil: string;
    }
  | { readonly kind: 'error'; readonly message: string; readonly retryable: boolean };

/**
 * The Pix of ONE charge: asks for it, waits before a retry, copies the code and opens the invoice.
 * Provided by whoever shows it (the popup and the card of the rental page), so each has its own and
 * a late answer for another charge is dropped. The code lives here and on the screen, nowhere else.
 */
@Injectable()
export class DriverPix {
  private readonly service = inject(DriverRentalChargesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly externalNav = inject(ExternalNavigationService);
  private readonly notifications = inject(NotificationService);
  private readonly document = inject(DOCUMENT);

  private readonly state = signal<PixState>({ kind: 'idle' });
  readonly payload = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.payload : '';
  });
  readonly qr = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.qrSrc : '';
  });
  readonly validUntil = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.validUntil : '';
  });
  readonly error = computed(() => {
    const state = this.state();
    return state.kind === 'error' ? state.message : '';
  });
  /** Only a 503 is worth repeating; 404/409 would answer the same. */
  readonly retryable = computed(() => {
    const state = this.state();
    return state.kind === 'error' && state.retryable;
  });
  readonly copyHint = signal<string | null>(null);
  /** Seconds left before "Tentar de novo" unlocks; 0 = ready. */
  readonly retryIn = signal(0);
  readonly linkLocked = signal(false);

  private asked: { rentalId: string; charge: DriverCharge } | null = null;
  private codeElement: HTMLElement | null = null;
  private retryTimer: ReturnType<typeof setInterval> | null = null;
  private lockTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly request$ = new Subject<{ rentalId: string; charge: DriverCharge } | null>();

  constructor() {
    this.request$
      .pipe(
        switchMap((ask) => {
          if (!ask) return of<PixState>({ kind: 'idle' });
          return this.service.pix(ask.rentalId, ask.charge.id).pipe(
            map((res): PixState => ({
              kind: 'ready',
              payload: res.payload,
              qrSrc: qrSource(res.qrCodeBase64),
              validUntil: validUntil(res.expiresAt),
            })),
            catchError((err: unknown) =>
              of<PixState>({
                kind: 'error',
                message: this.apiErrors.messageFor(err, PIX_ERROR),
                retryable: err instanceof HttpErrorResponse && err.status === 503,
              }),
            ),
            startWith<PixState>({ kind: 'loading' }),
          );
        }),
        catchError(() => EMPTY),
        takeUntilDestroyed(),
      )
      .subscribe((state) => {
        this.state.set(state);
        if (state.kind === 'error' && state.retryable) this.startRetryWait();
        else this.stopRetryWait();
      });

    inject(DestroyRef).onDestroy(() => {
      if (this.lockTimer) clearTimeout(this.lockTimer);
      this.stopRetryWait();
    });
  }

  /** `null` clears it. Call it once per charge ID: asking again would blank a good code. */
  ask(rentalId: string, charge: DriverCharge | null): void {
    this.asked = charge ? { rentalId, charge } : null;
    this.copyHint.set(null);
    this.request$.next(this.asked);
  }

  retry(): void {
    if (this.retryIn() > 0) return;
    this.request$.next(this.asked);
  }

  /** The element that shows the code, for the copy that has to be done by hand. */
  shownIn(element: HTMLElement | null): void {
    this.codeElement = element;
  }

  /** `true` = copied. Without a clipboard the code is left selected: never pretend it was copied. */
  async copy(): Promise<boolean> {
    const payload = this.payload();
    if (!payload) return false;
    const clipboard = this.document.defaultView?.navigator?.clipboard;
    try {
      if (!clipboard?.writeText) throw new Error('sem clipboard');
      await clipboard.writeText(payload);
      this.notifications.success(PIX_COPIED);
      return true;
    } catch {
      this.selectCode();
      this.copyHint.set(PIX_COPY_FALLBACK);
      return false;
    }
  }

  /** The gateway's invoice page, once per tap. */
  openInvoice(url: string | null): void {
    if (!url || this.linkLocked()) return;
    this.linkLocked.set(true);
    this.externalNav.openExternal(url);
    this.lockTimer = setTimeout(() => this.linkLocked.set(false), DOUBLE_TAP_LOCK_MS);
  }

  private startRetryWait(): void {
    this.stopRetryWait();
    this.retryIn.set(PIX_RETRY_WAIT_S);
    this.retryTimer = setInterval(() => {
      const left = this.retryIn() - 1;
      this.retryIn.set(Math.max(0, left));
      if (left <= 0) this.stopRetryWait();
    }, 1000);
  }

  private stopRetryWait(): void {
    if (this.retryTimer) clearInterval(this.retryTimer);
    this.retryTimer = null;
  }

  private selectCode(): void {
    const el = this.codeElement;
    const selection = this.document.defaultView?.getSelection();
    if (!el || !selection) return;
    const range = this.document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

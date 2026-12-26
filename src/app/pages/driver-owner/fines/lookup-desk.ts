import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import { lostAnswer } from '../../../services/lost-answer';
import type { DriverLookup, DriverLookupStatus } from '../../../types/driver-fine.types';
import {
  LOOKUP_BUSY,
  type LookupBlock,
  isLookupOpen,
  isLookupRunning,
  lookupBlock,
  mayStillRun,
} from './lookup-copy';

/** The confirmation takes the place of "Continuar": a second tap in this time is not a yes. */
export const CONFIRM_AFTER_MS = 600;
/** How often it asks for the end of a lookup, and after how long it asks less often. */
export const CHECK_EVERY_MS = 10_000;
const SLOW_AFTER_MS = 5 * 60_000;
const SLOW_CHECK_MS = 60_000;
/** A lost request may still be on its way: only after this a read with nothing new is an answer. */
export const SETTLED_MS = 60_000;
/** A lookup without an end after this is dead: it is when the server gives up on it too. */
export const GIVE_UP_MS = 20 * 60_000;

/**
 * `waiting`: the server says that one is running, and the page asks for its end.
 * `lost`: the request left and no answer came. Whether it ran, and what it cost, is not known.
 */
export type LookupPhase = 'idle' | 'confirm' | 'running' | 'waiting' | 'lost' | 'done';

/**
 * The lookup of fines, provided by the page: it goes on with the sheet closed. A paid one only leaves
 * with the price he saw and confirmed; if the server's price is another one, it asks again. While one
 * may be running there is no way to ask for another.
 */
@Injectable()
export class LookupDesk {
  private readonly api = inject(DriverFinesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly status = signal<DriverLookupStatus | null>(null);
  readonly reading = signal(false);
  readonly unread = signal(false);
  readonly phase = signal<LookupPhase>('idle');
  /** The yes to the price counts from now on. */
  readonly armed = signal(false);
  readonly result = signal<DriverLookup | null>(null);
  /** The lookup that the server gave back instead of doing another: it charged nothing new. */
  private readonly repeated = signal<string | null>(null);
  readonly replayed = computed(() => {
    const result = this.result();
    return result !== null && result.id === this.repeated();
  });
  readonly note = signal<string | null>(null);
  /** Each finished lookup, for the list to read again. */
  readonly finished = signal(0);
  private readonly refusal = signal<string | null>(null);
  /** The last lookup there was before this one: another id after a lost answer means that it ran. */
  private before: string | null = null;
  private sentAt = 0;
  private checkingSince = 0;
  private check: ReturnType<typeof setTimeout> | undefined;
  private arming: ReturnType<typeof setTimeout> | undefined;

  readonly block = computed<LookupBlock | null>(() => {
    const status = this.status();
    const reason =
      this.refusal() ?? (status && !status.canLookupNow ? (status.blockedReason ?? '') : null);
    return reason === null ? null : lookupBlock(reason, status);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.check);
      clearTimeout(this.arming);
    });
  }

  read(): void {
    if (this.reading()) return;
    this.reading.set(true);
    this.api
      .lookupStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.reading.set(false);
          this.unread.set(false);
          this.refusal.set(null);
          this.status.set(status);
          this.settle(status);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.reading.set(false);
          this.unread.set(true);
          this.checkLater();
        },
      });
  }

  /** The sheet opened. A result stays until he asks for another one, so he sees that it was done. */
  open(): void {
    if (this.phase() !== 'running') this.read();
  }

  /** The sheet closed: what it said was read, and a price that was not accepted is forgotten. */
  close(): void {
    this.note.set(null);
    if (this.phase() === 'confirm') this.phase.set('idle');
  }

  /** From the result to the price of the next one. */
  another(): void {
    if (this.phase() === 'done') this.phase.set('idle');
  }

  /** The free one goes at once; the paid one stops to show the price. */
  ask(): void {
    const status = this.status();
    if (this.phase() !== 'idle' || !status?.canLookupNow) return;
    this.note.set(null);
    if (status.nextIsFree) {
      this.run(null);
      return;
    }
    this.armed.set(false);
    clearTimeout(this.arming);
    this.arming = setTimeout(() => this.armed.set(true), CONFIRM_AFTER_MS);
    this.phase.set('confirm');
  }

  confirm(): void {
    const status = this.status();
    if (this.phase() !== 'confirm' || !this.armed() || !status) return;
    this.run(status.nextPriceCents);
  }

  giveUp(): void {
    this.phase.set('idle');
  }

  private run(price: number | null): void {
    this.before = this.status()?.last?.id ?? null;
    this.sentAt = Date.now();
    this.phase.set('running');
    this.api
      .lookup(price)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ lookup, replayed }) => {
          this.repeated.set(replayed ? lookup.id : null);
          if (isLookupOpen(lookup)) this.follow();
          else this.finish(lookup);
          this.read();
        },
        error: (err: unknown) => this.refused(err),
      });
  }

  private finish(lookup: DriverLookup): void {
    clearTimeout(this.check);
    this.result.set(lookup);
    this.phase.set('done');
    this.finished.update((n) => n + 1);
  }

  private refused(err: unknown): void {
    if (lostAnswer(err)) {
      this.apiErrors.claim(err);
      this.checkingSince = Date.now();
      this.phase.set('lost');
      this.read();
      return;
    }
    const { code } = parseApiError(err);
    const text = this.apiErrors.messageFor(err, 'Não deu para buscar agora. Tente de novo.');
    if (code && LOOKUP_BUSY.has(code)) {
      this.follow();
      this.read();
      return;
    }
    this.phase.set('idle');
    if (code === 'FINES_PRICE_NOT_CONFIRMED') {
      this.note.set('O preço mudou. Confira o valor antes de confirmar.');
      this.read();
    } else if (code?.startsWith('FINES_') || code?.endsWith('_REQUIRED')) {
      this.refusal.set(code);
    } else {
      this.note.set(text);
    }
  }

  /** What a good read of the server means for the lookup that is on the screen. */
  private settle(status: DriverLookupStatus): void {
    const phase = this.phase();
    if (phase === 'running') return;
    const { last } = status;
    const isNew = last !== null && last.id !== this.before;
    const mine = phase === 'waiting' || (phase === 'lost' && isNew);
    // One that he saw start is followed even behind another reason; one found like that is not.
    const unsure = mine && mayStillRun(status) && Date.now() - this.checkingSince < GIVE_UP_MS;
    if (isLookupRunning(status) || unsure) {
      this.follow();
      this.checkLater();
    } else if (mine) {
      // Without an end by now, it never answered.
      if (!last || isLookupOpen(last)) this.release('A busca de antes não terminou.', status);
      else this.finish(last);
    } else if (phase === 'lost') {
      if (Date.now() - this.sentAt >= SETTLED_MS) {
        this.release('A busca de antes não começou.', status);
      } else {
        this.checkLater();
      }
    }
  }

  private follow(): void {
    if (this.phase() !== 'waiting' && this.phase() !== 'lost') this.checkingSince = Date.now();
    this.phase.set('waiting');
  }

  private release(note: string, { canLookupNow }: DriverLookupStatus): void {
    clearTimeout(this.check);
    this.phase.set('idle');
    this.note.set(canLookupNow ? `${note} Você pode buscar agora.` : note);
  }

  private checkLater(): void {
    clearTimeout(this.check);
    if (this.phase() !== 'waiting' && this.phase() !== 'lost') return;
    const slow = Date.now() - this.checkingSince > SLOW_AFTER_MS;
    this.check = setTimeout(() => this.read(), slow ? SLOW_CHECK_MS : CHECK_EVERY_MS);
  }
}

import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { parseApiError } from '../../../services/api-error';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverFinesService } from '../../../services/driver-fines.service';
import { lostAnswer } from '../../../services/lost-answer';
import type { DriverLookup, DriverLookupStatus } from '../../../types/driver-fine.types';
import { type LookupBlock, lookupBlock } from './lookup-copy';

/** `lost`: the request left and no answer came. Whether it ran, and what it cost, is not known. */
export type LookupPhase = 'idle' | 'confirm' | 'running' | 'done' | 'lost';

/**
 * The lookup of fines, provided by the page: it goes on with the sheet closed. A paid one only leaves
 * with the price he saw and confirmed; if the server's price is another one, it asks again.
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
  readonly result = signal<DriverLookup | null>(null);
  readonly note = signal<string | null>(null);
  /** Each finished lookup, for the list to read again. */
  readonly finished = signal(0);
  private readonly refusal = signal<string | null>(null);
  /** The last lookup there was before this one: another id after a lost answer means that it ran. */
  private before: string | null = null;

  readonly block = computed<LookupBlock | null>(() => {
    const status = this.status();
    const reason =
      this.refusal() ?? (status && !status.canLookupNow ? (status.blockedReason ?? '') : null);
    return reason === null ? null : lookupBlock(reason, status);
  });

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
          if (this.phase() === 'lost') this.settle(status);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.reading.set(false);
          this.unread.set(true);
        },
      });
  }

  /** The sheet opened: what was finished before is not shown as if it were of now. */
  open(): void {
    if (this.phase() === 'done' || this.phase() === 'confirm') this.phase.set('idle');
    this.note.set(null);
    if (this.phase() !== 'running') this.read();
  }

  /** The free one goes at once; the paid one stops to show the price. */
  ask(): void {
    const status = this.status();
    if (!status?.canLookupNow) return;
    this.note.set(null);
    if (status.nextIsFree) this.run(null);
    else this.phase.set('confirm');
  }

  confirm(): void {
    const status = this.status();
    if (this.phase() !== 'confirm' || !status) return;
    this.run(status.nextPriceCents);
  }

  giveUp(): void {
    this.phase.set('idle');
  }

  private run(price: number | null): void {
    if (this.phase() === 'running') return;
    this.before = this.status()?.last?.id ?? null;
    this.phase.set('running');
    this.api
      .lookup(price)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ lookup }) => {
          this.finish(lookup);
          this.read();
        },
        error: (err: unknown) => this.refused(err),
      });
  }

  private finish(lookup: DriverLookup): void {
    this.result.set(lookup);
    this.phase.set('done');
    this.finished.update((n) => n + 1);
  }

  private refused(err: unknown): void {
    if (lostAnswer(err)) {
      this.apiErrors.claim(err);
      this.phase.set('lost');
      this.read();
      return;
    }
    const { code } = parseApiError(err);
    const text = this.apiErrors.messageFor(err, 'Não deu para buscar agora. Tente de novo.');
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

  private settle(status: DriverLookupStatus): void {
    const last = status.last;
    if (last && last.id !== this.before) this.finish(last);
  }
}

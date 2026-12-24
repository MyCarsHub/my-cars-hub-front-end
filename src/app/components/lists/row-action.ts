import { WritableSignal, inject, signal } from '@angular/core';
import type { Observable } from 'rxjs';

import { NotificationService } from '../../services/notification.service';
import { RecordWrites, type WriteWords } from '../../services/record-write';

export interface RowActionOptions<T, I> {
  /** With `ownedErrors()`: the failure has one message, the one of the banner. */
  request(record: T, input: I): Observable<unknown>;
  /** Which record the notice speaks of when the list is already closed. */
  name(record: T): string;
  readonly words: WriteWords;
  /** What the notice says when it worked. */
  readonly success: string;
  /** The banner of the list, shared by its actions. */
  readonly error: WritableSignal<string | null>;
  /** It worked: read the list and the numbers again. */
  done(record: T): void;
  /** `true` = the dialog stays open and shows the failure itself (a value to correct). */
  keepOpen?(error: unknown, message: string): boolean;
  /** After any other failure, already in the banner. */
  failed?(error: unknown): void;
}

/**
 * An action of a list row that asks first: the record waits in the dialog (`record`), two taps on
 * the confirm send one request, and an answer that got lost never says it was not done. Create it
 * in an injection context, one per action.
 */
export class RowAction<T, I = void> {
  private readonly writes = new RecordWrites();
  private readonly notifications = inject(NotificationService);
  private readonly asked = signal<T | null>(null);
  private readonly sending = signal(false);

  /** The record of the open dialog; `null` = closed. */
  readonly record = this.asked.asReadonly();
  readonly busy = this.sending.asReadonly();

  constructor(private readonly options: RowActionOptions<T, I>) {}

  ask(record: T): void {
    this.asked.set(record);
  }

  cancel(): void {
    if (!this.sending()) this.asked.set(null);
  }

  confirm(input: I): void {
    const record = this.asked();
    if (record === null || this.sending()) return;
    const { words, error } = this.options;
    error.set(null);
    this.sending.set(true);
    this.options
      .request(record, input)
      .pipe(this.writes.answer(this.options.name(record), words))
      .subscribe({
        next: () => {
          this.close();
          this.notifications.success(this.options.success);
          this.options.done(record);
        },
        error: (err: unknown) => {
          const message = this.writes.failure(err, words);
          if (this.options.keepOpen?.(err, message)) {
            this.sending.set(false);
            return;
          }
          this.close();
          error.set(message);
          this.options.failed?.(err);
        },
      });
  }

  private close(): void {
    this.sending.set(false);
    this.asked.set(null);
  }
}

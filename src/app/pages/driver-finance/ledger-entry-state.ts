import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Subject, catchError, finalize, of, timeout } from 'rxjs';
import { injectSavedMoment } from '../../components/core/result-sheet/saved-moment';
import { parseApiError } from '../../services/api-error';
import { ownedErrors } from '../../services/http-errors.context';
import { NotificationService } from '../../services/notification.service';
import { RecordWrites, type WriteWords, isAnswerLost } from '../../services/record-write';
import { injectSameSession } from '../../services/still-here';
import { UiNext } from '../../services/ui-next.service';
import {
  formatPtBrMoney,
  formatPtBrNumber,
  parsePtBrMoneyCents,
  parsePtBrNumber,
} from '../../utils/ptbr-number';
import {
  EXPENSE_CATEGORIES,
  FOOD_CATEGORY,
  addDays,
  brl,
  ddmm,
  integer,
} from './driver-finance.calc';
import { DriverFinanceClock } from './driver-finance.clock';
import { DriverFinanceSource } from './driver-finance.source';
import { goalReached, reachedGoal } from './ledger-moment';
import { LedgerItem, LedgerItemRequest, LedgerType, RideApp } from './driver-finance.types';

/** How long the notice waits to know whether the day's goal was reached. */
const GOAL_WAIT_MS = 2000;

/** Server ceiling per entry: R$ 1.000.000,00 — a guard-rail against an extra zero. */
const MAX_AMOUNT_CENTS = 100_000_000;
/** Server ceilings of the ride details (`DriverLedgerEntryRequestDto`). */
export const MAX_RIDES = 1000;
export const MAX_KM = 5000;
export const MAX_HOURS = 24;
export const MAX_ODOMETER_KM = 2_000_000;
/** The server takes an entry of up to one year ago. */
const OLDEST_DAYS = 365;

export type DetailField = 'rides' | 'hours' | 'km';

/**
 * Hours as the driver types them: "7", "7,5", "7,25" and also "7.5" (a phone keyboard
 * often only offers the dot). Two decimals at most, up to `MAX_HOURS`.
 */
export function parseHours(raw: string): { value: number | null; error: string | null } {
  const text = raw.trim();
  if (!text) return { value: null, error: null };
  const normalized = /^\d+\.\d{1,2}$/.test(text) ? text.replace('.', ',') : text;
  const { scaled } = parsePtBrNumber(normalized, 2);
  if (scaled === null) return { value: null, error: 'Use só números, como 7,5.' };
  const value = scaled / 100;
  if (value > MAX_HOURS) return { value: null, error: `No máximo ${MAX_HOURS} horas.` };
  return { value, error: null };
}

/** The message a refused save shows: a 400 is about the values, not about the connection. */
export function saveErrorMessage(error: unknown, action: 'salvar' | 'excluir'): string {
  if (error instanceof HttpErrorResponse) {
    if (parseApiError(error).code === 'HISTORY_LIMIT') {
      return 'Sem o plano, o caderno mostra só os últimos meses. Escolha uma data mais recente.';
    }
    if (error.status === 400 || error.status === 422) {
      return 'O servidor recusou o lançamento. Confira os valores e tente de novo.';
    }
    if (error.status === 404) return 'Este lançamento não existe mais. Atualize a tela.';
  }
  return `Não foi possível ${action}. Tente novamente.`;
}

/** The "Último registro" under the odometer field. */
export function odometerHint(last: number | null | undefined): string {
  // `undefined`: nobody knows, so it does not say "nenhum".
  if (last === undefined) return '';
  return last ? `Último registro: ${integer(last)} km.` : 'Último registro: nenhum.';
}

export type LedgerEntryDone =
  | { kind: 'saved'; item: LedgerItem; created: boolean }
  | { kind: 'removed'; id: string }
  | { kind: 'check' };

const SAVE_WORDS: WriteWords = {
  maybe: 'O lançamento pode ter sido salvo.',
  refused: 'Não foi possível salvar o lançamento.',
};
const REMOVE_WORDS: WriteWords = {
  maybe: 'O lançamento pode ter sido excluído.',
  refused: 'Não foi possível excluir o lançamento.',
};

/** Which entry a late failure is about, once the driver is on another page. */
const entryName = (entry: Pick<LedgerItem, 'type' | 'amount'>) =>
  `${entry.type === 'INCOME' ? 'Ganho' : 'Custo'} de ${brl(entry.amount)}`;

/**
 * What is typed in the launch popup, its limits and its writes: one form for the two looks
 * (`LedgerEntrySheet` today, `LedgerEntryForm` in the new look). Provided by the popup.
 *
 * An edit sends back everything the UI does not show: the category or app the driver has
 * no chip for, the `rentalId`, the notes of a cost. The PUT replaces the whole entry, so
 * nothing may be coerced to a UI default on the way.
 */
@Injectable()
export class LedgerEntryState {
  private readonly source = inject(DriverFinanceSource);
  private readonly notify = inject(NotificationService);
  private readonly clock = inject(DriverFinanceClock);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly writes = new RecordWrites();
  private readonly next = inject(UiNext).on;
  private readonly celebrate = injectSavedMoment();
  private readonly sameSession = injectSameSession();

  /** An answer the screen still waits for: late ones (page gone, other company) never arrive. */
  readonly done = new Subject<LedgerEntryDone>();

  readonly open = signal(false);
  /** Goes up with every opening, so one asked for while the popup still slides out is seen. */
  readonly opening = signal(0);
  readonly showTabs = signal(false);
  readonly editing = signal<LedgerItem | null>(null);
  readonly type = signal<LedgerType>('INCOME');
  /** The day the driver picked; empty = today, whatever today is when he saves. */
  readonly picked = signal('');
  readonly amount = signal('');
  /** `null` = an entry saved without app: stays without one unless the driver picks one. */
  readonly app = signal<RideApp | null>('UBER');
  readonly details = signal<Record<DetailField, string>>({ rides: '', hours: '', km: '' });
  readonly detailErrors = signal<Record<DetailField, string | null>>({
    rides: null,
    hours: null,
    km: null,
  });
  readonly notes = signal('');
  readonly category = signal<string>('FUEL');
  readonly odometer = signal('');
  readonly odometerError = signal<string | null>(null);
  readonly amountError = signal<string | null>(null);
  readonly serverError = signal<string | null>(null);
  /** The last write got no answer: it may have been done, so the popup offers to check first. */
  readonly lost = signal(false);
  /** The entries on the page are from before a write that got no answer. */
  private unread = false;
  readonly busy = signal(false);
  /** "Excluir?" is on screen, waiting for the answer. */
  readonly confirming = signal(false);

  readonly today = this.clock.today;
  readonly date = computed(() => this.picked() || this.today());
  readonly oldest = computed(() => addDays(this.today(), -OLDEST_DAYS));

  /** The UI's chips, plus the entry's own category when the UI has no chip for it. */
  readonly categoryChips = computed(() => {
    const own = this.editing()?.type === 'EXPENSE' ? this.editing()!.category : null;
    const chips: string[] = [...EXPENSE_CATEGORIES];
    if (this.next()) chips.splice(-1, 0, FOOD_CATEGORY);
    if (own && !chips.includes(own)) chips.push(own);
    return chips;
  });

  /** New entry. `withTabs` is the Dashboard's «Lançar», where the driver picks the type. */
  openCreate(type: LedgerType, withTabs = false): void {
    this.reset();
    this.type.set(type);
    this.showTabs.set(withTabs);
    this.show();
  }

  openEdit(item: LedgerItem): void {
    this.fill(item);
    this.show();
  }

  /** The delete of a list's menu: only the question, without the popup under it. */
  askRemove(item?: LedgerItem): void {
    if (this.busy()) return;
    if (item) this.fill(item);
    this.lost.set(false);
    this.serverError.set(null);
    this.confirming.set(true);
  }

  /**
   * "Voltar", which is "Conferir" once the answer of the delete got lost. Without a popup under the
   * question nothing else closes, so an earlier lost answer is checked here too.
   */
  keep(): void {
    if (this.busy()) return;
    if (this.lost() || !this.open()) this.check();
    else this.confirming.set(false);
  }

  private fill(item: LedgerItem): void {
    this.reset();
    this.editing.set(item);
    this.type.set(item.type);
    this.amount.set(formatPtBrMoney(item.amount));
    if (item.type === 'INCOME') {
      this.app.set(item.app);
      this.details.set({
        rides: item.rides !== null ? String(item.rides) : '',
        hours:
          item.hours !== null
            ? formatPtBrNumber(Math.round(item.hours * 100), 2, { trailingZeros: false })
            : '',
        km: item.km !== null ? String(item.km) : '',
      });
      this.notes.set(item.notes ?? '');
    } else {
      this.category.set(item.category);
      this.odometer.set(item.odometerKm !== null ? String(item.odometerKm) : '');
    }
    this.picked.set(item.date);
  }

  /** Closing without "Conferir" checks too: the entry may be saved, and the list does not have it. */
  close(): void {
    if (this.busy()) return;
    this.open.set(false);
    this.reread();
  }

  setType(type: LedgerType): void {
    this.type.set(type);
    this.amountError.set(null);
  }

  setDetail(key: DetailField, raw: string): void {
    const value = key === 'hours' ? raw.slice(0, 6) : raw.replace(/\D/g, '').slice(0, 6);
    this.details.update((d) => ({ ...d, [key]: value }));
    this.detailErrors.update((e) => ({ ...e, [key]: null }));
  }

  setOdometer(raw: string): void {
    this.odometer.set(raw.replace(/\D/g, '').slice(0, 7));
    this.odometerError.set(null);
  }

  save(): void {
    if (this.busy()) return;
    const { scaled } = parsePtBrMoneyCents(this.amount().trim());
    if (!scaled) {
      this.amountError.set('Informe o valor.');
      this.focus('ledger-amount');
      return;
    }
    if (scaled > MAX_AMOUNT_CENTS) {
      this.amountError.set('Valor acima de R$ 1.000.000,00. Confira os zeros.');
      this.focus('ledger-amount');
      return;
    }
    const details = this.type() === 'INCOME' ? this.validateDetails() : null;
    if (details === undefined) return;
    if (
      this.type() === 'EXPENSE' &&
      this.odometer() !== '' &&
      Number(this.odometer()) > MAX_ODOMETER_KM
    ) {
      this.odometerError.set(`No máximo ${integer(MAX_ODOMETER_KM)} km.`);
      this.focus('ledger-odometer');
      return;
    }
    const request = this.request(scaled, details);
    const editing = this.editing();
    this.sending();
    const call = editing ? this.source.update(editing.id, request) : this.source.create(request);
    call
      .pipe(
        this.writes.answer(entryName(request), SAVE_WORDS),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (item) => {
          this.busy.set(false);
          this.open.set(false);
          this.written({ kind: 'saved', item, created: !editing });
          if (!editing && this.next()) this.tellCreated(item);
          else this.notify.success(this.savedText(item, !editing));
        },
        error: (error: unknown) => this.failed(error, SAVE_WORDS, 'salvar'),
      });
  }

  remove(): void {
    const editing = this.editing();
    if (!editing || this.busy()) return;
    this.sending();
    this.source
      .remove(editing.id)
      .pipe(
        this.writes.answer(entryName(editing), REMOVE_WORDS),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.confirming.set(false);
          this.open.set(false);
          this.written({ kind: 'removed', id: editing.id });
          this.notify.success(editing.type === 'INCOME' ? 'Ganho removido.' : 'Custo removido.');
        },
        error: (error: unknown) => this.failed(error, REMOVE_WORDS, 'excluir'),
      });
  }

  /** The answer got lost: closes the popup, and the page reads its entries again. */
  check(): void {
    this.confirming.set(false);
    this.open.set(false);
    this.reread();
  }

  /** After a lost answer the page misses more than this write: it reads everything instead. */
  private written(done: LedgerEntryDone): void {
    if (this.unread) this.reread();
    else this.done.next(done);
  }

  private reread(): void {
    if (!this.unread) return;
    this.unread = false;
    this.done.next({ kind: 'check' });
  }

  private sending(): void {
    this.busy.set(true);
    this.lost.set(false);
    this.serverError.set(null);
  }

  private failed(error: unknown, words: WriteWords, action: 'salvar' | 'excluir'): void {
    this.busy.set(false);
    this.lost.set(isAnswerLost(error));
    this.unread ||= this.lost();
    this.serverError.set(
      this.lost()
        ? this.writes.failure(error, words, 'Confira antes de repetir.')
        : saveErrorMessage(error, action),
    );
  }

  /** An entry of another day may not be in the list on screen: the message says which day it went to. */
  /**
   * New look (board `MdoDiaADia`): the notice with "Desfazer", unless this gain took the day past the
   * goal. The server says that: a read that fails or takes too long leaves the notice.
   */
  private tellCreated(item: LedgerItem): void {
    const notice = () =>
      this.notify.push('success', this.savedText(item, true), undefined, { label: 'Desfazer', run: () => this.undo(item) });
    const day = this.today();
    if (item.type !== 'INCOME' || item.date !== day) {
      notice();
      return;
    }
    const same = this.sameSession();
    this.source
      .dashboard(day, day, ownedErrors())
      .pipe(timeout(GOAL_WAIT_MS), catchError(() => of(null)))
      .subscribe((data) => {
        if (!same()) return;
        const close = { then: () => undefined };
        if (data && reachedGoal(item, data) && this.celebrate(() => goalReached(data), { action: close, secondary: close })) return;
        notice();
      });
  }

  /** The notice outlives the page, so its answer is told wherever the driver is. */
  private undo(item: LedgerItem): void {
    const same = this.sameSession();
    this.source.remove(item.id).subscribe({
      next: () => {
        if (!same()) return;
        this.written({ kind: 'removed', id: item.id });
        this.notify.success(item.type === 'INCOME' ? 'Ganho removido.' : 'Custo removido.');
      },
      error: (error: unknown) => {
        if (same()) this.notify.error(`${entryName(item)}: ${this.writes.failure(error, REMOVE_WORDS)}`);
      },
    });
  }

  private savedText(item: LedgerItem, created: boolean): string {
    const noun = item.type === 'INCOME' ? 'Ganho' : 'Custo';
    if (!created) return `${noun} atualizado.`;
    const day = item.date === this.today() ? '' : ` em ${ddmm(item.date)}`;
    return `${noun} de ${brl(item.amount)} lançado${day}.`;
  }

  /** Rides, hours and km against the server's ceilings; `undefined` = an error is on screen. */
  private validateDetails():
    { rides: number | null; hours: number | null; km: number | null } | undefined {
    const d = this.details();
    const errors: Record<DetailField, string | null> = { rides: null, hours: null, km: null };
    // Zero is a value ("0 corridas"), not "empty": only an empty field becomes null.
    const rides = d.rides !== '' ? Number(d.rides) : null;
    const km = d.km !== '' ? Number(d.km) : null;
    const hours = parseHours(d.hours);
    if (rides !== null && rides > MAX_RIDES) errors.rides = `No máximo ${integer(MAX_RIDES)}.`;
    if (km !== null && km > MAX_KM) errors.km = `No máximo ${integer(MAX_KM)} km.`;
    errors.hours = hours.error;
    this.detailErrors.set(errors);
    const first = (['rides', 'hours', 'km'] as const).find((key) => errors[key]);
    if (first) {
      this.focus(`ledger-${first}`);
      return undefined;
    }
    return { rides, hours: hours.value, km };
  }

  private request(
    amount: number,
    details: { rides: number | null; hours: number | null; km: number | null } | null,
  ): LedgerItemRequest {
    const editing = this.editing();
    const date = this.date();
    const rentalId = editing?.rentalId ?? null;
    if (this.type() === 'INCOME') {
      return {
        date,
        type: 'INCOME',
        // An income category with no chip (DELIVERIES, OTHER_INCOME) survives the edit.
        category: editing?.type === 'INCOME' ? editing.category : 'RIDES',
        amount,
        app: this.app(),
        rides: details?.rides ?? null,
        hours: details?.hours ?? null,
        km: details?.km ?? null,
        odometerKm: null,
        notes: this.notes().trim() || null,
        rentalId,
      };
    }
    return {
      date,
      type: 'EXPENSE',
      category: this.category(),
      amount,
      app: null,
      rides: null,
      hours: null,
      km: null,
      odometerKm: this.odometer() !== '' ? Number(this.odometer()) : null,
      // Costs have no notes field on screen: the edit keeps what was there.
      notes: editing?.type === 'EXPENSE' ? editing.notes : null,
      rentalId,
    };
  }

  private reset(): void {
    this.reread();
    this.editing.set(null);
    this.confirming.set(false);
    this.picked.set('');
    this.showTabs.set(false);
    this.amount.set('');
    this.app.set('UBER');
    this.details.set({ rides: '', hours: '', km: '' });
    this.detailErrors.set({ rides: null, hours: null, km: null });
    this.notes.set('');
    this.category.set('FUEL');
    this.odometer.set('');
    this.odometerError.set(null);
    this.amountError.set(null);
    this.serverError.set(null);
    this.lost.set(false);
    this.busy.set(false);
  }

  private show(): void {
    this.opening.update((n) => n + 1);
    this.open.set(true);
    this.focus('ledger-amount');
  }

  /** After the sheet focused its own panel (its effect runs first), the field takes the focus. */
  private focus(id: string): void {
    if (!this.isBrowser) return;
    setTimeout(() => {
      const boxes = this.document.querySelectorAll<HTMLElement>('[data-entry] [data-amount-box]');
      const el =
        this.document.getElementById(id) ??
        // The popup on its way out is still in the page, inert.
        (id === 'ledger-amount' ? [...boxes].find((box) => !box.closest('[inert]')) : null);
      el?.focus({ preventScroll: true });
    });
  }
}

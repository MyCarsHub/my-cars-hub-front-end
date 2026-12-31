import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { RecordWrites, isAnswerLost } from '../../../services/record-write';
import type { ChargeResolutionRequest } from '../../../types/charge-resolution.types';
import type { RentalChargeDto, RentalResponseDto } from '../../../types/rental.types';
import { brl } from '../charges-flex/charges-flex';
import { apiErrorCode } from '../charges-flex/flex-errors';
import { chargeRow } from '../components/rental-charges-card/rental-charge-rows';
import {
  RESOLUTION_ERROR_MESSAGES,
  RESOLUTION_STALE_CODES,
  resolvedNotice,
  undoWords,
} from './charge-resolution';
import { ChargeResolutionService } from './charge-resolution.service';
import { ResolveChargeSheet } from './resolve-charge-sheet';

/** Long enough to read the notice and reach "Desfazer". */
const NOTICE_MS = 8000;
const LOST = 'Não recebemos a confirmação. Veja a parcela na lista antes de tentar de novo.';
const RESOLVE_WORDS = { maybe: 'A resposta pode ter sido salva.', refused: 'Não foi possível resolver a parcela.' };
const UNDO_WORDS = { maybe: 'A resposta pode ter sido desfeita.', refused: 'Não foi possível desfazer.' };

/** What the person was looking at when the answer was sent. */
interface Seen {
  readonly amount: number;
  readonly label: string;
}

interface Refusal {
  readonly text: string;
  readonly lost: boolean;
  /** Set when the charge on the screen was old. */
  readonly seen: Seen | null;
}

/**
 * "Resolver parcela" on the page of an ended rental: the sheet, the saving, the notice with
 * "Desfazer" and the undo of the menu. The page only changes the charge it gets back (`changed`) or
 * reads the rental again (`stale`).
 */
@Component({
  selector: 'app-charge-resolutions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog, ResolveChargeSheet],
  host: { class: 'contents' },
  template: `
    @defer (when target()) {
      @if (target(); as charge) {
        <app-resolve-charge-sheet
          [charge]="charge" [rental]="rental()" [name]="nameOf()(charge)" [driverName]="driverName()"
          [today]="today()" [returnedDay]="endedOn()" [busy]="saving()" [error]="problem()" [over]="over()"
          (answered)="save(charge, $event)" (edited)="forgive()" (closed)="closed()"
        />
      }
    }
    <app-confirm-dialog
      [open]="undoing() !== null" [title]="words()?.title ?? ''" [message]="words()?.message ?? ''"
      confirmLabel="Desfazer" cancelLabel="Voltar" [busy]="undoBusy()"
      (confirmed)="confirmUndo()" (cancelled)="undoing.set(null)"
    />
  `,
})
export class ChargeResolutions {
  private readonly api = inject(ChargeResolutionService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly writes = new RecordWrites();
  private readonly sheet = viewChild(ResolveChargeSheet);

  readonly rental = input.required<RentalResponseDto>();
  readonly today = input.required<string>();
  readonly nameOf = input.required<(charge: RentalChargeDto) => string>();
  readonly driverName = input<string | null>(null);

  readonly changed = output<RentalChargeDto>();
  readonly stale = output<void>();
  /** The undo has no sheet to tell its failure in: the page does. */
  readonly failed = output<string>();

  private readonly targetId = signal<string | null>(null);
  /** The charge as the page has it now, so a re-read reaches the open sheet. */
  protected readonly target = computed(
    () => this.rental().charges.find((c) => c.id === this.targetId()) ?? null,
  );
  protected readonly saving = signal(false);
  private readonly refusal = signal<Refusal | null>(null);
  protected readonly undoing = signal<RentalChargeDto | null>(null);
  protected readonly undoBusy = signal(false);
  private notice: number | null = null;
  /** An answer was lost: the list behind may be old, so it is read again when the sheet leaves. */
  private readAgain = false;

  protected readonly endedOn = computed(() => {
    const { completedAt, canceledAt } = this.rental();
    return (completedAt ?? canceledAt)?.slice(0, 10) ?? null;
  });
  protected readonly words = computed(() => {
    const charge = this.undoing();
    return charge && undoWords(charge, this.nameOf()(charge));
  });

  /** After a re-read, the refusal also says what the charge was and what it is now. */
  protected readonly problem = computed(() => {
    const refusal = this.refusal();
    const charge = this.target();
    if (!refusal?.seen || !charge) return refusal?.text ?? null;
    const now = this.seen(charge);
    const { seen } = refusal;
    if (now.amount === seen.amount && now.label === seen.label) return refusal.text;
    return `Esta parcela mudou. Antes: ${brl(seen.amount)}, ${seen.label.toLowerCase()}. Agora: ${brl(now.amount)}, ${now.label.toLowerCase()}.`;
  });
  protected readonly over = computed<'lost' | 'changed' | null>(() => {
    const refusal = this.refusal();
    if (refusal?.lost) return 'lost';
    return refusal && this.target()?.canResolve !== true ? 'changed' : null;
  });

  constructor() {
    // "Desfazer" speaks of this page: the notice does not outlive it.
    inject(DestroyRef).onDestroy(() => this.dropNotice());
  }

  ask(charge: RentalChargeDto): void {
    if (!charge.canResolve) return;
    this.dropNotice();
    this.refusal.set(null);
    this.targetId.set(charge.id);
  }

  askUndo(charge: RentalChargeDto): void {
    if (!charge.resolution?.canUndo) return;
    this.dropNotice();
    this.undoing.set(charge);
  }

  protected forgive(): void {
    if (!this.saving()) this.refusal.set(null);
  }

  protected closed(): void {
    if (this.readAgain) this.stale.emit();
    this.readAgain = false;
    this.targetId.set(null);
    this.refusal.set(null);
  }

  protected save(charge: RentalChargeDto, answer: ChargeResolutionRequest): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.refusal.set(null);
    const seen = this.seen(charge);
    this.api
      .resolve(this.rental().id, charge.id, answer)
      .pipe(this.writes.answer(this.nameOf()(charge), RESOLVE_WORDS))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.changed.emit(updated);
          this.sheet()?.close();
          this.tell(updated);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          if (isAnswerLost(err)) {
            this.apiErrors.claim(err);
            this.readAgain = true;
            this.refusal.set({ text: LOST, lost: true, seen: null });
            return;
          }
          const code = apiErrorCode(err) ?? '';
          const text = this.textOf(err, RESOLVE_WORDS.refused);
          const old = RESOLUTION_STALE_CODES.has(code);
          this.refusal.set({ text, lost: false, seen: old ? seen : null });
          if (old) this.stale.emit();
        },
      });
  }

  protected confirmUndo(): void {
    const charge = this.undoing();
    if (charge) this.undo(charge);
  }

  private undo(charge: RentalChargeDto): void {
    if (this.undoBusy()) return;
    const done = undoWords(charge, this.nameOf()(charge))?.done ?? 'Resposta desfeita.';
    this.undoBusy.set(true);
    this.api
      .undo(this.rental().id, charge.id)
      .pipe(this.writes.answer(this.nameOf()(charge), UNDO_WORDS))
      .subscribe({
        next: (updated) => {
          this.endUndo();
          this.changed.emit(updated);
          this.notifications.success(done);
        },
        error: (err: unknown) => {
          this.endUndo();
          const lost = isAnswerLost(err);
          const text = this.textOf(err, UNDO_WORDS.refused);
          this.failed.emit(lost ? LOST : text);
          if (lost || RESOLUTION_STALE_CODES.has(apiErrorCode(err) ?? '')) this.stale.emit();
        },
      });
  }

  private endUndo(): void {
    this.undoBusy.set(false);
    this.undoing.set(null);
  }

  private tell(charge: RentalChargeDto): void {
    const undo = charge.resolution?.canUndo
      ? { label: 'Desfazer', run: () => this.undo(charge) }
      : undefined;
    this.notice = this.notifications.push('success', resolvedNotice(charge), NOTICE_MS, undo);
  }

  private dropNotice(): void {
    if (this.notice !== null) this.notifications.dismiss(this.notice);
    this.notice = null;
  }

  private textOf(err: unknown, fallback: string): string {
    const server = this.apiErrors.messageFor(err, fallback);
    return RESOLUTION_ERROR_MESSAGES[apiErrorCode(err) ?? ''] ?? server;
  }

  private seen(charge: RentalChargeDto): Seen {
    return { amount: charge.amount, label: chargeRow(charge, this.today()).chip.label };
  }
}

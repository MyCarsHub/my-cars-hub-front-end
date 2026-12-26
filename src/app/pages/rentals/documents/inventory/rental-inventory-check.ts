import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';

import { AlertBanner } from '../../../../components/alert-banner/alert-banner';
import { InventoryStepper, InventoryStepperResult } from '../../../../components/inventory/inventory-stepper';
import { InventoryTaskCreator } from '../../../../components/inventory/inventory-task-creator';
import { ApiErrorService } from '../../../../services/api-error.service';
import { InventoryService } from '../../../../services/inventory.service';
import { NotificationService } from '../../../../services/notification.service';
import { recordRights } from '../../../../services/record-rights';
import { RentalInventoryDiff, VehicleInventoryItem } from '../../../../types/inventory.types';
import { RentalStatus } from '../../../../types/rental.types';
import {
  inventoryLines,
  inventoryStamp,
  rentalCheckConflictMessage,
  uncheckedItems,
} from '../../../../utils/inventory-view';
import { RentalInventoryMissing } from './rental-inventory-missing';

const CHECK = 'M5 12l5 5l10 -10';
const CLOCK = 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 7v5l3 3';
const LOCK = 'M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2zM8 11v-4a4 4 0 1 1 8 0v4';

export type InventoryCheckKind = 'CHECKIN' | 'CHECKOUT';

const ALLOWED: Readonly<Record<InventoryCheckKind, readonly RentalStatus[]>> = {
  CHECKIN: ['RESERVED', 'ACTIVE'],
  CHECKOUT: ['ACTIVE', 'COMPLETED'],
};

/**
 * Etapa do aluguel que confirma os itens do carro: na entrega (CHECKIN) e na devolução
 * (CHECKOUT). A lista começa no estado de hoje do carro; confirmar grava a conferência inteira
 * do aluguel. Na devolução, mostra em seguida o que ficou faltando.
 */
@Component({
  selector: 'app-rental-inventory-check',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [AlertBanner, InventoryStepper, RentalInventoryMissing],
  template: `
    <section class="flex flex-col gap-3 pt-5" [attr.aria-labelledby]="'inv-check-' + kind()" data-inventory-check>
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex min-w-0 items-start gap-3">
          <span class="inline-grid size-11 shrink-0 place-items-center rounded-full" [class]="badge().cls" aria-hidden="true" [attr.data-inventory-check-badge]="badge().key">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="badge().path" /></svg>
          </span>
          <div class="min-w-0">
            <h3 class="m-0 text-[15px] font-semibold text-fg" [id]="'inv-check-' + kind()">Itens do carro</h3>
            <p class="m-0 text-[13px] leading-snug text-fg-subtle [text-wrap:pretty]" data-inventory-check-state>{{ stateLine() }}</p>
          </div>
        </div>
        @if (lockReason(); as reason) {
          <p class="m-0 flex min-h-11 items-center gap-2 text-[13px] font-medium text-fg-soft sm:max-w-64 sm:text-right" data-inventory-check-lock>{{ reason }}</p>
        } @else if (can.change()) {
          <button type="button" data-inventory-check-open (click)="open()" [disabled]="loading() || !!loadError()"
            class="press inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold
                   disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
            [class]="confirmedAt() ? 'border border-edge-field bg-transparent text-fg' : 'bg-primary-500 hover:bg-primary-600 text-white'">
            {{ confirmedAt() ? 'Conferir de novo' : 'Conferir agora' }}
          </button>
        }
      </div>
      @if (loadError(); as message) {
        <app-alert-banner variant="error" [message]="message" />
      }
      @if (kind() === 'CHECKOUT') {
        <app-rental-inventory-missing [diff]="diff()" />
      }
    </section>

    @if (editing()) {
      <app-inventory-stepper
        [items]="items()"
        [title]="sheetTitle()"
        [source]="kind()"
        [saving]="saving()"
        [saveError]="saveError()"
        [vehicleId]="vehicleId()"
        (confirmed)="confirm($event)"
        (closed)="editing.set(false)"
      />
    }
  `,
})
export class RentalInventoryCheck {
  private readonly api = inject(InventoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tasks = inject(InventoryTaskCreator);
  /** The check is written on the car. */
  protected readonly can = recordRights('VEHICLES');

  readonly rentalId = input.required<string>();
  readonly vehicleId = input.required<string>();
  readonly kind = input.required<InventoryCheckKind>();
  readonly status = input.required<RentalStatus>();

  protected readonly items = signal<VehicleInventoryItem[]>([]);
  protected readonly diff = signal<RentalInventoryDiff | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly confirmedAt = computed(() => {
    const d = this.diff();
    return this.kind() === 'CHECKIN' ? d?.startConfirmedAt ?? null : d?.returnConfirmedAt ?? null;
  });
  private readonly confirmedBy = computed(() => {
    const d = this.diff();
    return this.kind() === 'CHECKIN' ? d?.startConfirmedByName ?? null : d?.returnConfirmedByName ?? null;
  });
  protected readonly stateLine = computed(() => {
    if (this.loading()) return 'Carregando…';
    const at = this.confirmedAt();
    if (at) {
      const who = this.confirmedBy();
      return `Confirmados em ${inventoryStamp(at)}${who ? ` por ${who}` : ''}.`;
    }
    if (!this.can.change()) return 'Ainda não conferidos.';
    return this.kind() === 'CHECKIN'
      ? 'Confira estepe, macaco, chave reserva e os outros itens antes de entregar o carro.'
      : 'Confira o que voltou com o carro: o que faltar aparece logo abaixo.';
  });
  protected readonly lockReason = computed(() => {
    // Devolução conferida de aluguel encerrado é congelada no backend (409): nada a refazer.
    if (this.kind() === 'CHECKOUT' && this.status() === 'COMPLETED' && this.confirmedAt()) {
      return 'Aluguel encerrado: a devolução não pode ser conferida de novo.';
    }
    if (ALLOWED[this.kind()].includes(this.status())) return null;
    if (this.status() === 'CANCELED') return 'Aluguel cancelado.';
    return this.kind() === 'CHECKIN' ? 'O aluguel já terminou.' : 'Disponível quando o aluguel começar.';
  });
  /** O disco do estado: verde conferido, cadeado congelado, relógio esperando. */
  protected readonly badge = computed(() => {
    if (this.lockReason() && this.confirmedAt()) {
      return { key: 'locked', cls: 'bg-surface text-fg-soft', path: LOCK };
    }
    if (this.confirmedAt()) return { key: 'done', cls: 'bg-success-100 text-success-900', path: CHECK };
    return { key: 'pending', cls: 'bg-surface text-fg-soft', path: CLOCK };
  });
  protected readonly sheetTitle = computed(() =>
    this.kind() === 'CHECKIN' ? 'Itens na entrega' : 'Itens na devolução',
  );

  constructor() {
    effect(() => {
      this.rentalId();
      this.vehicleId();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    forkJoin({ inv: this.api.vehicle(this.vehicleId()), diff: this.api.rentalDiff(this.rentalId()) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ inv, diff }) => {
          this.items.set(inv.items.filter((i) => i.itemActive));
          this.diff.set(diff);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.loading.set(false);
          this.loadError.set(this.apiErrors.messageFor(err, 'Não foi possível ler os itens do carro.'));
        },
      });
  }

  protected open(): void {
    this.saveError.set(null);
    this.editing.set(true);
  }

  protected confirm(result: InventoryStepperResult): void {
    if (this.saving()) return;
    const missing = uncheckedItems(this.items(), result.draft);
    if (missing.length > 0) {
      this.saveError.set(
        missing.length === 1
          ? `Escolha o estado de «${missing[0].name}».`
          : `Escolha o estado de ${missing.length} itens: ${missing.map((i) => i.name).join(', ')}.`,
      );
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.api
      .update(this.vehicleId(), {
        source: this.kind(),
        rentalId: this.rentalId(),
        inspectionId: null,
        items: inventoryLines(this.items(), result.draft, false),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inv) => {
          this.items.set(inv.items.filter((i) => i.itemActive));
          this.saving.set(false);
          this.editing.set(false);
          const saved = this.kind() === 'CHECKIN' ? 'Itens da entrega confirmados.' : 'Itens da devolução confirmados.';
          if (result.createTask) this.tasks.create(result.taskItems, result.draft, this.vehicleId(), this.kind(), saved);
          else this.notify.success(saved);
          this.reloadDiff();
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const message = this.apiErrors.messageFor(err, 'Não foi possível confirmar os itens.');
          if (err instanceof HttpErrorResponse && err.status === 409) {
            // O aluguel mudou de estado (ou a devolução já está congelada): o rascunho não vale mais.
            this.editing.set(false);
            this.notify.error(rentalCheckConflictMessage(this.kind(), this.status(), message));
            this.reloadDiff();
            return;
          }
          this.saveError.set(message);
        },
      });
  }

  private reloadDiff(): void {
    this.api
      .rentalDiff(this.rentalId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => this.diff.set(d),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }
}

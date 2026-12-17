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
import { BottomSheet } from '../../../../components/core/bottom-sheet/bottom-sheet';
import { InventoryChecklist } from '../../../../components/inventory/inventory-checklist';
import { ApiErrorService } from '../../../../services/api-error.service';
import { InventoryService } from '../../../../services/inventory.service';
import { NotificationService } from '../../../../services/notification.service';
import { RentalInventoryDiff, VehicleInventoryItem } from '../../../../types/inventory.types';
import { RentalStatus } from '../../../../types/rental.types';
import {
  InventoryDraft,
  draftFromItems,
  inventoryLines,
  inventoryStamp,
  rentalCheckConflictMessage,
  uncheckedItems,
} from '../../../../utils/inventory-view';
import { RentalInventoryMissing } from './rental-inventory-missing';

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
  imports: [AlertBanner, BottomSheet, InventoryChecklist, RentalInventoryMissing],
  template: `
    <section class="flex flex-col gap-3 pt-5" [attr.aria-labelledby]="'inv-check-' + kind()" data-inventory-check>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="min-w-0">
          <h3 class="m-0 text-base font-semibold text-fg" [id]="'inv-check-' + kind()">Itens do carro</h3>
          <p class="m-0 text-sm text-fg-soft text-pretty" data-inventory-check-state>{{ stateLine() }}</p>
        </div>
        @if (lockReason(); as reason) {
          <p class="m-0 text-sm text-fg-subtle">{{ reason }}</p>
        } @else {
          <button type="button" data-inventory-check-open (click)="open()" [disabled]="loading() || !!loadError()"
            class="min-h-11 shrink-0 rounded-xl px-4 text-sm font-semibold press
                   disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            [class]="confirmedAt() ? 'bg-surface-muted text-fg-body' : 'bg-primary-500 hover:bg-primary-600 text-white'">
            {{ confirmedAt() ? 'Conferir de novo' : 'Conferir itens' }}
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
      <app-bottom-sheet [title]="sheetTitle()" size="lg" [busy]="saving()" [quietScroll]="true" (closed)="editing.set(false)">
        @if (saveError(); as message) {
          <div class="mb-4"><app-alert-banner variant="error" [message]="message" /></div>
        }
        <app-inventory-checklist [items]="items()" [draft]="draft()" [disabled]="saving()" (draftChange)="draft.set($event)" />
        <div sheetFooter class="flex flex-col-reverse lg:flex-row gap-3 lg:justify-end">
          <button type="button" (click)="editing.set(false)" [disabled]="saving()"
            class="min-h-12 px-5 rounded-xl text-fg-soft font-semibold hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
            Cancelar
          </button>
          <button type="button" data-inventory-check-confirm (click)="confirm()" [disabled]="saving()"
            class="min-h-12 px-6 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-semibold press
                   disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
            {{ saving() ? 'Confirmando…' : 'Confirmar itens' }}
          </button>
        </div>
      </app-bottom-sheet>
    }
  `,
})
export class RentalInventoryCheck {
  private readonly api = inject(InventoryService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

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
  protected readonly draft = signal<InventoryDraft>({});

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
    this.draft.set(draftFromItems(this.items()));
    this.saveError.set(null);
    this.editing.set(true);
  }

  protected confirm(): void {
    if (this.saving()) return;
    const missing = uncheckedItems(this.items(), this.draft());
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
        items: inventoryLines(this.items(), this.draft(), false),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inv) => {
          this.items.set(inv.items.filter((i) => i.itemActive));
          this.saving.set(false);
          this.editing.set(false);
          this.notify.success(this.kind() === 'CHECKIN' ? 'Itens da entrega confirmados.' : 'Itens da devolução confirmados.');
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

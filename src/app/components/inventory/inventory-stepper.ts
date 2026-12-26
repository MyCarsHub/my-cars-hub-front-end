import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { recordRights } from '../../services/record-rights';
import { InventorySource, VehicleInventoryItem } from '../../types/inventory.types';
import {
  InventoryDraft,
  InventoryDraftLine,
  draftFromItems,
  inventoryLines,
} from '../../utils/inventory-view';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { InventoryPhotoAdd, InventoryPhotoRemove } from './inventory-photo-rules';
import { InventoryStepItem } from './inventory-step-item';
import { InventoryStepSummary } from './inventory-step-summary';
import { hasOpenTask, openTaskLine, restockTaskLabel } from './inventory-task';
import { InventoryTaskCreator } from './inventory-task-creator';
import { InventoryTaskToggle } from './inventory-task-toggle';

export interface InventoryStepperResult {
  readonly draft: InventoryDraft;
  /** Criar a tarefa em Anotações para o que ficou faltando ou avariado. */
  readonly createTask: boolean;
  /** Itens que a tarefa cobre: todos, ou só o do ladrilho tocado. */
  readonly taskItems: readonly VehicleInventoryItem[];
}

let nextId = 0;

const BTN_SECONDARY =
  'press h-14 shrink-0 rounded-full bg-canvas px-6 text-base font-medium text-fg disabled:opacity-40 ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';
const BTN_PRIMARY =
  'press inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-primary-500 text-base font-semibold text-white ' +
  'hover:bg-primary-600 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2';

/**
 * «Conferir agora» (canvas InvConferir): um item por vez, com o progresso «3/10» no topo,
 * Voltar/Próximo embaixo e, no fim, «Revisar e concluir». Aberto a partir de um ladrilho
 * (`startAt`), confere só aquele item. Não grava: devolve o rascunho em `confirmed` (Concluir ou
 * Salvar). Cancelar, X, Esc e fundo descartam o que foi marcado e só avisam em `closed`; as fotos
 * são a exceção, porque sobem na hora.
 */
@Component({
  selector: 'app-inventory-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, AlertBanner, BottomSheet, InventoryStepItem, InventoryStepSummary, InventoryTaskToggle],
  styles: `
    .seg { transition: background-color 240ms ease; }
    .step-next { animation: st-next 320ms cubic-bezier(0.32, 0.72, 0, 1) backwards; }
    .step-prev { animation: st-prev 320ms cubic-bezier(0.32, 0.72, 0, 1) backwards; }
    @keyframes st-next { from { opacity: 0; transform: translate3d(36px, 0, 0); } }
    @keyframes st-prev { from { opacity: 0; transform: translate3d(-36px, 0, 0); } }
    @keyframes st-fade { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .seg { transition: none; }
      .step-next, .step-prev { animation: st-fade 160ms ease-out backwards; }
    }
  `,
  template: `
    <app-bottom-sheet variant="bare" [title]="title()" [labelledBy]="headingId()" [busy]="saving()" (closed)="onSheetClosed()">
      <div sheetBare class="flex min-h-[min(86dvh,780px)] flex-col lg:min-h-[640px]" data-inventory-stepper>
        <div class="sticky top-0 z-10 flex flex-col gap-3 bg-surface px-4 pt-2 pb-3 lg:px-6 lg:pt-5">
          <span class="mx-auto h-[5px] w-10 rounded-full bg-surface-strong next:md:hidden lg:hidden" aria-hidden="true"></span>
          <div class="-mt-1 flex items-center justify-between gap-2">
            <button type="button" data-inventory-close (click)="close()" [attr.aria-label]="closeLabel()"
              class="press -ml-2 inline-grid size-11 shrink-0 place-items-center rounded-full text-fg-soft hover:text-fg
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6l-12 12M6 6l12 12" /></svg>
            </button>
            <span [id]="headingId()" class="truncate text-[15px] font-semibold text-fg">{{ title() }}</span>
            <span class="w-11 shrink-0 text-right text-[15px] font-bold tabular-nums text-primary-700 dark:text-primary-500" aria-hidden="true" data-inventory-position>
              {{ single() ? '' : position() + '/' + items().length }}
            </span>
          </div>
          @if (!single()) {
            <div class="flex gap-1" role="progressbar" aria-valuemin="0" [attr.aria-valuemax]="items().length"
              [attr.aria-valuenow]="position()" [attr.aria-label]="progressLabel()">
              @for (s of segments(); track $index) {
                <i class="seg block h-1 min-w-0 flex-1 rounded-full" [class]="s ? 'bg-primary-500' : 'bg-canvas'"></i>
              }
            </div>
          }
        </div>

        <p class="sr-only" aria-live="polite">{{ progressLabel() }}</p>

        <div class="flex-1 overflow-x-clip px-4 pt-3 pb-4 lg:px-6">
          <!-- Cada passo troca de ramo: o bloco nasce de novo e desliza (sem recriar listas). -->
          @if (flip()) {
            <div [class]="slideClass()" data-inventory-step [attr.data-step]="index()">
              <ng-container [ngTemplateOutlet]="step" />
            </div>
          } @else {
            <div [class]="slideClass()" data-inventory-step [attr.data-step]="index()">
              <ng-container [ngTemplateOutlet]="step" />
            </div>
          }
        </div>

        <ng-template #step>
          @if (onSummary()) {
            <app-inventory-step-summary [items]="items()" [draft]="draft()" [requireAll]="requireAll()"
              (jump)="goTo($event)" />
          } @else if (current(); as item) {
            <app-inventory-step-item
              [item]="item"
              [line]="lineOf(item)"
              [photos]="photos()"
              [busy]="photoBusy() === item.itemId"
              [photoError]="photoErrors()[item.itemId]"
              [undo]="undoPhoto() === item.itemId"
              [disabled]="saving()"
              (lineChange)="setLine(item, $event)"
              (photoAdd)="photoAdd.emit({ itemId: item.itemId, file: $event })"
              (photoRemove)="photoRemove.emit({ itemId: item.itemId, photoId: $event })"
              (photoUndo)="photoUndo.emit(item.itemId)"
            />
          }
        </ng-template>

        <div class="sticky bottom-0 flex flex-col gap-4 bg-surface px-4 pt-3 pb-5 lg:px-6 lg:pb-6">
          @if (saveError(); as message) {
            <app-alert-banner variant="error" [message]="message" />
          }
          @if (openTaskNote(); as note) {
            <p class="m-0 flex items-start gap-2 text-[13px] leading-snug text-fg-subtle [text-wrap:pretty]" data-inventory-task-open>
              <svg class="mt-px shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3l8 -8M20 12v6a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h9" /></svg>
              {{ note }}
            </p>
          }
          @if (taskLabel(); as label) {
            <app-inventory-task-toggle [label]="label" [hint]="taskHint()" [checked]="createTask()"
              [disabled]="saving()" (checkedChange)="taskChoice.set($event)" />
          }
          <div class="flex gap-3">
            @if (single()) {
              <button type="button" [class]="secondary" data-inventory-cancel [disabled]="saving()" (click)="close()">Cancelar</button>
              <button type="button" [class]="primary" data-inventory-save [disabled]="saving()" (click)="finish()">
                {{ saving() ? 'Salvando…' : 'Salvar' }}
              </button>
            } @else {
              <button type="button" [class]="secondary" data-inventory-back [disabled]="index() === 0 || saving()" (click)="back()">Voltar</button>
              @if (onSummary()) {
                <button type="button" [class]="primary" data-inventory-save [disabled]="saving()" (click)="finish()">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5l10 -10" /></svg>
                  {{ saving() ? 'Salvando…' : 'Concluir conferência' }}
                </button>
              } @else {
                <button type="button" [class]="primary" data-inventory-next (click)="next()">
                  {{ isLast() ? 'Revisar' : 'Próximo' }}
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6l-6 6" /></svg>
                </button>
              }
            }
          </div>
        </div>
      </div>
    </app-bottom-sheet>
  `,
})
export class InventoryStepper implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly sheet = viewChild.required(BottomSheet);

  readonly items = input.required<readonly VehicleInventoryItem[]>();
  readonly title = input('Conferir inventário');
  /** De onde vem a conferência: no aluguel (entrega/devolução) todo item precisa de estado. */
  readonly source = input<InventorySource>('MANUAL');
  /** Item do ladrilho tocado: confere só ele. */
  readonly startAt = input<string | null>(null);
  readonly photos = input(false);
  readonly photoBusy = input<string | null>(null);
  readonly photoErrors = input<Readonly<Record<string, string>>>({});
  readonly undoPhoto = input<string | null>(null);
  readonly saving = input(false);
  readonly saveError = input<string | null>(null);
  /** «Onix · QWE-1234», para dizer a que carro a tarefa fica vinculada. */
  readonly vehicleLabel = input<string | null>(null);
  /** Com o carro, lê as tarefas abertas dele e não oferece repetir «Repor «Macaco»». */
  readonly vehicleId = input<string | null>(null);

  readonly confirmed = output<InventoryStepperResult>();
  /** Fechou sem concluir (Cancelar, X, Esc, fundo): o que foi marcado é descartado. */
  readonly closed = output<void>();
  readonly photoAdd = output<InventoryPhotoAdd>();
  readonly photoRemove = output<InventoryPhotoRemove>();
  readonly photoUndo = output<string>();

  private readonly tasks = inject(InventoryTaskCreator);
  /** The task is a note: without that access the little box is not there. */
  private readonly notes = recordRights('NOTES');
  private readonly destroyRef = inject(DestroyRef);
  /** Títulos das tarefas abertas do carro (vazio até ler, ou sem carro). */
  private readonly openTitles = signal<readonly string[]>([]);

  protected readonly draft = signal<InventoryDraft>({});
  protected readonly index = signal(0);
  /** Escolha da pessoa na caixinha; `null` = ainda não mexeu (vale o padrão). */
  protected readonly taskChoice = signal<boolean | null>(null);
  /** Direção do último passo; `null` no primeiro desenho (sem deslizar ao abrir). */
  private readonly direction = signal<1 | -1 | null>(null);

  protected readonly secondary = BTN_SECONDARY;
  protected readonly primary = BTN_PRIMARY;
  protected readonly headingId = signal(`inv-stepper-${++nextId}`);

  protected readonly requireAll = computed(() => this.source() !== 'MANUAL');
  protected readonly single = computed(() => this.startAt() !== null);
  protected readonly onSummary = computed(() => !this.single() && this.index() >= this.items().length);
  protected readonly current = computed(() => this.items()[Math.min(this.index(), this.items().length - 1)] ?? null);
  protected readonly isLast = computed(() => this.index() === this.items().length - 1);
  protected readonly position = computed(() => Math.min(this.index() + 1, this.items().length));
  protected readonly segments = computed(() => this.items().map((_, i) => i < this.position()));
  /** Vira a cada passo: o ramo do `@if` troca e o passo novo entra deslizando. */
  protected readonly flip = signal(false);
  protected readonly slideClass = computed(() => {
    const d = this.direction();
    return d === 1 ? 'step-next' : d === -1 ? 'step-prev' : '';
  });
  protected readonly progressLabel = computed(() => {
    if (this.onSummary()) return 'Revisar e concluir';
    const item = this.current();
    if (!item) return '';
    return this.single() ? item.name : `Item ${this.position()} de ${this.items().length}: ${item.name}`;
  });
  protected readonly dirty = computed(() => inventoryLines(this.items(), this.draft(), true).length > 0);
  protected readonly closeLabel = computed(() => {
    if (this.requireAll()) return 'Fechar sem confirmar';
    return this.dirty() ? 'Fechar sem salvar' : 'Fechar';
  });
  /** Onde se conclui (no resumo ou no item único) a caixinha da tarefa aparece. */
  private readonly concluding = computed(() => this.single() || this.onSummary());
  private readonly scope = computed(() =>
    this.single() ? this.items().filter((i) => i.itemId === this.startAt()) : this.items(),
  );
  /** Itens que a tarefa pode cobrir: os que já têm tarefa aberta ficam de fora. */
  private readonly taskScope = computed(() => {
    const titles = this.openTitles();
    return this.scope().filter((i) => !hasOpenTask(i, titles));
  });
  protected readonly taskLabel = computed(() =>
    this.notes.change() && this.concluding() ? restockTaskLabel(this.taskScope(), this.draft()) : null,
  );
  protected readonly openTaskNote = computed(() =>
    this.concluding() ? openTaskLine(this.scope(), this.draft(), this.openTitles()) : null,
  );
  /**
   * Marcada por padrão só quando esta conferência mudou algum item para faltando ou avariado:
   * um item que já estava faltando não gera tarefa nova a cada conferência.
   */
  private readonly taskDefault = computed(() =>
    this.taskScope().some((i) => {
      const s = this.draft()[i.itemId]?.status;
      return (s === 'MISSING' || s === 'DAMAGED') && s !== i.status;
    }),
  );
  protected readonly createTask = computed(() => this.taskChoice() ?? this.taskDefault());
  protected readonly taskHint = computed(() => {
    const label = this.vehicleLabel();
    return label ? `Vinculada ao carro ${label}` : 'Vinculada a este carro';
  });

  ngOnInit(): void {
    this.draft.set(draftFromItems(this.items()));
    const vehicleId = this.vehicleId();
    if (vehicleId) {
      this.tasks
        .openTitles(vehicleId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((titles) => this.openTitles.set(titles));
    }
    const start = this.startAt();
    if (start !== null) this.index.set(Math.max(0, this.items().findIndex((i) => i.itemId === start)));
  }

  protected lineOf(item: VehicleInventoryItem): InventoryDraftLine {
    return this.draft()[item.itemId] ?? { status: null, quantity: item.defaultQuantity, note: '' };
  }

  protected setLine(item: VehicleInventoryItem, line: InventoryDraftLine): void {
    this.draft.update((d) => ({ ...d, [item.itemId]: line }));
  }

  protected next(): void {
    this.goTo(this.index() + 1);
  }

  protected back(): void {
    this.goTo(this.index() - 1);
  }

  protected goTo(target: number): void {
    const clamped = Math.max(0, Math.min(target, this.items().length));
    if (clamped === this.index()) return;
    this.direction.set(clamped > this.index() ? 1 : -1);
    this.index.set(clamped);
    this.flip.update((f) => !f);
    // O passo novo começa do topo (o corpo da folha é quem rola).
    const root = this.host.nativeElement.querySelector('[data-inventory-stepper]');
    root?.parentElement?.scrollTo?.({ top: 0 });
  }

  protected finish(): void {
    if (this.saving()) return;
    // No item único, a tarefa só vale para ele: os outros itens não mudaram.
    this.confirmed.emit({
      draft: this.draft(),
      createTask: this.taskLabel() !== null && this.createTask(),
      taskItems: this.taskScope(),
    });
  }

  protected close(): void {
    this.sheet().requestClose();
  }

  protected onSheetClosed(): void {
    this.closed.emit();
  }
}

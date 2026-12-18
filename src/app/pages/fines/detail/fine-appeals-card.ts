import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../../services/api-error.service';
import { FineAppealsService } from '../../../services/fine-appeals.service';
import { NotificationService } from '../../../services/notification.service';
import type { Fine } from '../../../types/fine.types';
import { FineAppeal, appealResultChip } from '../../../types/fine-appeal.types';
import { FineAppealDocuments } from './fine-appeal-documents';
import { FineAppealResultSheet } from './fine-appeal-result-sheet';
import { FineAppealSheet } from './fine-appeal-sheet';
import { appealChargeNotice, appealFacts, appealTitle } from './fine-appeal-model';

interface AppealView {
  readonly appeal: FineAppeal;
  readonly title: string;
  readonly facts: string;
  readonly chip: ReturnType<typeof appealResultChip>;
  readonly pending: boolean;
}

/**
 * Recursos da multa (FEAT-0674/0675): um bloco por recurso, o mais novo em cima, com o chip do
 * resultado (a única cor), os fatos, os anexos e o ⋮ (Editar, Registrar resposta, Excluir).
 * Excluir só enquanto aguarda, e sempre depois de confirmar. Toda escrita devolve a multa.
 */
@Component({
  selector: 'app-fine-appeals-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ActionsMenu,
    ConfirmDialog,
    PageCard,
    StatusChip,
    AlertBanner,
    FineAppealDocuments,
    FineAppealResultSheet,
    FineAppealSheet,
  ],
  host: { class: 'block' },
  template: `
    <app-page-card title="Recursos">
      <div class="px-4 pb-4 flex flex-col gap-6" data-fine-appeals>
        @if (notice(); as n) {
          <div class="text-sm text-fg-body" role="note" data-charge-notice>
            <p>{{ n.text }}</p>
            <a [routerLink]="['/ajustes', n.chargeId]" data-link="attention-charge"
              class="inline-flex min-h-11 items-center font-semibold text-fg hover:underline underline-offset-4
                     rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">Ver cobrança</a>
          </div>
        }
        @if (actionError(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        @for (v of views(); track v.appeal.id) {
          <section class="flex flex-col gap-3" [attr.data-appeal]="v.appeal.id" [attr.aria-label]="'Recurso ' + v.title">
            <div class="flex items-start gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="text-base font-semibold text-fg">{{ v.title }}</h3>
                  <app-status-chip size="sm" [tone]="v.chip.tone" data-appeal-result>{{ v.chip.label }}</app-status-chip>
                </div>
                <p class="mt-1 text-sm text-fg-muted tabular-nums">{{ v.facts }}</p>
              </div>
              <app-actions-menu [label]="'Ações do recurso ' + v.title" [menuWidth]="208" [pop]="true">
                <button type="button" role="menuitem" data-appeal-menu="edit" aria-haspopup="dialog"
                  (click)="editing.set(v.appeal)"
                  class="flex items-center min-h-11 px-3 text-sm text-fg-soft hover:bg-surface-muted text-left">
                  Editar
                </button>
                @if (v.pending) {
                  <button type="button" role="menuitem" data-appeal-menu="result" aria-haspopup="dialog"
                    (click)="answering.set(v.appeal)"
                    class="flex items-center min-h-11 px-3 text-sm text-fg-soft hover:bg-surface-muted text-left">
                    Registrar resposta
                  </button>
                  <button type="button" role="menuitem" data-appeal-menu="delete" (click)="deleting.set(v.appeal)"
                    class="flex items-center min-h-11 px-3 text-sm text-rose-700 dark:text-rose-300
                           hover:bg-rose-50 dark:hover:bg-rose-500/10 text-left">
                    Excluir
                  </button>
                }
              </app-actions-menu>
            </div>
            <app-fine-appeal-documents [fineId]="fine().id" [appeal]="v.appeal" />
          </section>
        }
      </div>
    </app-page-card>

    @if (editing(); as a) {
      <app-fine-appeal-sheet
        [fine]="fine()"
        [appeal]="a"
        [plate]="plate()"
        [driverName]="driverName()"
        (saved)="changed.emit($event)"
        (closed)="editing.set(null)"
      />
    }

    @if (answering(); as a) {
      <app-fine-appeal-result-sheet
        [fine]="fine()"
        [appeal]="a"
        (decided)="changed.emit($event)"
        (closed)="answering.set(null)"
      />
    }

    <app-confirm-dialog
      [open]="!!deleting()"
      title="Excluir recurso"
      message="O recurso e os anexos dele saem da multa, e ela volta para Em aberto. Esta ação não pode ser desfeita."
      confirmLabel="Excluir"
      variant="danger"
      [busy]="removing()"
      (confirmed)="confirmDelete()"
      (cancelled)="cancelDelete()"
    />
  `,
})
export class FineAppealsCard {
  private readonly appeals = inject(FineAppealsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);

  readonly fine = input.required<Fine>();
  readonly plate = input<string | null>(null);
  readonly driverName = input<string | null>(null);

  readonly changed = output<Fine>();

  protected readonly editing = signal<FineAppeal | null>(null);
  protected readonly answering = signal<FineAppeal | null>(null);
  protected readonly deleting = signal<FineAppeal | null>(null);
  protected readonly removing = signal(false);
  protected readonly actionError = signal<string | null>(null);

  protected readonly notice = computed(() => appealChargeNotice(this.fine()));
  protected readonly views = computed<AppealView[]>(() =>
    [...(this.fine().appeals ?? [])].reverse().map((appeal) => ({
      appeal,
      title: appealTitle(appeal),
      facts: appealFacts(appeal),
      chip: appealResultChip(appeal.result),
      pending: appeal.result === 'PENDING',
    })),
  );

  protected cancelDelete(): void {
    if (this.removing()) return;
    this.deleting.set(null);
  }

  protected confirmDelete(): void {
    const a = this.deleting();
    if (!a || this.removing()) return;
    this.removing.set(true);
    this.actionError.set(null);
    this.appeals.remove(this.fine().id, a.id).subscribe({
      next: (updated) => {
        this.removing.set(false);
        this.deleting.set(null);
        this.notifications.success('Recurso excluído.');
        this.changed.emit(updated);
      },
      error: (err: unknown) => {
        this.removing.set(false);
        this.deleting.set(null);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível excluir o recurso.'));
      },
    });
  }
}

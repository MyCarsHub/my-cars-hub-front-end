import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { EMPTY, Observable, catchError, finalize, map, of, switchMap } from 'rxjs';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { Button } from '../../../components/core/button/button';
import { DateField } from '../../../components/core/date-field/date-field';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { AttachmentTile } from '../../../components/documents/attachment-tile';
import {
  DOCUMENT_ACCEPT,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENT_LABEL,
  formatDocumentSize,
  isAllowedDocumentFile,
} from '../../../components/documents/document-file-rules';
import { injectSendInTurn } from '../../../components/documents/send-in-turn';
import { FieldBox } from '../../../components/form-field/field-box';
import { ApiErrorService } from '../../../services/api-error.service';
import { FineAppealsService } from '../../../services/fine-appeals.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { UiNext } from '../../../services/ui-next.service';
import type { Fine } from '../../../types/fine.types';
import {
  FINE_APPEAL_INSTANCES,
  FINE_APPEAL_INSTANCE_LABELS,
  FineAppeal,
  FineAppealInstance,
  FineAppealRequest,
} from '../../../types/fine-appeal.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { RecordWrites } from '../../../services/record-write';
import { type SameSession, injectSameSession } from '../../../services/still-here';
import { fineName } from '../fine-write';
import { FineSubject } from './fine-subject';
import {
  APPEAL_FIELD_CLASS,
  FINE_APPEAL_IN_PROGRESS,
  pendingAppeal,
  withAppealDocument,
} from './fine-appeal-model';

/** O formulário no corpo do `POST`/`PUT`: texto vazio sai como nulo. */
export function appealRequest(v: {
  instance: FineAppealInstance;
  agency: string;
  protocolNumber: string;
  filedDate: string;
  deadline: string;
}): FineAppealRequest {
  return {
    instance: v.instance,
    agency: v.agency.trim() || null,
    protocolNumber: v.protocolNumber.trim() || null,
    filedDate: v.filedDate,
    deadline: v.deadline || null,
  };
}

/**
 * "Registrar recurso" (canvas MultRedRecorrer, prancha a): folha no celular, janela no
 * computador. Guarda instância, órgão, data, prazo, protocolo e, ao registrar, um anexo. Editar
 * usa a mesma folha sem o anexo: os arquivos do recurso ficam no cartão Recursos.
 */
@Component({
  selector: 'app-fine-appeal-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, BannerInView, AttachmentTile, Button, DateField, FieldBox, FineSubject, ReactiveFormsModule],
  template: `
    <app-bottom-sheet
      [title]="appeal() ? 'Editar recurso' : 'Registrar recurso'"
      subtitle="A multa fica Recorrida até o órgão responder."
      [busy]="saving()"
      (closed)="closed.emit()"
    >
      <app-fine-subject
        [plate]="plate()"
        [description]="fine().description"
        [amountCents]="fine().amountCents"
        [infractionDate]="fine().infractionDate"
        [driverName]="driverName()"
        [hadCar]="!!fine().rental"
      />

      <form id="fine-appeal-form" class="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4" [formGroup]="form"
        (ngSubmit)="confirm()" data-appeal-form>
        <div class="min-w-0">
          <label class="block text-sm font-medium text-fg-soft mb-1.5" for="appeal-instance">Instância</label>
          <app-field-box select>
          <select id="appeal-instance" formControlName="instance" [class]="field + ' next:appearance-none next:pr-12'">
            @for (i of instances; track i) {
              <option [value]="i">{{ instanceLabels[i] }}</option>
            }
          </select>
          </app-field-box>
        </div>
        <div class="min-w-0">
          <label class="block text-sm font-medium text-fg-soft mb-1.5" for="appeal-agency">Órgão</label>
          <input id="appeal-agency" type="text" maxlength="120" autocomplete="off" formControlName="agency"
            aria-describedby="appeal-agency-hint" [attr.placeholder]="fine().issuingAgency || 'Ex.: DETRAN-SP'"
            [class]="field" />
          <p id="appeal-agency-hint" class="mt-1.5 text-sm text-fg-subtle">Em branco, vale o órgão que autuou.</p>
        </div>
        @if (next()) {
          <app-date-field label="Data do recurso" controlId="appeal-filed" [max]="today" [message]="filedInvalid() ? 'Informe a data do recurso.' : null"
            [disabled]="saving()" [value]="filedDate()" (valueChange)="form.controls.filedDate.setValue($event)" />
          <app-date-field label="Prazo (opcional)" controlId="appeal-deadline" [required]="false" [message]="null" [min]="filedDate()"
            [disabled]="saving()" [value]="form.controls.deadline.value" (valueChange)="form.controls.deadline.setValue($event)" />
        } @else {
        <div class="min-w-0">
          <label class="block text-sm font-medium text-fg-soft mb-1.5" for="appeal-filed">Data do recurso</label>
          <input id="appeal-filed" type="date" formControlName="filedDate" [attr.max]="today" required
            [attr.aria-invalid]="filedInvalid() ? true : null" [class]="field" />
        </div>
        <div class="min-w-0">
          <label class="block text-sm font-medium text-fg-soft mb-1.5" for="appeal-deadline">Prazo (opcional)</label>
          <input id="appeal-deadline" type="date" formControlName="deadline" [attr.min]="filedDate()" [class]="field" />
        </div>
        }
        <div class="min-w-0 lg:col-span-2">
          <label class="block text-sm font-medium text-fg-soft mb-1.5" for="appeal-protocol">Protocolo (opcional)</label>
          <input id="appeal-protocol" type="text" maxlength="60" autocomplete="off" formControlName="protocolNumber"
            [class]="field + ' tracking-wide tabular-nums'" />
        </div>

        @if (!appeal()) {
          <div class="min-w-0 lg:col-span-2" data-appeal-attachment>
            <span class="block text-sm font-medium text-fg-soft mb-1.5" id="appeal-file-label">Anexo (opcional)</span>
            <input #picker type="file" class="sr-only" tabindex="-1" aria-hidden="true" [accept]="accept"
              (change)="onFile($event)" />
            @if (next()) {
              <app-attachment-tile class="max-w-40" data-action="pick-file" label="Anexo do recurso" [state]="file() ? 'filled' : 'optional'"
                [note]="file()?.name ?? 'Escolher arquivo'" [hint]="file() ? fileSize() : 'PDF ou foto, até ' + maxLabel" [disabled]="saving()"
                [ariaLabel]="file() ? 'Trocar o anexo do recurso' : 'Escolher o anexo do recurso'" (pressed)="picker.click()" />
            } @else {
            <button type="button" data-action="pick-file" aria-describedby="appeal-file-label" [disabled]="saving()"
              (click)="picker.click()"
              class="press press-soft flex w-full min-h-14 items-center gap-3 rounded-xl border border-dashed border-edge-field
                     bg-surface-muted px-4 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-fg-muted" aria-hidden="true">
                <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" /><path d="M14 3v6h6" />
              </svg>
              @if (file(); as f) {
                <span class="min-w-0">
                  <b class="block truncate text-base font-semibold text-fg" data-file-name>{{ f.name }}</b>
                  <small class="block text-sm text-fg-subtle">{{ fileSize() }} · Trocar</small>
                </span>
              } @else {
                <span class="min-w-0">
                  <b class="block text-base font-semibold text-fg">Escolher arquivo</b>
                  <small class="block text-sm text-fg-subtle">PDF ou foto, até {{ maxLabel }}</small>
                </span>
              }
            </button>
            }
          </div>
        }
      </form>

      @if (error(); as message) {
        <app-alert-banner appInView class="mt-4 block" variant="error" [message]="message" />
      }

      <div sheetFooter class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2">
        @if (next()) {
          <button type="submit" form="fine-appeal-form" appButton="primary" full data-action="confirm-appeal"
            [phase]="saving() ? 'busy' : 'idle'">{{ appeal() ? 'Salvar' : 'Registrar recurso' }}</button>
        } @else {
        <button type="button" data-action="cancel" [disabled]="saving()" (click)="close()"
          class="press press-soft w-full lg:w-auto min-h-12 px-5 rounded-xl text-base font-semibold text-fg-soft bg-surface
                 border border-edge hover:bg-surface-muted disabled:opacity-50
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
          Cancelar
        </button>
        <button type="submit" form="fine-appeal-form" data-action="confirm-appeal" [disabled]="saving()"
          class="press press-soft w-full lg:w-auto min-h-12 px-5 rounded-xl text-base font-semibold bg-primary-500 text-white
                 hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
          {{ submitLabel() }}
        </button>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineAppealSheet implements OnInit {
  private readonly appeals = inject(FineAppealsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly writes = new RecordWrites();
  private readonly notifications = inject(NotificationService);
  private readonly sameSession = injectSameSession();
  private readonly sendInTurn = injectSendInTurn();
  protected readonly next = inject(UiNext).on;

  readonly fine = input.required<Fine>();
  /** Recurso a editar; nulo = registrar um novo. */
  readonly appeal = input<FineAppeal | null>(null);
  readonly plate = input<string | null>(null);
  readonly driverName = input<string | null>(null);

  readonly saved = output<Fine>();
  readonly closed = output<void>();

  private readonly sheet = viewChild(BottomSheet);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly file = signal<File | null>(null);
  protected readonly fileSize = computed(() => formatDocumentSize(this.file()?.size));
  protected readonly submitLabel = computed(() => {
    if (this.saving()) return 'Salvando…';
    return this.appeal() ? 'Salvar' : 'Registrar recurso';
  });

  protected readonly field = APPEAL_FIELD_CLASS;
  protected readonly instances = FINE_APPEAL_INSTANCES;
  protected readonly instanceLabels = FINE_APPEAL_INSTANCE_LABELS;
  protected readonly accept = DOCUMENT_ACCEPT;
  protected readonly maxLabel = MAX_DOCUMENT_LABEL;
  protected readonly today = todayInBusinessTz();

  protected readonly form = new FormGroup({
    instance: new FormControl<FineAppealInstance>('DEFESA_PREVIA', { nonNullable: true }),
    agency: new FormControl('', { nonNullable: true }),
    protocolNumber: new FormControl('', { nonNullable: true }),
    filedDate: new FormControl(this.today, { nonNullable: true, validators: Validators.required }),
    deadline: new FormControl('', { nonNullable: true }),
  });
  protected readonly filedDate = signal(this.today);
  protected readonly filedInvalid = signal(false);

  constructor() {
    this.form.controls.filedDate.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((v) => this.filedDate.set(v));
  }

  ngOnInit(): void {
    const a = this.appeal();
    if (!a) return;
    const known = (FINE_APPEAL_INSTANCES as readonly string[]).includes(a.instance);
    this.form.setValue({
      instance: known ? (a.instance as FineAppealInstance) : 'OTHER',
      agency: a.agency ?? '',
      protocolNumber: a.protocolNumber ?? '',
      filedDate: a.filedDate,
      deadline: a.deadline ?? '',
    });
  }

  protected onFile(event: Event): void {
    const target = event.target as HTMLInputElement;
    const chosen = target.files?.[0] ?? null;
    target.value = '';
    if (!chosen) return;
    if (!isAllowedDocumentFile(chosen)) {
      this.error.set('Formato inválido. Aceitos: PDF, JPG, PNG, WebP, HEIC.');
      return;
    }
    if (chosen.size > MAX_DOCUMENT_BYTES) {
      this.error.set(`Arquivo excede ${MAX_DOCUMENT_LABEL}.`);
      return;
    }
    this.error.set(null);
    this.file.set(chosen);
  }

  protected close(): void {
    if (this.saving()) return;
    this.sheet()?.requestClose();
  }

  protected confirm(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.filedInvalid.set(true);
      this.error.set('Informe a data do recurso.');
      return;
    }
    this.filedInvalid.set(false);
    this.saving.set(true);
    this.error.set(null);
    const f = this.fine();
    const a = this.appeal();
    const body = appealRequest(this.form.getRawValue());
    const request$ = a ? this.appeals.update(f.id, a.id, body) : this.appeals.file(f.id, body);
    const words = {
      maybe: 'O recurso pode ter sido salvo.',
      refused: 'Não foi possível salvar o recurso.',
    };
    const watch = this.writes.watch();
    const same = this.sameSession();
    request$.pipe(
      switchMap((updated) => this.attach(updated, watch.left, same)),
      finalize(() => watch.stop()),
      this.writes.answer(fineName(f), words),
    ).subscribe({
      next: (updated) => {
        // `saving` fica até a folha sair: um segundo toque registraria outro recurso.
        this.notifications.success(a ? 'Recurso atualizado.' : 'Recurso registrado.');
        this.saved.emit(updated);
        this.sheet()?.requestClose(true);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        const conflict = err instanceof HttpErrorResponse && err.status === 409;
        const refused = conflict ? FINE_APPEAL_IN_PROGRESS : words.refused;
        this.error.set(this.writes.failure(err, { ...words, refused }));
      },
    });
  }

  /**
   * O anexo sobe DEPOIS do recurso existir. Falhar no anexo não desfaz o recurso: avisa e deixa
   * anexar de novo no cartão Recursos. Com a sessão mudada não sobe (`injectSendInTurn`).
   */
  private attach(updated: Fine, left: () => boolean, same: SameSession): Observable<Fine> {
    const file = this.file();
    const pending = pendingAppeal(updated);
    if (this.appeal() || !file || !pending) return of(updated);
    const upload = (one: File) => this.appeals.uploadDocument(updated.id, pending.id, one, ownedErrors());
    return this.sendInTurn([file], upload, () => undefined, same).pipe(
      map(([doc]) => (doc ? withAppealDocument(updated, pending.id, doc) : updated)),
      catchError((err: unknown) => {
        this.apiErrors.claim(err);
        if (!same()) return EMPTY;
        const text = 'Recurso registrado, mas o anexo não foi enviado. Anexe de novo em Recursos.';
        this.notifications.warning(left() ? `${fineName(updated)}: ${text}` : text);
        return of(updated);
      }),
    );
  }
}

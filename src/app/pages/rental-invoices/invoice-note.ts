import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';

import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { BottomSheet } from '../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../components/core/button/button';
import { CopyRow, copyText } from '../../components/core/copy-row/copy-row';
import { Icon } from '../../components/core/icon/icon';
import { IconRow } from '../../components/core/icon-row/icon-row';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { formatBrl } from '../../pipes/brl.pipe';
import { parseApiError } from '../../services/api-error';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { RentalInvoicesService } from '../../services/rental-invoices.service';
import type {
  RentalInvoiceIssueData,
  RentalInvoiceItem,
  RentalInvoiceMarkResult,
  RentalInvoiceNext,
  RentalInvoiceReason,
  RentalInvoiceRef,
} from '../../types/rental-invoice.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { EMISSOR_NACIONAL_URL } from '../../utils/nfse-emissor';
import {
  chargeStateDetail,
  copyAllText,
  copyFields,
  firstName,
  isSeparate,
  itemKey,
  leftLine,
  missingNotice,
  noteMoment,
  noteTitle,
  originalNotesWarning,
  separateKind,
} from '../../utils/rental-invoices-view';
import { InvoiceGreenCard } from './invoice-green-card';
import { InvoiceMarkForm, type MarkValue } from './invoice-mark-form';
import { InvoiceSkipForm, type SkipValue } from './invoice-skip-form';

export type NoteStep = 'note' | 'mark' | 'skip' | 'done';
export type NoteChange = 'issued' | 'corrected' | 'skipped';

/** Alguém mexeu na mesma cobrança: a linha da tela está velha. */
const STALE = new Set([
  'RENTAL_INVOICE_CHANGED',
  'RENTAL_INVOICE_ALREADY_MARKED',
  'RENTAL_INVOICE_NOT_MARKED',
]);
const COPIED_ALL_MS = 1600;
const ROUND =
  'press grid size-11 shrink-0 place-items-center rounded-full bg-surface-strong text-fg ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

/**
 * A nota de UMA cobrança: os dados para copiar no site do governo, marcar como emitida, corrigir e
 * dizer que não precisa. Folha no celular e no tablet; no computador largo, cartão ao lado da lista.
 *
 * CPF e endereço inteiros só existem no sinal `data`, pedidos quando a pessoa abre a nota (o servidor
 * registra quem abriu) e apagados ao fechar, ao trocar de cobrança e ao terminar. Nenhum aviso os
 * repete.
 */
@Component({
  selector: 'app-invoice-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    BottomSheet,
    Button,
    CopyRow,
    DataListMenuItem,
    Icon,
    IconRow,
    InvoiceGreenCard,
    InvoiceMarkForm,
    InvoiceSkipForm,
    LoadFailed,
    NgTemplateOutlet,
    RouterLink,
  ],
  host: { class: 'block min-w-0' },
  templateUrl: './invoice-note.html',
})
export class InvoiceNote {
  private readonly api = inject(RentalInvoicesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notify = inject(NotificationService);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  readonly target = input.required<RentalInvoiceRef>();
  /** A linha da lista; nula quando a nota abriu por um link e a lista ainda não veio. */
  readonly item = input<RentalInvoiceItem | null>(null);
  readonly start = input<NoteStep>('note');
  readonly canManage = input(false);
  /** Cartão ao lado da lista, em vez de folha. */
  readonly beside = input(false);

  /** Os dados chegaram: quem abriu por um link descobre o mês da cobrança. */
  readonly found = output<RentalInvoiceItem>();
  /** A cobrança não está nas notas (ou não existe). */
  readonly lost = output<void>();
  readonly changed = output<{ kind: NoteChange; result: RentalInvoiceMarkResult }>();
  readonly stale = output<void>();
  readonly undo = output<RentalInvoiceItem>();
  readonly openNext = output<RentalInvoiceNext>();
  readonly closed = output<void>();

  protected readonly today = todayInBusinessTz();
  protected readonly emissorUrl = EMISSOR_NACIONAL_URL;
  protected readonly round = ROUND;
  protected readonly skeleton = [0, 1, 2, 3, 4];
  protected readonly step = signal<NoteStep>('note');
  private readonly data = signal<RentalInvoiceIssueData | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly fieldErrors = signal<Readonly<Record<string, string>>>({});
  protected readonly allCopied = signal(false);
  protected readonly result = signal<RentalInvoiceMarkResult | null>(null);

  protected readonly current = computed(() => this.item() ?? this.data()?.item ?? null);
  protected readonly manages = computed(() => this.data()?.canManage ?? this.canManage());
  protected readonly separate = computed(() => {
    const item = this.current();
    return item ? isSeparate(item) : this.target().scope === 'LATE_FEE';
  });
  protected readonly fields = computed(() => {
    const data = this.data();
    return data ? copyFields(data) : [];
  });
  protected readonly notice = computed(() => {
    const item = this.current();
    const data = this.data();
    if (!item || !data || item.mark) return null;
    return missingNotice(item, data.missing);
  });
  protected readonly stateText = computed(() => {
    const item = this.current();
    return item ? chargeStateDetail(item) : null;
  });
  protected readonly originals = computed(() => {
    const item = this.current();
    return item ? originalNotesWarning(item) : null;
  });
  protected readonly separateText = computed(() => {
    const item = this.current();
    if (!item || !this.separate() || item.mark) return null;
    const { article } = separateKind(item);
    const it = article.startsWith('este') ? 'ele' : 'ela';
    return `Confirme com seu contador se ${article} leva nota. Até lá ${it} fica fora do valor a emitir.`;
  });
  /** "Carlos, R$ 680,00". */
  protected readonly who = computed(() => {
    const item = this.current();
    return item ? `${firstName(item.driver.name)}, ${formatBrl(item.amountCents)}` : '';
  });
  protected readonly title = computed(() => {
    const item = this.current();
    switch (this.step()) {
      case 'mark':
        return item?.status === 'ISSUED' ? 'Corrigir a nota' : 'Marcar como emitida';
      case 'skip':
        return 'Por que não precisa?';
      case 'done':
        return this.doneTitle();
      default:
        return item ? noteTitle(item) : 'Nota do aluguel';
    }
  });
  protected readonly subtitle = computed(() => {
    const item = this.current();
    if (!item || this.step() === 'done') return null;
    if (this.step() !== 'note') return this.who();
    const moment = noteMoment(item, this.today);
    return this.separate() ? `${moment}, ${formatBrl(item.amountCents)}` : moment;
  });
  protected readonly issuedText = computed(() => {
    const mark = this.current()?.mark;
    if (!mark) return '';
    const [y, m, d] = (mark.issuedOn ?? '').split('-');
    const day = d ? `Emitida em ${d}/${m}/${y}.` : '';
    return [day, mark.markedBy ? `Marcada por ${mark.markedBy}.` : ''].filter(Boolean).join('\n');
  });
  protected readonly initial = computed<MarkValue | null>(
    () => {
      const item = this.current();
      if (item?.status !== 'ISSUED' || !item.mark) return null;
      return { noteNumber: item.mark.noteNumber ?? '', issuedOn: item.mark.issuedOn ?? '' };
    },
    { equal: (a, b) => a?.noteNumber === b?.noteNumber && a?.issuedOn === b?.issuedOn },
  );
  protected readonly suggested = computed<RentalInvoiceReason | null>(() => {
    const item = this.current();
    if (item?.vehicle.thirdParty) return 'CAR_OWNER_ISSUES';
    return item?.chargeState === 'REFUNDED' ? 'CHARGE_REFUNDED' : null;
  });
  protected readonly doneTitle = computed(
    () => `Nota ${this.result()?.item?.mark?.noteNumber ?? ''} anotada`,
  );
  protected readonly doneText = computed(() => {
    const result = this.result();
    return result ? `${this.who()}. ${leftLine(result.summary.toIssue, result.month)}` : '';
  });
  protected readonly nextLabel = computed(() => {
    const next = this.result()?.next;
    return next ? `Próxima: ${firstName(next.driverName)}, ${formatBrl(next.amountCents)}` : null;
  });

  private readonly sheet = viewChild(BottomSheet);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly markForm = viewChild(InvoiceMarkForm);
  private readonly skipForm = viewChild(InvoiceSkipForm);
  private reading = Subscription.EMPTY;
  private writing = Subscription.EMPTY;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private opener: HTMLElement | null = null;

  private readonly targetKey = computed(() => itemKey(this.target()));

  constructor() {
    effect(() => {
      this.targetKey();
      const start = this.start();
      untracked(() => this.reset(start));
    });
    inject(DestroyRef).onDestroy(() => this.forget());
  }

  private reset(start: NoteStep): void {
    this.forget();
    this.step.set(start);
    this.focusPanel();
    this.enter();
  }

  /** Apaga os dados da pessoa e cancela o que está a caminho. */
  private forget(): void {
    this.reading.unsubscribe();
    this.writing.unsubscribe();
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.data.set(null);
    this.result.set(null);
    this.loading.set(false);
    this.loadError.set(null);
    this.saving.set(false);
    this.failure.set(null);
    this.fieldErrors.set({});
    this.allCopied.set(false);
  }

  /** Só a nota aberta de um aluguel pede os dados; as separadas não precisam deles. */
  private enter(): void {
    if (this.step() !== 'note' || this.data() || this.separate()) return;
    this.load();
  }

  protected load(): void {
    this.reading.unsubscribe();
    this.loading.set(true);
    this.loadError.set(null);
    this.reading = this.api.issueData(this.target()).subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
        this.found.emit(data.item);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        const text = this.apiErrors.messageFor(err, 'Não foi possível abrir os dados da nota.');
        if (parseApiError(err).status === 404) {
          this.notify.warning('Esta cobrança não está nas notas do aluguel.');
          this.lost.emit();
          return;
        }
        this.loadError.set(text);
      },
    });
  }

  protected go(step: NoteStep): void {
    if (this.saving()) return;
    this.failure.set(null);
    this.fieldErrors.set({});
    this.step.set(step);
    this.focusPanel();
    this.enter();
  }

  protected submit(): void {
    if (this.saving()) return;
    if (this.step() === 'mark') this.markForm()?.submit();
    else this.skipForm()?.submit();
  }

  protected saveMark(value: MarkValue): void {
    const fixing = this.current()?.status === 'ISSUED';
    const call = fixing
      ? this.api.correct(this.target(), value.noteNumber, value.issuedOn)
      : this.api.markIssued(this.target(), value.noteNumber, value.issuedOn);
    this.save(call, (result) => {
      this.changed.emit({ kind: fixing ? 'corrected' : 'issued', result });
      if (fixing) {
        this.notify.success(`Nota ${result.item?.mark?.noteNumber ?? value.noteNumber} corrigida`);
        this.go('note');
        return;
      }
      this.reading.unsubscribe();
      this.data.set(null);
      this.result.set(result);
      this.step.set('done');
      this.focusPanel();
    });
  }

  protected saveSkip(value: SkipValue): void {
    const call = this.api.markNotNeeded(this.target(), value.reasonCode, value.reasonText);
    this.save(call, (result) => {
      this.changed.emit({ kind: 'skipped', result });
      this.close(true);
    });
  }

  private save(
    call: Observable<RentalInvoiceMarkResult>,
    done: (result: RentalInvoiceMarkResult) => void,
  ): void {
    if (this.saving() || !this.manages()) return;
    this.saving.set(true);
    this.failure.set(null);
    this.fieldErrors.set({});
    this.writing = call.subscribe({
      next: (result) => {
        this.saving.set(false);
        done(result);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.refused(err);
      },
    });
  }

  private refused(err: unknown): void {
    this.apiErrors.claim(err);
    const { status, code, fieldErrors, message } = parseApiError(err);
    if (code && STALE.has(code)) {
      this.notify.warning('Outra pessoa mudou esta cobrança agora. A lista foi atualizada.');
      this.stale.emit();
      this.go('note');
      return;
    }
    if (status === 404) {
      this.notify.warning('Esta cobrança não está mais nas notas deste mês.');
      this.stale.emit();
      this.close(true);
      return;
    }
    const known = { ...fieldErrors };
    if (code === 'RENTAL_INVOICE_NUMBER_USED' && !known['noteNumber']) {
      known['noteNumber'] = message ?? 'Este número já está em outra cobrança.';
    }
    this.fieldErrors.set(known);
    const shown = ['noteNumber', 'issuedOn', 'reasonCode', 'reasonText'].some((f) => known[f]);
    if (shown) return;
    this.failure.set(
      code === 'RENTAL_INVOICE_BUSY'
        ? 'Outra pessoa está marcando uma nota agora. Espere um pouco e tente de novo.'
        : 'Não foi possível salvar agora. Tente de novo.',
    );
  }

  protected copyFailed(): void {
    // Sem o valor no aviso: pode ser o CPF ou o endereço.
    this.notify.warning('Não foi possível copiar. Selecione o texto e copie.');
  }

  protected async copyAll(): Promise<void> {
    const key = this.targetKey();
    const ok = await copyText(this.doc, copyAllText(this.fields()));
    if (key !== this.targetKey() || !this.data()) return;
    if (!ok) {
      this.copyFailed();
      return;
    }
    this.allCopied.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.allCopied.set(false), COPIED_ALL_MS);
  }

  protected askUndo(): void {
    const item = this.result()?.item ?? this.current();
    if (item) this.undo.emit(item);
  }

  protected goNext(): void {
    const next = this.result()?.next;
    if (next) this.openNext.emit(next);
  }

  /** Fecha com a animação da folha; ao lado da lista, na hora. */
  close(force = false): void {
    if (this.saving() && !force) return;
    const sheet = this.sheet();
    if (sheet) sheet.requestClose(force);
    else this.leave();
  }

  protected leave(): void {
    this.forget();
    if (this.beside() && this.opener && this.doc.contains(this.opener)) this.opener.focus();
    this.closed.emit();
  }

  /** Ao lado da lista não há folha para levar o foco: ele vai para o título e volta ao fechar. */
  private focusPanel(): void {
    if (!this.beside()) return;
    const active = this.doc.activeElement;
    if (active instanceof HTMLElement && !this.panel()?.nativeElement.contains(active)) {
      this.opener = active;
    }
    afterNextRender(() => this.panel()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }
}

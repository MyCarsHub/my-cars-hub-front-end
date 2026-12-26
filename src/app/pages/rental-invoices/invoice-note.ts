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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { parseApiError, refusalMessage } from '../../services/api-error';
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
  NOT_IN_INVOICES,
  chargeStateDetail,
  copyAllText,
  copyFields,
  firstName,
  isSeparate,
  leftLine,
  noteMoment,
  noteTitle,
  originalNotesWarning,
  separateKind,
} from '../../utils/rental-invoices-view';
import { invoiceFixes } from './invoice-fixes';
import { InvoiceGreenCard } from './invoice-green-card';
import { InvoiceMarkForm, type MarkValue } from './invoice-mark-form';
import { InvoiceSkipForm, type SkipValue } from './invoice-skip-form';
import { InvoiceWrites, type WriteProblem } from './invoice-writes';

export type NoteStep = 'note' | 'mark' | 'skip' | 'done';

const ONLY_SEES = 'Você só consulta. Marcar como emitida é para quem pode mexer em cobranças.';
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
 * repete. Quem salva é o `InvoiceWrites`: fechar ou trocar de cobrança não cancela o que já saiu.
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
  private readonly writes = inject(InvoiceWrites);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly missingNotice = invoiceFixes();

  readonly target = input.required<RentalInvoiceRef>();
  /** Muda a cada vez que a pessoa abre uma nota, mesmo que seja a mesma: tudo recomeça. */
  readonly opening = input.required<number>();
  /** A linha da lista; nula quando a nota abriu por um link e a lista ainda não veio. */
  readonly item = input<RentalInvoiceItem | null>(null);
  readonly start = input<NoteStep>('note');
  /** O que mudou nesta cobrança, dito ao abrir. */
  readonly warning = input<string | null>(null);
  readonly canManage = input(false);
  /** Cartão ao lado da lista, em vez de folha. */
  readonly beside = input(false);

  /** Os dados chegaram, com a versão mais nova da linha. */
  readonly found = output<RentalInvoiceItem>();
  /** A cobrança não está nas notas (ou não existe). */
  readonly lost = output<void>();
  readonly undo = output<RentalInvoiceItem>();
  readonly openNext = output<RentalInvoiceNext>();
  readonly closed = output<void>();

  protected readonly today = todayInBusinessTz();
  protected readonly emissorUrl = EMISSOR_NACIONAL_URL;
  protected readonly round = ROUND;
  protected readonly skeleton = [0, 1, 2, 3, 4];
  protected readonly onlySees = ONLY_SEES;
  readonly step = signal<NoteStep>('note');
  private readonly data = signal<RentalInvoiceIssueData | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  /** O servidor não deixa ler esta nota: o motivo, sem tentar de novo. */
  protected readonly loadDenied = signal<string | null>(null);
  /** O servidor não deixou marcar. */
  private readonly saveDenied = signal(false);
  /** A cobrança tem uma marca a caminho, desta abertura ou de outra. */
  protected readonly saving = computed(() => this.writes.isBusy(this.target()));
  private readonly sent = signal(false);
  /** A marca a caminho saiu daqui: a folha espera por ela. */
  protected readonly holding = computed(() => this.sent() && this.saving());
  protected readonly failure = signal<string | null>(null);
  protected readonly fieldErrors = signal<Readonly<Record<string, string>>>({});
  protected readonly allCopied = signal(false);
  protected readonly result = signal<RentalInvoiceMarkResult | null>(null);

  protected readonly current = computed(() => this.item() ?? this.data()?.item ?? null);
  protected readonly manages = computed(
    () => !this.saveDenied() && (this.data()?.canManage ?? this.canManage()),
  );
  protected readonly separate = computed(() => {
    const item = this.current();
    return item ? isSeparate(item) : this.target().scope === 'LATE_FEE';
  });
  protected readonly fields = computed(() => {
    const data = this.data();
    return data ? copyFields(data, !!this.current()?.mark) : [];
  });
  protected readonly notice = computed(() => {
    const item = this.current();
    const data = this.data();
    if (!item || !data || item.mark) return null;
    return this.missingNotice(item, data.missing);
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
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private opener: HTMLElement | null = null;

  constructor() {
    effect(() => {
      this.opening();
      untracked(() => this.reset());
    });
    this.writes.answers.pipe(takeUntilDestroyed()).subscribe(({ write, result, problem }) => {
      if (write.kind === 'undone' || write.opening !== this.opening()) return;
      if (result) this.saved(write.kind, result);
      else if (problem) this.refused(problem);
    });
    inject(DestroyRef).onDestroy(() => this.forget());
  }

  private reset(): void {
    this.forget();
    this.step.set(this.start());
    this.failure.set(this.warning());
    this.focusPanel();
    this.enter();
  }

  /** Apaga os dados da pessoa e cancela a leitura a caminho. */
  private forget(): void {
    this.dropData();
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.result.set(null);
    this.loadDenied.set(null);
    this.saveDenied.set(false);
    this.sent.set(false);
    this.failure.set(null);
    this.fieldErrors.set({});
    this.allCopied.set(false);
  }

  private dropData(): void {
    this.reading.unsubscribe();
    this.data.set(null);
    this.loading.set(false);
    this.loadError.set(null);
  }

  /**
   * A linha saiu da lista: o que foi lido pode ser de outro motorista. Lê de novo; um formulário
   * aberto volta para a nota, com o aviso, antes de salvar.
   */
  recheck(warning: string): void {
    this.dropData();
    const filling = this.step() === 'mark' || this.step() === 'skip';
    if (!filling) return this.enter();
    this.go('note');
    this.warn(warning);
  }

  /** Um aviso na nota aberta, sem recomeçar. */
  warn(text: string): void {
    this.failure.set(text);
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
    this.loadDenied.set(null);
    this.reading = this.api.issueData(this.target()).subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
        this.found.emit(data.item);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        const text = this.apiErrors.messageFor(err, 'Não foi possível abrir os dados da nota.');
        this.loadDenied.set(refusalMessage(err));
        if (this.loadDenied()) return;
        if (parseApiError(err).status === 404) {
          this.notify.warning(NOT_IN_INVOICES);
          this.lost.emit();
          return;
        }
        this.loadError.set(text);
      },
    });
  }

  protected go(step: NoteStep): void {
    if (this.holding()) return;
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
    const { noteNumber, issuedOn } = value;
    if (this.current()?.status === 'ISSUED') {
      this.save('corrected', this.api.correct(this.target(), noteNumber, issuedOn));
    } else {
      this.save('issued', this.api.markIssued(this.target(), noteNumber, issuedOn));
    }
  }

  protected saveSkip(value: SkipValue): void {
    this.save('skipped', this.api.markNotNeeded(this.target(), value.reasonCode, value.reasonText));
  }

  private save(
    kind: 'issued' | 'corrected' | 'skipped',
    call: Observable<RentalInvoiceMarkResult>,
  ): void {
    if (this.saving()) return;
    const item = this.current();
    if (!item || !this.manages()) {
      this.failure.set(ONLY_SEES);
      return;
    }
    this.failure.set(null);
    this.fieldErrors.set({});
    const write = { ref: this.target(), kind, item, opening: this.opening() };
    this.sent.set(this.writes.start(write, call));
  }

  private saved(kind: 'issued' | 'corrected' | 'skipped', result: RentalInvoiceMarkResult): void {
    if (kind === 'skipped') {
      this.close(true);
    } else if (kind === 'corrected') {
      this.notify.success(`Nota ${result.item?.mark?.noteNumber ?? ''} corrigida`);
      this.go('note');
    } else {
      this.dropData();
      this.result.set(result);
      this.step.set('done');
      this.focusPanel();
    }
  }

  private refused(problem: WriteProblem): void {
    if (problem.kind === 'gone') {
      this.notify.warning(problem.text);
      this.close(true);
      return;
    }
    if (problem.kind === 'changed') this.go('note');
    this.saveDenied.set(problem.kind === 'denied');
    this.fieldErrors.set(problem.fields);
    this.failure.set(problem.kind === 'field' ? null : problem.text);
  }

  protected copyFailed(): void {
    // Sem o valor no aviso: pode ser o CPF ou o endereço.
    this.notify.warning('Não foi possível copiar. Selecione o texto e copie.');
  }

  protected async copyAll(): Promise<void> {
    const opening = this.opening();
    const ok = await copyText(this.doc, copyAllText(this.fields()));
    if (opening !== this.opening() || !this.data()) return;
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
    if (this.holding() && !force) return;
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

import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type TemplateRef,
  computed,
  input,
  output,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { FormGroup } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

import { FormBoard, type FormNote, sentence } from '../../../components/core/form-board/form-board';
import { StepMark } from '../../../components/core/form-board/step-mark';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { UPLOAD_NOTE } from '../../../components/documents/upload-hold';
import type { DriverResponse, DriverStatus } from '../../../types/driver.types';
import { formatPhoneDisplay } from '../../../utils/phone-mask';
import { fullDate } from '../../../utils/owners-view';
import { DRIVER_STATUS_META } from '../../../utils/status-maps';
import { ADDRESS_KEYS, LICENSE_KEYS, missingToRent } from '../driver-block-rules';
import { DriverMoreData } from '../driver-first-mode';

/** Os campos do formulário, na ordem em que o painel os distribui. */
export interface DriverFormParts {
  readonly name: TemplateRef<unknown>;
  readonly docType: TemplateRef<unknown>;
  readonly docValue: TemplateRef<unknown>;
  readonly rg: TemplateRef<unknown>;
  readonly nationality: TemplateRef<unknown>;
  readonly marital: TemplateRef<unknown>;
  readonly phone: TemplateRef<unknown>;
  readonly email: TemplateRef<unknown>;
  readonly cnhNumber: TemplateRef<unknown>;
  readonly cnhCategory: TemplateRef<unknown>;
  readonly cnhExpiry: TemplateRef<unknown>;
  readonly cnhExpired: TemplateRef<unknown>;
  readonly address: TemplateRef<unknown>;
  readonly contacts: TemplateRef<unknown>;
  /** O cartão inteiro na edição, só os arquivos no cadastro. */
  readonly documents: TemplateRef<unknown>;
  readonly status: TemplateRef<unknown>;
  /** "Voltar para o aluguel depois de salvar". */
  readonly returnLine: TemplateRef<unknown>;
}

/** O que trava o salvar, com o nome que a tela dá a cada campo e na ordem dela. */
const BLOCKERS: readonly (readonly [path: string, label: string])[] = [
  ['name', 'nome completo'],
  ['document', 'número do documento'],
  ['rg', 'RG'],
  ['nationality', 'nacionalidade'],
  ['contact.phone', 'telefone'],
  ['contact.email', 'e-mail'],
  ['licenseNumber', 'número da CNH'],
  ['licenseCategory', 'categoria da CNH'],
  ['licenseExpiry', 'validade da CNH'],
  ['address.cep', 'CEP'],
  ['address.street', 'rua'],
  ['address.district', 'bairro'],
  ['address.city', 'cidade'],
  ['address.uf', 'UF'],
  ['thirdPartyContacts', 'contato de terceiros'],
];

/**
 * O cadastro e a edição do motorista no visual novo: os cartões na ordem do desenho, dentro do
 * `app-form-board`. Os campos são os MESMOS do visual de hoje, prontos em `parts`; aqui só se arruma
 * o lugar deles e se lê o formulário para dizer o que falta para salvar e para alugar.
 */
@Component({
  selector: 'app-driver-form-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DriverMoreData, FormBoard, KvList, NgTemplateOutlet, PageCard, StatusChip, StepMark],
  host: { class: 'block' },
  templateUrl: './driver-form-board.html',
})
export class DriverFormBoard {
  readonly parts = input.required<DriverFormParts>();
  readonly form = input.required<FormGroup>();
  /** A rota é a do cadastro. Continua valendo depois de salvar com um documento por enviar. */
  readonly creating = input(true);
  /** Já existe no servidor (a edição, ou o cadastro que só tem documento por enviar). */
  readonly saved = input(false);
  /** O motorista como o servidor o devolveu, na edição. */
  readonly stored = input<DriverResponse | null>(null);
  /** 1º motorista (`?ativacao=1`): "Pular por enquanto" no lugar de "Cancelar". */
  readonly first = input(false);
  /** Do 1º motorista só o obrigatório e a CNH, até "Preencher agora". */
  readonly compact = input(false);
  readonly cnhExpired = input(false);
  /** O bloco que o aluguel pediu para completar; `top` = veio do aluguel sem dizer qual. */
  readonly returnTo = input<'top' | 'cnh' | 'endereco' | null>(null);
  /** Quantos documentos foram escolhidos, de quantos tipos. */
  readonly files = input<{ readonly done: number; readonly total: number }>({ done: 0, total: 0 });
  readonly saving = input(false);
  /** Um documento subindo segura o salvar, porque sair da tela o interrompe. */
  readonly uploading = input(false);

  readonly save = output<void>();
  readonly cancelled = output<void>();
  readonly moreOpened = output<void>();

  /** Conta de novo a cada tecla: controles não são signals. */
  private readonly version = toSignal(
    toObservable(this.form).pipe(
      switchMap((form) => form.events.pipe(startWith(null))),
      map(() => ({})),
    ),
    { initialValue: {} },
  );

  private text(path: string): string {
    this.version();
    return String(this.form().get(path)?.value ?? '').trim();
  }

  private ok(...paths: string[]): boolean {
    this.version();
    return paths.every((path) => !this.form().get(path)?.invalid);
  }

  protected readonly cnh = computed(() => {
    const filled = LICENSE_KEYS.every((key) => this.text(key));
    if (this.cnhExpired()) return { done: false, tone: 'red' as const, label: 'Vencida' };
    if (filled && this.ok(...LICENSE_KEYS)) return { done: true, tone: null, label: '' };
    return { done: false, tone: 'amber' as const, label: 'Pendente' };
  });

  protected readonly steps = computed(() => [
    this.ok('name', 'document', 'rg', 'nationality'),
    this.ok('contact'),
    this.cnh().done,
  ]);
  /** Na edição e no 1º motorista (o caminho já tem a barra dele) não há barra de etapas. */
  protected readonly progress = computed(() => (this.creating() && !this.first() ? this.steps() : []));

  protected readonly missing = computed(() =>
    BLOCKERS.filter(([path]) => !this.ok(path)).map(([, label]) => label),
  );

  /** O que o aluguel pede do motorista e ainda não está aqui; a regra é do servidor. */
  protected readonly notes = computed<FormNote[]>(() => {
    const items = missingToRent({
      // Vazio só é possível quando o gravado não vale; obrigatório, ele já está em "Falta para salvar".
      document: !this.ok('document') || !!this.text('document.value'),
      license: this.cnh().done,
      licenseExpired: this.cnhExpired(),
      rg: !!this.text('rg'),
      address: ADDRESS_KEYS.every((key) => this.text(`address.${key}`)),
    });
    const missing = items.length ? [{ label: 'Falta para alugar', text: sentence(items) }] : [];
    return this.uploading() ? [UPLOAD_NOTE, ...missing] : missing;
  });

  protected readonly name = computed(() => this.text('name'));
  protected readonly phone = computed(() => formatPhoneDisplay(this.text('contact.phone')));
  protected readonly status = computed(
    () => DRIVER_STATUS_META[this.text('status') as DriverStatus]?.label ?? '',
  );
  protected readonly expiry = computed(() => fullDate(this.text('licenseExpiry')));
  protected readonly since = computed(() => fullDate(this.stored()?.createdDate ?? null));

  protected readonly ready = computed<FormNote>(() => {
    if (this.uploading()) return UPLOAD_NOTE;
    return this.creating()
      ? { label: 'Novo motorista', text: this.name() }
      : { label: 'Motorista', text: this.name().split(/\s+/)[0] };
  });
}

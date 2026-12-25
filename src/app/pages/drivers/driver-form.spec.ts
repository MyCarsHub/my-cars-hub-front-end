import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { of, EMPTY, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { Router } from '@angular/router';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverForm } from './driver-form';
import { DriverService } from '../../services/driver.service';
import { CepService } from '../../services/cep.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import type {
  CreateDriverRequest,
  DriverDocument,
  DriverDocumentKind,
  DriverResponse,
  UpdateDriverRequest,
} from '../../types/driver.types';
import { PHONES, acceptsPaste } from '../../utils/phone-cases.testing';
import { openSaved, savedMoment } from '../../components/core/result-sheet/saved-moment.testing';

/**
 * Covers the RG mask behavior:
 *  - typing 9 digits produces "XX.XXX.XXX-X" in the display signal;
 *  - the form control holds ONLY digits;
 *  - loading an existing driver with digits-only RG re-formats for display.
 */
describe.each(LOOKS)('DriverForm — RG mask ($look)', ({ next }) => {
  function configure(driver: DriverResponse | null): {
    createSpy: ReturnType<typeof vi.fn>;
    updateSpy: ReturnType<typeof vi.fn>;
  } {
    const createSpy = vi.fn().mockReturnValue(EMPTY);
    const updateSpy = vi.fn().mockReturnValue(EMPTY);
    const getOne = vi.fn().mockReturnValue(driver ? of(driver) : EMPTY);

    const activatedRoute = {
      snapshot: { paramMap: { get: (key: string) => (key === 'id' && driver ? driver.id : null) } },
    };

    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: DriverService, useValue: { getOne, create: createSpy, update: updateSpy, listDocuments: () => of([]) } },
        { provide: CepService, useValue: { lookup: vi.fn().mockReturnValue(of(null)) } },
      ],
    });

    return { createSpy, updateSpy };
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('formats display as XX.XXX.XXX-X while form control keeps only digits', () => {
    configure(null);
    const fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      onRgInput: (e: Event) => void;
      rgDisplay: () => string;
      form: { get: (path: string) => { value: string } | null };
    };

    const input = document.createElement('input');
    input.value = '123456789';
    const evt = { target: input } as unknown as Event;
    component.onRgInput(evt);

    expect(component.rgDisplay()).toBe('12.345.678-9');
    expect(component.form.get('rg')?.value).toBe('123456789');
  });

  it('strips non-digits from pasted input and truncates at 15 (masked up to 10)', () => {
    configure(null);
    const fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      onRgInput: (e: Event) => void;
      rgDisplay: () => string;
      form: { get: (path: string) => { value: string } | null };
    };

    const input = document.createElement('input');
    input.value = '12.345.678-9AB99';
    component.onRgInput({ target: input } as unknown as Event);

    expect(component.form.get('rg')?.value).toBe('12345678999');
    expect(component.rgDisplay()).toBe('12345678999');

    input.value = '12.345.678-99';
    component.onRgInput({ target: input } as unknown as Event);
    expect(component.rgDisplay()).toBe('12.345.678-99');

    input.value = '1234567890123456789';
    component.onRgInput({ target: input } as unknown as Event);
    expect(component.form.get('rg')?.value).toBe('123456789012345');
  });

  it('formats display when loading an existing driver whose rg is digits-only', () => {
    const driver: DriverResponse = {
      id: 'drv-1',
      createdDate: '2025-01-01T00:00:00Z',
      modifyDate: null,
      companyId: 'co-1',
      userId: null,
      name: 'Fulano',
      rg: '123456789',
      document: { type: 'CPF', value: '52998224725' },
      address: {
        street: 'Rua A', number: '10', complement: null,
        district: 'Centro', cep: '01001000', city: 'SP', uf: 'SP',
      },
      contact: { email: 'a@b.com', phone: '11987654321' },
      licenseNumber: 'ABC12345678',
      licenseCategory: 'B',
      licenseExpiry: '2030-01-01',
      status: 'AVAILABLE',
      isAppDriver: false,
      thirdPartyContacts: [],
    };
    configure(driver);

    const fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      rgDisplay: () => string;
      form: { get: (path: string) => { value: string } | null };
    };

    expect(component.rgDisplay()).toBe('12.345.678-9');
    expect(component.form.get('rg')?.value).toBe('123456789');
  });
});

/**
 * FEAT-0054 — anexos no CADASTRO do motorista, como elo filho do submit
 * (espelho de `vehicle-form.saveChildren()`):
 *  - os arquivos escolhidos sobem UM POR CHAMADA depois do POST /drivers;
 *  - falha de um anexo NÃO navega, avisa que o motorista JÁ foi salvo e
 *    promove `editingId` — o segundo submit faz PUT do MESMO motorista,
 *    nunca um segundo POST, e reenvia SÓ o que não subiu;
 *  - o bloco é decidido pela ROTA: some na edição, sobrevive à promoção.
 */
describe.each(LOOKS)('DriverForm — anexos no cadastro (FEAT-0054) ($look)', ({ next }) => {
  const savedDriver = { id: 'drv-9' } as DriverResponse;
  const uploadedDoc = { id: 'doc-1' } as DriverDocument;

  let create: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let uploadDocument: ReturnType<typeof vi.fn>;
  let success: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;
  let fixture: ReturnType<typeof TestBed.createComponent<DriverForm>>;

  interface Access {
    submit: () => void;
    error: () => string | null;
    saving: () => boolean;
    canAttachDocuments: boolean;
    isEdit: () => boolean;
    pendingFiles: () => ReadonlyArray<{ file: File; sent: boolean }>;
    form: {
      patchValue: (v: unknown) => void;
      get: (path: string) => { disabled: boolean } | null;
    };
  }

  function component(): Access {
    return fixture.componentInstance as unknown as Access;
  }

  function configure(routeId: string | null = null): void {
    TestBed.resetTestingModule();
    create = vi.fn().mockReturnValue(of(savedDriver));
    update = vi.fn().mockReturnValue(of(savedDriver));
    uploadDocument = vi.fn().mockReturnValue(of(uploadedDoc));
    success = vi.fn();

    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => routeId } } } },
        {
          provide: DriverService,
          useValue: { getOne: vi.fn().mockReturnValue(EMPTY), create, update, uploadDocument },
        },
        { provide: CepService, useValue: { lookup: vi.fn().mockReturnValue(of(null)) } },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success },
        },
      ],
    });

    navigate = vi.fn().mockResolvedValue(true);
    TestBed.inject(Router).navigate = navigate as unknown as Router['navigate'];

    fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
  }

  function fillValidForm(): void {
    component().form.patchValue({
      name: 'João da Silva',
      rg: '123456789',
      document: { type: 'CPF', value: '52998224725' },
      contact: { email: 'joao@empresa.com', phone: '11987654321' },
      address: { cep: '01001-000', street: 'Rua A', district: 'Centro', city: 'São Paulo', uf: 'SP' },
      licenseNumber: 'ABC12345678',
      licenseCategory: 'B',
      licenseExpiry: '2030-01-01',
      status: 'AVAILABLE',
    });
  }

  /**
   * O gesto completo do usuário no bloco COMPARTILHADO (FIX-0231): toca no
   * slot do tipo e escolhe o arquivo — duas interações de DOM de verdade. O
   * antigo atalho por método do form deixou de existir com a extração; o
   * caminho DOM prova o fio inteiro form → bloco → form.
   */
  function pick(kind: DriverDocumentKind, file: File): void {
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const slot = host.querySelector<HTMLButtonElement>(`[data-doc-slot="${kind}"] button`);
    if (!slot) throw new Error(`slot ${kind} não está na tela`);
    slot.click();
    fixture.detectChanges();
    const input = host.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('o seletor de arquivos não está na tela');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function submit(): void {
    component().submit();
    fixture.detectChanges();
  }

  beforeEach(() => {
    configure();
  });

  it('envia cada anexo pendente depois do POST e navega para o detalhe', () => {
    const cnh = new File(['a'], 'cnh-frente.jpg', { type: 'image/jpeg' });
    const proof = new File(['b'], 'conta-luz.pdf', { type: 'application/pdf' });
    pick('CNH', cnh);
    pick('ADDRESS_PROOF', proof);
    fillValidForm();

    submit();

    expect(create).toHaveBeenCalledTimes(1);
    expect(uploadDocument).toHaveBeenCalledTimes(2);
    expect(uploadDocument).toHaveBeenNthCalledWith(1, 'drv-9', 'CNH', cnh);
    expect(uploadDocument).toHaveBeenNthCalledWith(2, 'drv-9', 'ADDRESS_PROOF', proof);
    // Um único toast cobrindo motorista + anexos, nunca dois seguidos. No visual novo quem diz é a cena.
    expect(success.mock.calls).toEqual(next ? [] : [['Motorista salvo e documentos enviados.']]);
    if (next) expect(savedMoment()!.textContent).toContain('Documentos enviados');
    openSaved(next);
    expect(navigate).toHaveBeenCalledWith(['/motoristas', 'drv-9'], { state: { onboardingNextStep: true } });
  });

  it('sem anexos, o fluxo antigo fica intacto: POST e navegação, nenhum upload', () => {
    fillValidForm();
    submit();

    expect(create).toHaveBeenCalledTimes(1);
    expect(uploadDocument).not.toHaveBeenCalled();
    openSaved(next);
    expect(navigate).toHaveBeenCalledWith(['/motoristas', 'drv-9'], { state: { onboardingNextStep: true } });
  });

  it('falha de um anexo: motorista salvo é anunciado, sem navegar; o retry faz PUT (nunca 2º POST) e sobe só o que faltou', () => {
    const cnh = new File(['a'], 'cnh-frente.jpg', { type: 'image/jpeg' });
    const proof = new File(['b'], 'conta-luz.pdf', { type: 'application/pdf' });
    pick('CNH', cnh);
    pick('ADDRESS_PROOF', proof);
    fillValidForm();

    uploadDocument
      .mockReturnValueOnce(of(uploadedDoc))
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Falha no upload.' } })),
      );
    submit();

    // O POST passou e o segundo upload falhou: nada de navegação, banner com o aviso.
    expect(create).toHaveBeenCalledTimes(1);
    expect(uploadDocument).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    expect(component().saving()).toBe(false);
    expect(component().error()).toContain('O motorista foi salvo');
    // `editingId` promovido: o form virou edição do MESMO motorista.
    expect(component().isEdit()).toBe(true);
    // A promoção também trava o CPF/CNPJ: o retry faz PUT, que NÃO carrega
    // `document` — editável, uma alteração do usuário seria descartada em silêncio.
    expect(component().form.get('document')?.disabled).toBe(true);
    // O bloco de anexos não pode sumir com a promoção — é ele que carrega o retry.
    expect(component().canAttachDocuments).toBe(true);
    expect(fixture.nativeElement.querySelector('input[type="file"]')).not.toBeNull();

    uploadDocument.mockClear();
    uploadDocument.mockReturnValue(of(uploadedDoc));
    submit();

    // Segundo submit: PUT do mesmo motorista, nunca um segundo POST…
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toBe('drv-9');
    // …e o reenvio sobe APENAS o anexo que tinha faltado.
    expect(uploadDocument).toHaveBeenCalledTimes(1);
    expect(uploadDocument).toHaveBeenCalledWith('drv-9', 'ADDRESS_PROOF', proof);
    openSaved(next);
    expect(navigate).toHaveBeenCalledWith(['/motoristas', 'drv-9'], { state: { onboardingNextStep: true } });
  });

  it('recusa arquivo de tipo não permitido e acima de 10MB antes de qualquer envio', () => {
    pick('CNH', new File(['x'], 'virus.exe', { type: 'application/x-msdownload' }));
    expect(component().pendingFiles()).toHaveLength(0);
    expect(component().error()).toContain('Formato não suportado');

    const big = new File(['x'], 'cnh.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    pick('CNH', big);
    expect(component().pendingFiles()).toHaveLength(0);
    expect(component().error()).toContain('limite é 10 MB');
  });

  /**
   * FIX-0226 — UM arquivo por tipo: escolher de novo SUBSTITUI o pendente,
   * nunca acrescenta uma segunda linha. A CNH é um arquivo só (frente e verso
   * juntos), então "escolhi o errado" se resolve com um gesto, sem remover.
   */
  it('substitui o pendente ao escolher outro arquivo do mesmo tipo — nunca acrescenta', () => {
    const primeira = new File(['a'], 'cnh-tentativa.jpg', { type: 'image/jpeg' });
    const segunda = new File(['b'], 'cnh-final.jpg', { type: 'image/jpeg' });
    pick('CNH', primeira);
    pick('CNH', segunda);

    expect(component().pendingFiles()).toHaveLength(1);
    expect(component().pendingFiles()[0].file).toBe(segunda);
    expect(component().error()).toBeNull();

    // Outro tipo tem o próprio slot: a regra é POR TIPO, não global.
    pick('ADDRESS_PROOF', new File(['c'], 'conta-luz.pdf', { type: 'application/pdf' }));
    expect(component().pendingFiles()).toHaveLength(2);
  });

  /**
   * Depois da falha parcial o arquivo que JÁ subiu pertence ao motorista: o
   * slot dele tranca (nada de substituir — viraria um segundo anexo do mesmo
   * tipo no servidor). O que ainda não subiu continua substituível.
   */
  it('não substitui um arquivo já enviado; o pendente que faltou continua substituível', () => {
    const cnh = new File(['a'], 'cnh-frente.jpg', { type: 'image/jpeg' });
    const proof = new File(['b'], 'conta-luz.pdf', { type: 'application/pdf' });
    pick('CNH', cnh);
    pick('ADDRESS_PROOF', proof);
    fillValidForm();

    uploadDocument
      .mockReturnValueOnce(of(uploadedDoc))
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'Falha.' } })),
      );
    submit();

    // CNH subiu (`sent`); tentar trocar não muda nada.
    pick('CNH', new File(['z'], 'cnh-outra.jpg', { type: 'image/jpeg' }));
    expect(component().pendingFiles()).toHaveLength(2);
    expect(component().pendingFiles()[0].sent).toBe(true);
    expect(component().pendingFiles()[0].file).toBe(cnh);

    // O comprovante que faltou não subiu: substituir continua valendo.
    const nova = new File(['n'], 'conta-agua.pdf', { type: 'application/pdf' });
    pick('ADDRESS_PROOF', nova);
    expect(component().pendingFiles()).toHaveLength(2);
    expect(component().pendingFiles()[1].file).toBe(nova);
  });

  it('na rota de edição o bloco de anexos não existe', () => {
    configure('drv-1');
    expect(component().canAttachDocuments).toBe(false);
    expect(fixture.nativeElement.querySelector('input[type="file"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Documentos (opcional)');
    fillValidForm();
    submit();
    expect(update).toHaveBeenCalledTimes(1);
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  // ------------------- título, posição e textos do bloco (FIX-0226/0228)

  /** Texto renderizado com o whitespace do template normalizado. */
  function pageText(): string {
    return ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  /** FIX-0228: "Documentos (opcional)" (como no vehicle-form) e ANTES do Status. */
  it('no cadastro o card chama "Documentos (opcional)" e vem antes do Status', () => {
    const text = pageText();
    const docs = text.indexOf(next ? 'Documentos' : 'Documentos (opcional)');
    const status = text.indexOf(next ? 'Situação' : 'Status');
    expect(docs).toBeGreaterThan(-1);
    expect(status).toBeGreaterThan(-1);
    expect(docs).toBeLessThan(status);
  });

  /** FIX-0226: descrição com o texto EXATO da regra de um arquivo por tipo. */
  it('descreve o bloco com o texto exato', () => {
    expect(pageText()).toContain(
      next
        ? 'JPG, PNG ou PDF, até 10 MB cada'
        : 'Toque em um tipo para anexar os documentos do motorista. ' +
            'São aceitos PDF, JPG ou PNG até 10 MB cada.',
    );
  });

  it('a dica da CNH diz exatamente "Frente e verso."', () => {
    expect(pageText()).toContain('Frente e verso.');
    expect(pageText()).not.toContain('dois arquivos');
  });

  /** O slot preenchido troca a afordância: "Anexar" vira "Substituir". */
  it('mostra "Substituir" no slot que já tem arquivo pendente', () => {
    expect(pageText()).not.toContain('Substituir');

    pick('CNH', new File(['a'], 'cnh.jpg', { type: 'image/jpeg' }));
    fixture.detectChanges();

    if (next) {
      expect((fixture.nativeElement as HTMLElement).querySelector('[aria-label^="Substituir CNH"]')).not.toBeNull();
      return;
    }
    expect(pageText()).toContain('Substituir');
    // Os slots ainda vazios continuam com "Anexar".
    expect(pageText()).toContain('Anexar');
  });
});

/**
 * FEAT-0067 — contatos de terceiros no CADASTRO, DENTRO do POST /drivers
 * (nunca uma chamada separada):
 *  - até 3 blocos {nome, telefone}; o botão "+ Adicionar contato" desabilita no 3º;
 *  - cada bloco é individualmente removível; a ordem dos blocos É a ordem do payload;
 *  - telefone com a MESMA validação do telefone principal (10-11 dígitos, só números);
 *  - bloco meio-preenchido invalida o submit como qualquer outro campo;
 *  - a seção não existe na rota de edição (o PUT não carrega contatos).
 *
 * Interações pelo DOM real: cliques nos botões e `input` nos campos.
 */
describe.each(LOOKS)('DriverForm — contatos de terceiros (FEAT-0067) ($look)', ({ next }) => {
  const savedDriver = { id: 'drv-9' } as DriverResponse;

  /**
   * Motorista COMPLETO para a rota de edição. `getOne → EMPTY` deixaria
   * `loading()` preso em `true` e a tela no "Carregando…" — e aí os testes da
   * edição passariam VAZIOS. O primeiro contato é LEGADO (sem parentesco, gravado
   * antes do campo existir); o segundo já tem parentesco.
   */
  const editDriver: DriverResponse = {
    id: 'drv-1',
    createdDate: '2025-01-01T00:00:00Z',
    modifyDate: null,
    companyId: 'co-1',
    userId: null,
    name: 'Fulano',
    rg: '123456789',
    document: { type: 'CPF', value: '52998224725' },
    address: {
      street: 'Rua A', number: '10', complement: null,
      district: 'Centro', cep: '01001000', city: 'SP', uf: 'SP',
    },
    contact: { email: 'a@b.com', phone: '11987654321' },
    licenseNumber: 'ABC12345678',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
    isAppDriver: false,
    thirdPartyContacts: [
      { id: 'ct-1', fullName: 'Maria da Silva', phone: '11987654321' },
      { id: 'ct-2', fullName: 'José Souza', phone: '1132654321', relationship: 'BROTHER' },
    ],
  };

  let create: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;
  let fixture: ReturnType<typeof TestBed.createComponent<DriverForm>>;

  function configure(routeId: string | null = null, loaded: DriverResponse = editDriver): void {
    TestBed.resetTestingModule();
    create = vi.fn().mockReturnValue(of(savedDriver));
    update = vi.fn().mockReturnValue(of(savedDriver));

    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => routeId } } } },
        {
          provide: DriverService,
          useValue: {
            // Na rota de edição o getOne EMITE — ver o comentário de `editDriver`.
            getOne: vi.fn().mockReturnValue(routeId ? of(loaded) : EMPTY),
            listDocuments: vi.fn().mockReturnValue(of([])),
            create,
            update,
            uploadDocument: vi.fn().mockReturnValue(EMPTY),
          },
        },
        { provide: CepService, useValue: { lookup: vi.fn().mockReturnValue(of(null)) } },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    });

    navigate = vi.fn().mockResolvedValue(true);
    TestBed.inject(Router).navigate = navigate as unknown as Router['navigate'];

    fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function addButton(): HTMLButtonElement {
    const btn = Array.from(el().querySelectorAll('button')).find((b) =>
      `${b.textContent} ${b.getAttribute('aria-label')}`.includes('Adicionar contato'),
    );
    if (!btn) throw new Error('o botão "+ Adicionar contato" não está na tela');
    return btn;
  }

  function blocks(): HTMLElement[] {
    return Array.from(el().querySelectorAll<HTMLElement>('[data-contact-block]'));
  }

  function nameInput(i: number): HTMLInputElement {
    const input = el().querySelector<HTMLInputElement>(`#motorista-contato-terceiro-nome-${i}`);
    if (!input) throw new Error(`campo de nome do contato ${i} não está na tela`);
    return input;
  }

  function phoneInput(i: number): HTMLInputElement {
    const input = el().querySelector<HTMLInputElement>(
      `#motorista-contato-terceiro-telefone-${i}`,
    );
    if (!input) throw new Error(`campo de telefone do contato ${i} não está na tela`);
    return input;
  }

  function relationshipSelect(i: number): HTMLSelectElement {
    const select = el().querySelector<HTMLSelectElement>(
      `#motorista-contato-terceiro-parentesco-${i}`,
    );
    if (!select) throw new Error(`select de parentesco do contato ${i} não está na tela`);
    return select;
  }

  function choose(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function typeInto(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function addContact(): void {
    addButton().click();
    fixture.detectChanges();
  }

  function fillValidForm(): void {
    (
      fixture.componentInstance as unknown as { form: { patchValue: (v: unknown) => void } }
    ).form.patchValue({
      name: 'João da Silva',
      rg: '123456789',
      document: { type: 'CPF', value: '52998224725' },
      contact: { email: 'joao@empresa.com', phone: '11987654321' },
      address: { cep: '01001-000', street: 'Rua A', district: 'Centro', city: 'São Paulo', uf: 'SP' },
      licenseNumber: 'ABC12345678',
      licenseCategory: 'B',
      licenseExpiry: '2030-01-01',
      status: 'AVAILABLE',
    });
  }

  function submit(): void {
    (fixture.componentInstance as unknown as { submit: () => void }).submit();
    fixture.detectChanges();
  }

  /** Alteração fora dos contatos (nome do motorista). */
  function renameDriver(name: string): void {
    (
      fixture.componentInstance as unknown as {
        form: { controls: { name: { setValue: (v: string) => void } } };
      }
    ).form.controls.name.setValue(name);
    fixture.detectChanges();
  }

  beforeEach(() => {
    configure();
  });

  it('adiciona até 3 blocos e desabilita o botão no teto', () => {
    expect(blocks()).toHaveLength(0);

    addContact();
    addContact();
    expect(blocks()).toHaveLength(2);
    expect(addButton().disabled).toBe(false);

    addContact();
    expect(blocks()).toHaveLength(3);
    expect(el().textContent).toContain('Limite de 3 contatos atingido');
    if (next) {
      expect(() => addButton()).toThrow();
      return;
    }
    expect(addButton().disabled).toBe(true);

    // O clique no botão desabilitado não passa do teto (guarda dupla no método).
    addButton().click();
    fixture.detectChanges();
    expect(blocks()).toHaveLength(3);
  });

  it('remove um bloco específico, preservando os demais, e reabilita o botão', () => {
    addContact();
    addContact();
    addContact();
    typeInto(nameInput(0), 'Primeiro Contato');
    typeInto(nameInput(1), 'Segundo Contato');
    typeInto(nameInput(2), 'Terceiro Contato');
    if (next) expect(() => addButton()).toThrow();
    else expect(addButton().disabled).toBe(true);

    blocks()[1]
      .querySelector<HTMLButtonElement>('button[aria-label="Remover contato 2"]')
      ?.click();
    fixture.detectChanges();

    expect(blocks()).toHaveLength(2);
    expect(nameInput(0).value).toBe('Primeiro Contato');
    expect(nameInput(1).value).toBe('Terceiro Contato');
    expect(addButton().disabled).toBe(false);
  });

  it('envia thirdPartyContacts DENTRO do POST, na ordem dos blocos e sem máscara', () => {
    fillValidForm();
    addContact();
    addContact();
    typeInto(nameInput(0), '  Maria da Silva  ');
    typeInto(phoneInput(0), '(11) 98765-4321');
    typeInto(nameInput(1), 'José Souza');
    typeInto(phoneInput(1), '1132654321');
    choose(relationshipSelect(0), 'MOTHER');
    choose(relationshipSelect(1), 'MALE_FRIEND');

    submit();

    expect(create).toHaveBeenCalledTimes(1);
    const payload = create.mock.calls[0][0] as CreateDriverRequest;
    expect(payload.thirdPartyContacts).toEqual([
      { fullName: 'Maria da Silva', phone: '11987654321', relationship: 'MOTHER' },
      { fullName: 'José Souza', phone: '1132654321', relationship: 'MALE_FRIEND' },
    ]);
    openSaved(next);
    expect(navigate).toHaveBeenCalledWith(['/motoristas', 'drv-9'], { state: { onboardingNextStep: true } });
  });

  it('o grau de parentesco é obrigatório no contato novo e lista os 15 graus do dono', () => {
    fillValidForm();
    addContact();
    typeInto(nameInput(0), 'Maria da Silva');
    typeInto(phoneInput(0), '11987654321');

    submit();

    expect(create).not.toHaveBeenCalled();
    const labels = Array.from(relationshipSelect(0).options)
      .filter((o) => o.value !== '')
      .map((o) => o.textContent?.trim());
    expect(labels).toEqual([
      'Pai', 'Mãe', 'Filho', 'Filha', 'Avô', 'Avó', 'Irmão', 'Irmã',
      'Primo', 'Prima', 'Tia', 'Tio', 'Amigo', 'Amiga', 'Outro',
    ]);
  });

  it('sem contatos, o POST leva a lista vazia (nunca null)', () => {
    fillValidForm();
    submit();

    expect(create).toHaveBeenCalledTimes(1);
    const payload = create.mock.calls[0][0] as CreateDriverRequest;
    expect(payload.thirdPartyContacts).toEqual([]);
  });

  it('bloco meio-preenchido invalida o submit como qualquer outro campo', () => {
    fillValidForm();
    addContact();
    typeInto(nameInput(0), 'Maria da Silva'); // telefone fica vazio

    submit();

    expect(create).not.toHaveBeenCalled();
    expect(el().textContent).toContain('Verifique os campos destacados');
  });

  it('o telefone do contato guarda só dígitos e mostra a mesma máscara do principal', () => {
    addContact();
    typeInto(phoneInput(0), '(11) 9x876-5a43z21');

    expect(phoneInput(0).value).toBe('(11) 98765-4321');
  });

  describe('na edição', () => {
    function updatePayload(): UpdateDriverRequest {
      expect(update).toHaveBeenCalledTimes(1);
      return update.mock.calls[0][1] as UpdateDriverRequest;
    }

    beforeEach(() => {
      configure('drv-1');
      // O form de edição RENDERIZOU de verdade — não está preso no "Carregando…".
      expect(el().textContent).toContain('Editar motorista');
    });

    it('carrega os contatos gravados em blocos editáveis, na ordem do servidor', () => {
      expect(el().textContent).toContain('Contatos de terceiros');
      expect(blocks()).toHaveLength(2);
      expect(nameInput(0).value).toBe('Maria da Silva');
      expect(phoneInput(0).value).toBe('(11) 98765-4321');
      expect(relationshipSelect(0).value).toBe('');
      expect(nameInput(1).value).toBe('José Souza');
      expect(phoneInput(1).value).toBe('(11) 3265-4321');
      expect(relationshipSelect(1).value).toBe('BROTHER');

      expect(nameInput(0).disabled).toBe(false);
      expect(phoneInput(0).disabled).toBe(false);
      expect(relationshipSelect(0).disabled).toBe(false);
      expect(addButton().disabled).toBe(false);
      const remove = blocks()[0].querySelector<HTMLButtonElement>(
        'button[aria-label="Remover contato 1"]',
      );
      expect(remove?.disabled).toBe(false);
    });

    it('salvar sem mexer nos contatos deixa `thirdPartyContacts` FORA do PUT (o servidor mantém)', () => {
      renameDriver('Fulano de Tal');
      submit();

      expect(updatePayload().name).toBe('Fulano de Tal');
      expect('thirdPartyContacts' in updatePayload()).toBe(false);
    });

    it('mexer só no parentesco já conta como mudança: a lista inteira vai no PUT', () => {
      choose(relationshipSelect(0), 'MOTHER');
      submit();

      expect(updatePayload().thirdPartyContacts).toEqual([
        { fullName: 'Maria da Silva', phone: '11987654321', relationship: 'MOTHER' },
        { fullName: 'José Souza', phone: '1132654321', relationship: 'BROTHER' },
      ]);
    });

    it('contato legado EDITADO passa a exigir o parentesco, como o contato novo', () => {
      typeInto(nameInput(0), 'Maria da Silva Santos');
      submit();
      expect(update).not.toHaveBeenCalled();

      choose(relationshipSelect(0), 'MOTHER');
      submit();
      expect(updatePayload().thirdPartyContacts?.[0]).toEqual({
        fullName: 'Maria da Silva Santos',
        phone: '11987654321',
        relationship: 'MOTHER',
      });
    });

    it('a marca de obrigatório do parentesco segue a validação: legado só ganha ao ser editado', () => {
      const marked = (i: number) => relationshipSelect(i).getAttribute('aria-required') === 'true';
      // Legado intocado salva sem parentesco: nada de `*` prometendo o que o form não cobra.
      expect(marked(0)).toBe(false);
      expect(marked(1)).toBe(true);

      typeInto(nameInput(0), 'Maria da Silva Santos');
      expect(marked(0)).toBe(true);
    });

    it('adiciona, edita e remove: o PUT leva o conjunto final, na ordem dos blocos', () => {
      blocks()[0]
        .querySelector<HTMLButtonElement>('button[aria-label="Remover contato 1"]')
        ?.click();
      fixture.detectChanges();
      typeInto(phoneInput(0), '(11) 99999-0000');
      addContact();
      typeInto(nameInput(1), 'Ana Lima');
      typeInto(phoneInput(1), '21988887777');
      choose(relationshipSelect(1), 'FEMALE_FRIEND');

      submit();

      expect(updatePayload().thirdPartyContacts).toEqual([
        { fullName: 'José Souza', phone: '11999990000', relationship: 'BROTHER' },
        { fullName: 'Ana Lima', phone: '21988887777', relationship: 'FEMALE_FRIEND' },
      ]);
    });

    it('remover todos manda a lista vazia (apaga o conjunto), nunca omite', () => {
      for (const label of ['Remover contato 2', 'Remover contato 1']) {
        el().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click();
        fixture.detectChanges();
      }
      expect(blocks()).toHaveLength(0);

      submit();

      expect(updatePayload().thirdPartyContacts).toEqual([]);
    });

    it('o CPF/CNPJ continua travado na edição', () => {
      const component = fixture.componentInstance as unknown as {
        form: { get: (k: string) => { disabled: boolean } | null };
      };
      expect(component.form.get('document')?.disabled).toBe(true);
    });
  });

  /**
   * Telefone gravado fora da regra de hoje (com DDI = 13 dígitos, ou curto demais). A tela
   * nunca corta nem reformata o que está gravado, e só valida o contato que o usuário tocou.
   */
  describe('na edição, telefone gravado fora da regra de hoje', () => {
    const DDI_PHONE = '+55 (11) 98765-4321';

    function withContacts(contacts: DriverResponse['thirdPartyContacts']): DriverResponse {
      return { ...editDriver, thirdPartyContacts: contacts };
    }

    it('mostra o telefone com DDI sem o código do país e salvar outra coisa não manda os contatos', () => {
      configure('drv-1', withContacts([{ id: 'ct-1', fullName: 'Carlos', phone: DDI_PHONE, relationship: 'UNCLE' }]));

      expect(phoneInput(0).value).toBe('(11) 98765-4321');
      renameDriver('Fulano de Tal');
      submit();

      expect(update).toHaveBeenCalledTimes(1);
      const payload = update.mock.calls[0][1] as UpdateDriverRequest;
      expect('thirdPartyContacts' in payload).toBe(false);
    });

    it('editar outro campo do contato reenvia o telefone com DDI SEM corte', () => {
      configure('drv-1', withContacts([{ id: 'ct-1', fullName: 'Carlos', phone: DDI_PHONE, relationship: 'UNCLE' }]));

      typeInto(nameInput(0), 'Carlos Pereira');
      submit();

      expect(update).toHaveBeenCalledTimes(1);
      expect((update.mock.calls[0][1] as UpdateDriverRequest).thirdPartyContacts).toEqual([
        { fullName: 'Carlos Pereira', phone: DDI_PHONE, relationship: 'UNCLE' },
      ]);
    });

    it('mexer no telefone com DDI cobra a regra: 13 dígitos viram erro, nunca um número cortado', () => {
      configure('drv-1', withContacts([{ id: 'ct-1', fullName: 'Carlos', phone: DDI_PHONE, relationship: 'UNCLE' }]));

      typeInto(phoneInput(0), '+55 (11) 98765-43210');
      expect(phoneInput(0).value).toBe('55119876543210');
      submit();

      expect(update).not.toHaveBeenCalled();
      expect(el().querySelector('#motorista-contato-terceiro-telefone-0-error')).not.toBeNull();
    });

    it.each(PHONES)('contato com +55 trocado por %s mostra %s e salva %s', (typed, shown, digits) => {
      configure('drv-1', withContacts([{ id: 'ct-1', fullName: 'Carlos', phone: DDI_PHONE, relationship: 'UNCLE' }]));
      expect(acceptsPaste(phoneInput(0))).toBe(true);
      typeInto(phoneInput(0), typed);
      expect(phoneInput(0).value).toBe(shown);
      submit();
      expect((update.mock.calls[0][1] as UpdateDriverRequest).thirdPartyContacts?.[0].phone).toBe(digits);
    });

    it('contato de outro país: aparece inteiro e mexer nele cobra a regra', () => {
      configure('drv-1', withContacts([{ id: 'ct-1', fullName: 'Carlos', phone: '+1 415 555 0100', relationship: 'UNCLE' }]));
      expect(phoneInput(0).value).toBe('+1 415 555 0100');
      typeInto(phoneInput(0), '+1 415 555 0101');
      submit();
      expect(update).not.toHaveBeenCalled();
    });

    it('telefone curto gravado não trava salvar outra alteração', () => {
      configure('drv-1', withContacts([{ id: 'ct-1', fullName: 'Carlos', phone: '98765432', relationship: 'UNCLE' }]));

      expect(phoneInput(0).value).toBe('98765432');
      renameDriver('Fulano de Tal');
      submit();

      expect(update).toHaveBeenCalledTimes(1);
      expect('thirdPartyContacts' in (update.mock.calls[0][1] as UpdateDriverRequest)).toBe(false);
    });

    it('telefone curto gravado vai como está quando OUTRO contato muda', () => {
      configure(
        'drv-1',
        withContacts([
          { id: 'ct-1', fullName: 'Carlos', phone: '98765432', relationship: 'UNCLE' },
          { id: 'ct-2', fullName: 'Ana', phone: '21988887777', relationship: 'SISTER' },
        ]),
      );

      el().querySelector<HTMLButtonElement>('button[aria-label="Remover contato 2"]')?.click();
      fixture.detectChanges();
      submit();

      expect(update).toHaveBeenCalledTimes(1);
      expect((update.mock.calls[0][1] as UpdateDriverRequest).thirdPartyContacts).toEqual([
        { fullName: 'Carlos', phone: '98765432', relationship: 'UNCLE' },
      ]);
    });
  });
});

/**
 * Feedback standard (phase 3): a backend `fieldErrors.licenseNumber` (CNH already
 * registered) must render INLINE under the CNH field, must NOT be repeated in the
 * form banner, and must NEVER produce a toast.
 */
describe.each(LOOKS)('DriverForm — erros de campo vindos do backend ($look)', ({ next }) => {
  let create: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;
  let fixture: ReturnType<typeof TestBed.createComponent<DriverForm>>;

  function licenseError(): HTMLElement | null {
    return fixture.nativeElement.querySelector('#motorista-cnh-error');
  }

  function documentError(): HTMLElement | null {
    return fixture.nativeElement.querySelector('#motorista-doc-valor-error');
  }

  function formOf(): { get: (path: string) => { errors: Record<string, unknown> | null } | null } {
    return (
      fixture.componentInstance as unknown as {
        form: { get: (path: string) => { errors: Record<string, unknown> | null } | null };
      }
    ).form;
  }

  function fillValidForm(): void {
    const form = (
      fixture.componentInstance as unknown as { form: { patchValue: (v: unknown) => void } }
    ).form;
    form.patchValue({
      name: 'João da Silva',
      rg: '123456789',
      document: { type: 'CPF', value: '52998224725' },
      contact: { email: 'joao@empresa.com', phone: '11987654321' },
      address: {
        cep: '01001-000',
        street: 'Rua A',
        district: 'Centro',
        city: 'São Paulo',
        uf: 'SP',
      },
      licenseNumber: 'ABC12345678',
      licenseCategory: 'B',
      licenseExpiry: '2030-01-01',
      status: 'AVAILABLE',
    });
    // Render the filled form before submitting, as a user's typing does. In registration the
    // address/CNH marks follow the values, and on Rua/Bairro/Cidade the `[required]` binding of
    // `app-primary-input` also drives Angular's `RequiredValidator` (its selector matches
    // `[required][formControlName]`): its first render after the patch re-validates the form,
    // which would otherwise land AFTER the server error and clear it.
    fixture.detectChanges();
  }

  function submit(): void {
    (fixture.componentInstance as unknown as { submit: () => void }).submit();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    create = vi.fn();
    notifyError = vi.fn();

    await TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
        { provide: DriverService, useValue: { getOne: vi.fn(), create, update: vi.fn() } },
        { provide: CepService, useValue: { lookup: vi.fn().mockReturnValue(of(null)) } },
        {
          provide: NotificationService,
          useValue: { error: notifyError, warning: vi.fn(), info: vi.fn(), success: vi.fn() },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mostra a CNH duplicada embaixo do campo, sem banner e sem toast', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        message: 'CNH já cadastrada para esta empresa.',
        fieldErrors: { licenseNumber: 'CNH já cadastrada para esta empresa.' },
      },
    });
    create.mockReturnValue(throwError(() => error));

    fillValidForm();
    submit();

    const inline = licenseError();
    expect(inline).not.toBeNull();
    expect(inline?.textContent?.trim()).toBe('CNH já cadastrada para esta empresa.');
    expect(inline?.getAttribute('role')).toBe('alert');

    const input = fixture.nativeElement.querySelector('#motorista-cnh') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('motorista-cnh-error motorista-cnh-required');

    // não duplicado no banner do formulário
    expect(fixture.nativeElement.querySelector('app-alert-banner[variant="error"]')).toBeNull();

    // e nunca toast — a rede de segurança do interceptor fica quieta
    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('mostra erro de negócio sem campo no banner do formulário', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: { message: 'Limite de motoristas do plano atingido.' },
    });
    create.mockReturnValue(throwError(() => error));

    fillValidForm();
    submit();

    expect(fixture.nativeElement.innerHTML).toContain('Limite de motoristas do plano atingido.');
    expect(licenseError()).toBeNull();
    expect(notifyError).not.toHaveBeenCalled();
  });

  /**
   * Regressão: 409 de CPF duplicado. O documento mora em `document: { type, value }`,
   * então a única chave que casa com um control renderizado é o caminho COMPLETO
   * `document.value` — mesmo precedente de `address.zipCode` (api-error.spec.ts:24-31)
   * e `licenseNumber` (acima). Com ela, o erro aparece embaixo do campo do CPF.
   */
  it('mostra o CPF duplicado embaixo do campo quando a chave é document.value', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        message: 'CPF já cadastrado para esta empresa.',
        fieldErrors: { 'document.value': 'CPF já cadastrado para esta empresa.' },
      },
    });
    create.mockReturnValue(throwError(() => error));

    fillValidForm();
    submit();

    const inline = documentError();
    expect(inline).not.toBeNull();
    expect(inline?.textContent?.trim()).toBe('CPF já cadastrado para esta empresa.');
    expect(inline?.getAttribute('role')).toBe('alert');

    const input = fixture.nativeElement.querySelector('#motorista-doc-valor') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('motorista-doc-valor-error');

    // shape 2 do contrato: já mostrado inline, não repete no banner
    expect(fixture.nativeElement.querySelector('app-alert-banner[variant="error"]')).toBeNull();

    // e nunca toast — a rede de segurança do interceptor fica quieta
    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });

  /**
   * Reescrito pelo FIX-0060. Antes, este teste DOCUMENTAVA o modo de falha: com a
   * chave curta `document`, `root.get('document')` resolvia para o FormGroup, o
   * `applyFieldErrors` considerava casado, o `serverError` ia para um nó que nenhum
   * `<app-form-field>` renderiza e `unmatched` ficava vazio — o usuário clicava em
   * salvar e NÃO ACONTECIA NADA, nem inline nem banner nem toast.
   *
   * Agora só folha casa. A chave de grupo cai em `unmatched` e a mensagem aparece no
   * banner: continua não havendo destaque no campo (a chave não aponta para ele), mas
   * o erro deixa de desaparecer. Falhar alto em vez de falhar calado.
   *
   * O caminho feliz continua sendo `document.value`, coberto pelo teste acima.
   */
  it('joga a chave de grupo `document` no banner em vez de engolir o erro', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        message: 'CPF já cadastrado para esta empresa.',
        fieldErrors: { document: 'CPF já cadastrado para esta empresa.' },
      },
    });
    create.mockReturnValue(throwError(() => error));

    fillValidForm();
    submit();

    // A chave não aponta para o campo, então continua sem destaque inline…
    expect(documentError()).toBeNull();
    const input = fixture.nativeElement.querySelector('#motorista-doc-valor') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBeNull();

    // …mas a mensagem NÃO some mais: `unmatched` a leva para o banner.
    expect(fixture.nativeElement.querySelector('app-alert-banner[variant="error"]')).not.toBeNull();
    expect(fixture.nativeElement.innerHTML).toContain('CPF já cadastrado para esta empresa.');

    // E nada foi escrito no FormGroup, que ninguém renderiza.
    expect(formOf().get('document')?.errors?.['serverError']).toBeUndefined();
    expect(formOf().get('document.value')?.errors?.['serverError']).toBeUndefined();

    // O toast segue suprimido: a tela reivindicou o erro e agora o mostra de verdade.
    TestBed.inject(ApiErrorService).scheduleSafetyNet(error);
    vi.runAllTimers();
    expect(notifyError).not.toHaveBeenCalled();
  });
});

/** Nacionalidade e estado civil (opcionais): no PUT, "" limpa e null preserva — por isso o form manda sempre o que se vê. */
describe.each(LOOKS)('DriverForm — nacionalidade e estado civil ($look)', ({ next }) => {
  const stored = {
    id: 'drv-3',
    createdDate: '2025-01-01T00:00:00Z',
    modifyDate: null,
    companyId: 'co-1',
    userId: null,
    name: 'Fulano',
    rg: '123456789',
    nationality: 'brasileiro',
    maritalStatus: 'MARRIED',
    document: { type: 'CPF', value: '52998224725' },
    address: {
      street: 'Rua A', number: '10', complement: null,
      district: 'Centro', cep: '01001000', city: 'SP', uf: 'SP',
    },
    contact: { email: 'a@b.com', phone: '11987654321' },
    licenseNumber: 'ABC12345678',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
    isAppDriver: false,
    thirdPartyContacts: [],
  } as DriverResponse;

  interface Internals {
    form: {
      patchValue: (v: unknown) => void;
      controls: { nationality: { value: string }; maritalStatus: { value: string } };
    };
    submit: () => void;
  }

  function setup(driver: DriverResponse | null) {
    const create = vi.fn().mockReturnValue(EMPTY);
    const update = vi.fn().mockReturnValue(EMPTY);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: (k: string) => (k === 'id' && driver ? driver.id : null) } },
          },
        },
        {
          provide: DriverService,
          useValue: { getOne: vi.fn().mockReturnValue(driver ? of(driver) : EMPTY), listDocuments: vi.fn().mockReturnValue(of([])), create, update },
        },
        { provide: CepService, useValue: { lookup: vi.fn().mockReturnValue(of(null)) } },
      ],
    });
    const fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
    return { create, update, c: fixture.componentInstance as unknown as Internals, fixture };
  }

  const validCreate = {
    name: 'João da Silva',
    document: { type: 'CPF', value: '52998224725' },
    contact: { email: 'joao@empresa.com', phone: '11987654321' },
  };

  it('cadastro em branco deixa as duas chaves FORA do corpo', () => {
    const { create, c } = setup(null);
    c.form.patchValue(validCreate);
    c.submit();
    const payload = create.mock.calls[0][0] as CreateDriverRequest;
    expect('nationality' in payload).toBe(false);
    expect('maritalStatus' in payload).toBe(false);
  });

  it('cadastro com valores manda o texto aparado e o código do estado civil', () => {
    const { create, c } = setup(null);
    c.form.patchValue({ ...validCreate, nationality: '  brasileiro ', maritalStatus: 'STABLE_UNION' });
    c.submit();
    const payload = create.mock.calls[0][0] as CreateDriverRequest;
    expect(payload.nationality).toBe('brasileiro');
    expect(payload.maritalStatus).toBe('STABLE_UNION');
  });

  it('edição carrega os valores guardados e o PUT leva o valor escolhido', () => {
    const { update, c } = setup(stored);
    expect(c.form.controls.nationality.value).toBe('brasileiro');
    expect(c.form.controls.maritalStatus.value).toBe('MARRIED');
    c.form.patchValue({ nationality: 'portuguesa', maritalStatus: 'WIDOWED' });
    c.submit();
    const payload = update.mock.calls[0][1] as { nationality: string; maritalStatus: string };
    expect(payload.nationality).toBe('portuguesa');
    expect(payload.maritalStatus).toBe('WIDOWED');
  });

  it('edição com os campos esvaziados manda "" (limpar), nunca null', () => {
    const { update, c } = setup(stored);
    c.form.patchValue({ nationality: '', maritalStatus: '' });
    c.submit();
    const payload = update.mock.calls[0][1] as { nationality: unknown; maritalStatus: unknown };
    expect(payload.nationality).toBe('');
    expect(payload.maritalStatus).toBe('');
  });

  it('o select oferece o vazio e as seis opções com rótulo em português', () => {
    const { fixture } = setup(null);
    const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      'select[formControlName="maritalStatus"]',
    );
    expect(Array.from(select!.options).map((o) => o.textContent?.trim())).toEqual([
      next ? 'Escolha' : '—', 'Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União estável', 'Separado(a)',
    ]);
  });
});

/**
 * Ordem aprovada pelo dono (07/12): Identidade (nome, CPF/CNPJ, RG, nacionalidade, estado civil),
 * Contato, CNH, Endereço, contatos de terceiros, anexos, Status. O card "Associações" saiu: o
 * CPF/CNPJ mora na Identidade. A barra de etapas do Novo aluguel aparece só no cadastro.
 */
describe.each(LOOKS)('DriverForm — ordem dos cards e barra de etapas ($look)', ({ next }) => {
  const stored = {
    id: 'drv-7',
    createdDate: '2025-01-01T00:00:00Z',
    modifyDate: null,
    companyId: 'co-1',
    userId: null,
    name: 'Fulano',
    rg: '123456789',
    document: { type: 'CPF', value: '52998224725' },
    address: {
      street: 'Rua A', number: '10', complement: null,
      district: 'Centro', cep: '01001000', city: 'SP', uf: 'SP',
    },
    contact: { email: 'a@b.com', phone: '11987654321' },
    licenseNumber: 'ABC12345678',
    licenseCategory: 'B',
    licenseExpiry: '2030-01-01',
    status: 'AVAILABLE',
    isAppDriver: false,
    thirdPartyContacts: [],
  } as DriverResponse;

  let fixture: ReturnType<typeof TestBed.createComponent<DriverForm>>;

  function setup(driver: DriverResponse | null): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DriverForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: (k: string) => (k === 'id' && driver ? driver.id : null) } },
          },
        },
        {
          provide: DriverService,
          useValue: {
            getOne: vi.fn().mockReturnValue(driver ? of(driver) : EMPTY),
            listDocuments: vi.fn().mockReturnValue(of([])),
            create: vi.fn().mockReturnValue(EMPTY),
            update: vi.fn().mockReturnValue(EMPTY),
          },
        },
        { provide: CepService, useValue: { lookup: vi.fn().mockReturnValue(of(null)) } },
      ],
    });
    fixture = TestBed.createComponent(DriverForm);
    fixture.detectChanges();
  }

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const titles = (): string[] =>
    Array.from(host().querySelectorAll(next ? 'app-page-card[id] h2' : 'form .rc-card > h2')).map(
      (h) => h.textContent?.trim() ?? '',
    );
  const bar = (): HTMLElement | null => host().querySelector('[data-testid="create-progress"]');
  const patch = (v: unknown): void => {
    (fixture.componentInstance as unknown as { form: { patchValue: (x: unknown) => void } }).form.patchValue(v);
    fixture.detectChanges();
  };

  it('no cadastro, os cards seguem a ordem aprovada e o card Associações não existe', () => {
    setup(null);
    expect(titles()).toEqual(
      next
        ? ['Identidade', 'Contato', 'Habilitação', 'Endereço', 'Contatos de terceiros', 'Documentos', 'Situação']
        : [
            'Identidade',
            'Contato',
            'Carteira de habilitação',
            'Endereço',
            'Contatos de terceiros (opcional)',
            'Documentos (opcional)',
            'Status',
          ],
    );
    expect(host().textContent).not.toContain('Associações');
    expect(host().textContent).not.toContain('Informações pessoais');
  });

  it('o CPF/CNPJ fica dentro da Identidade, entre o nome e o RG', () => {
    setup(null);
    const identity = host().querySelector<HTMLElement>(
      next ? '#motorista-card-identidade' : 'section[aria-labelledby="motorista-card-identidade"]',
    )!;
    expect(identity).not.toBeNull();
    const ids = Array.from(identity.querySelectorAll('[id^="motorista-"]')).map((e) => e.id);
    expect(ids).toContain('motorista-doc-tipo');
    expect(ids).toContain('motorista-doc-valor');
    expect(ids.indexOf('motorista-doc-valor')).toBeLessThan(ids.indexOf('motorista-rg'));
    expect(ids.slice(ids.indexOf('motorista-rg'))).toEqual(
      expect.arrayContaining(['motorista-nacionalidade', 'motorista-estado-civil']),
    );
    const text = (identity.textContent ?? '').replace(/\s+/g, ' ');
    expect(text.indexOf('Nome completo')).toBeLessThan(text.indexOf('Tipo de documento'));
    expect(text.indexOf('Tipo de documento')).toBeLessThan(text.indexOf('Número do documento'));
  });

  it('a barra abre em "Etapa 1 de 3 / 0%" e anda com Identidade e Contato', () => {
    setup(null);
    expect(bar()).not.toBeNull();
    expect(bar()!.getAttribute('role')).toBe('progressbar');
    expect(bar()!.getAttribute('aria-label')).toBe('Progresso do cadastro');
    expect(bar()!.textContent).toContain('Etapa 1 de 3');
    expect(bar()!.textContent).toContain('0% concluído');
    expect(Array.from(bar()!.querySelectorAll('.rc-evb i')).map((i) => i.className)).toEqual([
      'current',
      'todo',
      'todo',
    ]);

    patch({ name: 'João da Silva', document: { type: 'CPF', value: '52998224725' } });
    expect(bar()!.textContent).toContain('Etapa 2 de 3');
    expect(bar()!.textContent).toContain('33% concluído');

    patch({ contact: { email: 'joao@empresa.com', phone: '11987654321' } });
    expect(bar()!.textContent).toContain('Etapa 3 de 3');
    // Visual novo: a 3ª etapa é a habilitação, que ainda falta (e não segura o cadastro).
    expect(bar()!.textContent).toContain(next ? '66% concluído' : '100% concluído');
    expect(bar()!.getAttribute('aria-valuetext')).toBe(next ? '2 de 3 cards prontos' : '3 de 3 cards prontos');
  });

  it('CPF inválido segura a Identidade, mesmo com o nome preenchido', () => {
    setup(null);
    patch({ name: 'João da Silva', document: { type: 'CPF', value: '11111111111' } });
    expect(bar()!.textContent).toContain('Etapa 1 de 3');
    expect(bar()!.textContent).toContain('0% concluído');
  });

  it.runIf(next)('o Resumo diz o que falta para cadastrar, na ordem da tela, e o que falta para alugar', () => {
    setup(null);
    const notes = () =>
      Array.from(host().querySelectorAll('[data-form-note]')).map((n) =>
        Array.from(n.children).map((p) => p.textContent).join(': '),
      );
    expect(notes()).toEqual([
      'Falta para cadastrar: Nome completo, número do documento, telefone e e-mail',
      'Falta para alugar: Habilitação, RG e endereço',
    ]);
    patch({
      name: 'João da Silva',
      document: { type: 'CPF', value: '52998224725' },
      contact: { email: 'joao@empresa.com', phone: '11987654321' },
      licenseNumber: '04512378910',
      licenseCategory: 'B',
      licenseExpiry: '2099-01-01',
    });
    expect(notes()).toEqual(['Falta para alugar: RG e endereço']);
    // Um bloco começado trava o cadastro até ficar inteiro.
    patch({ address: { cep: '01001-000' } });
    expect(notes()[0]).toBe('Falta para cadastrar: Rua, bairro, cidade e UF');
  });

  it('na edição não há barra de etapas e a ordem é a mesma (sem o card de anexos)', () => {
    setup(stored);
    expect(bar()).toBeNull();
    expect(titles()).toEqual(
      next
        ? ['Identidade', 'Contato', 'Habilitação', 'Endereço', 'Contatos de terceiros', 'Situação']
        : [
            'Identidade',
            'Contato',
            'Carteira de habilitação',
            'Endereço',
            'Contatos de terceiros (opcional)',
            'Status',
          ],
    );
    expect(host().textContent).not.toContain('Associações');
  });
});

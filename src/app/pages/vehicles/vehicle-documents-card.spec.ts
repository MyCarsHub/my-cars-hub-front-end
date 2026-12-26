import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { By } from '@angular/platform-browser';

import { VehicleDocumentsCard } from './vehicle-documents-card';
import { DocumentsCard } from '../../components/documents/documents-card';
import { ApiErrorService } from '../../services/api-error.service';
import { flatErrorMessage, parseApiError } from '../../services/api-error';
import { VehiclesService } from '../../services/vehicles.service';
import { DocumentPreviewService } from '../../components/document-preview/document-preview.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { NotificationService } from '../../services/notification.service';
import type { VehicleDocument } from '../../types/vehicle.types';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * Anexos do veículo: GRADE DE SLOTS, um por tipo esperado.
 *
 * Todo teste de interação passa PELO DOM — `click()` de verdade no slot,
 * `dispatchEvent` de `change` de verdade no `<input type="file">`. Chamar o
 * método do componente direto provaria que o método funciona, não que a tela
 * funciona, e foi exatamente assim que um defeito atravessou uma suíte verde
 * neste projeto.
 *
 * Três pontos sensíveis, todos deliberados:
 *
 * 1. NÃO existe barra de progresso — o app usa `withFetch()`, que nunca emite
 *    `UploadProgress`, então qualquer barra seria animação desconectada do
 *    envio real. O estado é indeterminado e "Cancelar envio" ABORTA de verdade.
 * 2. NÃO existe compressão de documento — comprimir um CRLV o deixa ilegível.
 *    Só o slot da foto comprime, e isso é opt-in do slot.
 * 3. UM arquivo por tipo (FIX-0232, padrão canônico via o card compartilhado):
 *    o slot preenchido não abre o seletor — o segundo gesto é remover, nunca
 *    acrescentar. CRLVs legados de anos anteriores continuam visíveis e
 *    removíveis. Não existe portão de perfil aqui: são dois tipos fixos.
 */
describe('VehicleDocumentsCard', () => {
  const VEHICLE_ID = 'veh-1';

  const savedDocument: VehicleDocument = {
    id: 'doc-1',
    vehicleId: VEHICLE_ID,
    kind: 'CRLV',
    kindLabel: 'CRLV',
    fileName: 'crlv-2025.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 204_800,
    uploadedBy: 'user-1',
    createdDate: '2026-03-02T12:00:00',
  };

  const crlvAnterior: VehicleDocument = {
    ...savedDocument,
    id: 'doc-0',
    fileName: 'crlv-2024.pdf',
    createdDate: '2025-03-02T12:00:00',
  };

  let listDocuments: ReturnType<typeof vi.fn>;
  let uploadDocument: ReturnType<typeof vi.fn>;
  let deleteDocument: ReturnType<typeof vi.fn>;
  let documentSignedUrl: ReturnType<typeof vi.fn>;
  let previewOpen: ReturnType<typeof vi.fn>;
  let successToast: ReturnType<typeof vi.fn>;
  let infoToast: ReturnType<typeof vi.fn>;
  let errorToast: ReturnType<typeof vi.fn>;
  let compress: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<VehicleDocumentsCard>;

  /** Leitura de estado só para asserção — a AÇÃO nunca passa por aqui. */
  interface CardState {
    error(): string | null;
    documents(): VehicleDocument[];
  }

  function state(): CardState {
    // O estado mora no `DocumentsCard` COMPARTILHADO (FIX-0232); o card do
    // veículo virou o wrapper que o parametriza.
    const inner = fixture.debugElement.query(By.directive(DocumentsCard))?.componentInstance;
    if (!inner) throw new Error('o card compartilhado não está na tela');
    return inner as CardState;
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** Tipos com slot na tela, lidos do DOM real, na ordem em que aparecem. */
  function slotKinds(): string[] {
    return Array.from(host().querySelectorAll('[data-kind]')).map(
      (el) => el.getAttribute('data-kind') ?? '',
    );
  }

  function slotEl(kind: string): HTMLElement {
    const el = host().querySelector<HTMLElement>(`[data-kind="${kind}"]`);
    if (!el) throw new Error(`slot ${kind} não está na tela`);
    return el;
  }

  /** O cabeçalho do slot: o botão que É a afordância de anexar. */
  function slotButton(kind: string): HTMLButtonElement {
    const el = slotEl(kind).querySelector<HTMLButtonElement>(':scope > button');
    if (!el) throw new Error(`slot ${kind} não tem botão de anexar`);
    return el;
  }

  function slotFileRows(kind: string): HTMLElement[] {
    return Array.from(slotEl(kind).querySelectorAll<HTMLElement>('[data-file-row]'));
  }

  function slotText(kind: string): string {
    return slotEl(kind).textContent ?? '';
  }

  /** O botão de confirmar do diálogo real, clicado de verdade. */
  function confirmDialogButton(label: string): HTMLButtonElement {
    const dialog = host().querySelector('app-confirm-dialog');
    if (!dialog) throw new Error('o diálogo de confirmação não está na tela');
    const btn = Array.from(dialog.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === label,
    );
    if (!btn) throw new Error(`o diálogo não tem o botão "${label}"`);
    return btn;
  }

  function fileInput(): HTMLInputElement {
    const el = host().querySelector<HTMLInputElement>('input[type="file"]');
    if (!el) throw new Error('o seletor de arquivos não está na tela');
    return el;
  }

  /** `change` no input REAL, sem depender de DataTransfer (jsdom não tem). */
  function dispatchFile(file: File | null): void {
    const input = fileInput();
    Object.defineProperty(input, 'files', { value: file ? [file] : [], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  /**
   * O gesto completo do usuário: toca no slot do tipo, o seletor abre, escolhe
   * o arquivo. Duas interações de DOM de verdade, nenhuma chamada de método.
   */
  function attach(kind: string, file: File): void {
    slotButton(kind).click();
    fixture.detectChanges();
    dispatchFile(file);
  }

  function photo(name = 'crlv.pdf', size = 1024, type = 'application/pdf'): File {
    const file = new File(['x'], name, { type });
    Object.defineProperty(file, 'size', { value: size, configurable: true });
    return file;
  }

  async function setup(): Promise<void> {
    fixture = TestBed.createComponent(VehicleDocumentsCard);
    fixture.componentRef.setInput('vehicleId', VEHICLE_ID);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    listDocuments = vi.fn(() => of([]));
    uploadDocument = vi.fn(() => of(savedDocument));
    deleteDocument = vi.fn(() => of(void 0));
    documentSignedUrl = vi.fn(() => of({ url: 'https://signed/doc', expiresInSeconds: 60 }));
    previewOpen = vi.fn();
    successToast = vi.fn();
    infoToast = vi.fn();
    errorToast = vi.fn();
    compress = vi.fn((file: File) => Promise.resolve(file));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: ImageCompressionService, useValue: { compress } },
        {
          provide: VehiclesService,
          useValue: { listDocuments, uploadDocument, deleteDocument, documentSignedUrl },
        },
        { provide: DocumentPreviewService, useValue: { open: previewOpen } },
        {
          provide: NotificationService,
          useValue: {
            success: successToast,
            info: infoToast,
            error: errorToast,
            warning: vi.fn(),
          },
        },
        {
          provide: ApiErrorService,
          useValue: {
            claim: vi.fn(),
            // Delega ao pipeline REAL de parsing: sem isso o teste do erro de
            // negócio provaria apenas que o mock devolve o que mandaram nele.
            messageFor: vi.fn((e: unknown, fallback?: string) =>
              flatErrorMessage(parseApiError(e), fallback),
            ),
          },
        },
      ],
    });
  });

  // -------------------------------------------------------------------- tipos

  /** TRÊS tipos (V115 trouxe a foto), e não há portão de perfil que esconda qualquer um. */
  it('mostra exatamente os slots de CRLV, Outro e Foto do veículo, sem seletor de tipo', async () => {
    await setup();

    expect(slotKinds()).toEqual(['CRLV', 'PHOTO', 'OTHER']);
    expect(host().querySelector('select')).toBeNull();
    expect(host().textContent).not.toContain('Anexar documento');
  });

  it('marca como "Falta anexar" o CRLV ainda vazio e não cobra o opcional', async () => {
    await setup();

    expect(slotEl('CRLV').getAttribute('data-filled')).toBe('false');
    expect(slotText('CRLV')).toContain('Falta anexar');
    expect(slotText('OTHER')).not.toContain('Falta anexar');
    // A foto é OPCIONAL: a lista fica boa sem ela, então o card não a cobra.
    expect(slotText('PHOTO')).not.toContain('Falta anexar');
    expect(slotText('PHOTO')).toContain('Opcional');
  });

  it('resume quantos tipos essenciais faltam, sem contar o opcional', async () => {
    await setup();

    expect(host().querySelector('[role="status"]')?.textContent).toContain(
      '0 de 1 documentos essenciais anexados',
    );
  });

  it('anuncia conclusão quando o CRLV está anexado', async () => {
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();

    expect(host().querySelector('[role="status"]')?.textContent).toContain(
      'Todos os documentos essenciais foram anexados',
    );
  });

  /** FIX-0232: descrição e dica do CRLV com os textos EXATOS da regra nova. */
  it('descreve o card e o CRLV com os textos da regra de um por tipo', async () => {
    await setup();

    const texto = (host().textContent ?? '').replace(/\s+/g, ' ');
    expect(texto).toContain(
      'Toque em um tipo para anexar os documentos do veículo. ' +
        'São aceitos PDF, JPG ou PNG até 10 MB cada.',
    );
    expect(texto).toContain('Sempre o mais recente; anexar de novo substitui.');
    expect(texto).not.toContain('anos diferentes convivem');
    // O título do card é o do usuário, preservado na adoção.
    expect(texto).toContain('Documentos anexados');
  });

  /** Anexado = verde. O opcional vazio é neutro: não falta nada. */
  it('pinta o CRLV anexado de verde e deixa o opcional neutro', async () => {
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();

    expect(slotEl('CRLV').getAttribute('data-state')).toBe('filled');
    expect(slotEl('CRLV').classList.contains('bg-success-50')).toBe(true);
    expect(slotEl('OTHER').getAttribute('data-state')).toBe('empty');
    expect(slotEl('OTHER').classList.contains('bg-rose-50')).toBe(false);
    expect(slotEl('OTHER').classList.contains('border-dashed')).toBe(false);
  });

  /**
   * DEFEITO REAL, encontrado usando a tela — a suite passava porque os testes
   * disparavam o `change` logo apos o clique e nunca observavam o meio.
   *
   * Tocar no slot abre o dialogo NATIVO de arquivos, e o usuario pode dispensa-
   * lo sem escolher nada. Nesse instante nenhum envio comecou. Se o card
   * anunciar "Enviando…" ja no toque, ele mente: oferece um "Cancelar envio"
   * que nao cancela coisa alguma (nao ha subscription) e trava todos os outros
   * slots para sempre.
   */
  it('não anuncia envio só porque o slot foi tocado, sem arquivo escolhido', async () => {
    await setup();

    slotButton('CRLV').click();
    fixture.detectChanges();

    expect(uploadDocument).not.toHaveBeenCalled();
    expect(slotText('CRLV')).not.toContain('Enviando o documento…');
    expect(host().textContent).not.toContain('Cancelar envio');
    expect(slotButton('OTHER').disabled).toBe(false);
  });

  /** Dispensar o dialogo e tocar em OUTRO slot tem de funcionar normalmente. */
  it('permite trocar de slot depois de dispensar o seletor de arquivos', async () => {
    await setup();

    slotButton('CRLV').click();
    fixture.detectChanges();
    dispatchFile(null);

    attach('OTHER', photo('nota-fiscal.pdf', 2048));

    expect(uploadDocument).toHaveBeenCalledTimes(1);
    expect((uploadDocument.mock.calls[0] as [string, string, File])[1]).toBe('OTHER');
  });

  // ------------------------------------------------------------------- envio

  it('o clique no slot envia com o tipo DAQUELE slot', async () => {
    await setup();

    attach('CRLV', photo('crlv-2026.pdf', 2048));

    expect(uploadDocument).toHaveBeenCalledTimes(1);
    const [vehicleId, kind, file] = uploadDocument.mock.calls[0] as [string, string, File];
    expect(vehicleId).toBe(VEHICLE_ID);
    // O tipo vem do slot tocado — não de uma escolha anterior em um combo.
    expect(kind).toBe('CRLV');
    expect(file).toBeInstanceOf(File);
    expect(successToast).toHaveBeenCalledWith('Documento enviado.');
  });

  it('o slot "Outro" envia com o tipo OTHER', async () => {
    await setup();

    attach('OTHER', photo('nota-fiscal.pdf', 2048));

    expect((uploadDocument.mock.calls[0] as [string, string, File])[1]).toBe('OTHER');
  });

  /**
   * NÃO comprimir é o requisito, não um detalhe: um CRLV comprimido fica
   * ilegível e o anexo perde a razão de existir. O arquivo tem de chegar ao
   * service como o MESMO objeto que o usuário escolheu.
   */
  it('envia o arquivo original, sem comprimir', async () => {
    await setup();

    const original = photo('crlv-scan.jpg', 4 * 1024 * 1024, 'image/jpeg');
    attach('CRLV', original);

    const [, , sent] = uploadDocument.mock.calls[0] as [string, string, File];
    expect(sent).toBe(original);
    expect(sent.size).toBe(4 * 1024 * 1024);
  });

  it('recusa formato fora da allowlist sem gastar dados móveis', async () => {
    await setup();

    attach('CRLV', photo('planilha.xlsx', 1024, 'application/vnd.ms-excel'));

    expect(uploadDocument).not.toHaveBeenCalled();
    expect(host().textContent).toContain('PDF, JPG, PNG, WebP, HEIC/HEIF');
  });

  it('recusa arquivo acima de 10MB sem chamar a API', async () => {
    await setup();

    attach('CRLV', photo('enorme.jpg', 21 * 1024 * 1024, 'image/jpeg'));

    expect(uploadDocument).not.toHaveBeenCalled();
    expect(host().textContent).toContain('o limite é 10 MB');
  });

  /**
   * A compressão é opt-in por tipo. O teste do CRLV é a metade que importa:
   * comprimir documento o deixa ilegível.
   */
  describe('compressão: só o slot da foto', () => {
    const MB = 1024 * 1024;

    async function attachAndSettle(kind: string, file: File): Promise<void> {
      attach(kind, file);
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('a foto sobe comprimida e o aviso de foto promete o limite real', async () => {
      const light = photo('leve.jpg', 300 * 1024, 'image/jpeg');
      compress.mockResolvedValue(light);
      await setup();

      expect(slotText('PHOTO')).toContain('até 10 MB');
      await attachAndSettle('PHOTO', photo('camera.jpg', 6 * MB, 'image/jpeg'));

      expect(compress).toHaveBeenCalledTimes(1);
      expect(uploadDocument).toHaveBeenCalledWith(VEHICLE_ID, 'PHOTO', light);
    });

    it.each(['CRLV', 'OTHER'])('%s NUNCA passa pela compressão', async (kind) => {
      await setup();
      const original = photo('documento.jpg', 6 * MB, 'image/jpeg');

      await attachAndSettle(kind, original);

      expect(compress).not.toHaveBeenCalled();
      expect(uploadDocument).toHaveBeenCalledWith(VEHICLE_ID, kind, original);
    });

    it('foto acima do teto que a compressão resolve é aceita', async () => {
      compress.mockResolvedValue(photo('leve.jpg', MB, 'image/jpeg'));
      await setup();

      await attachAndSettle('PHOTO', photo('camera.jpg', 18 * MB, 'image/jpeg'));

      expect(uploadDocument).toHaveBeenCalledTimes(1);
      expect(state().error()).toBeNull();
    });

    it('foto que continua acima do teto é recusada com 10MB, sem chamar a API', async () => {
      await setup();

      await attachAndSettle('PHOTO', photo('nao-reduz.png', 11 * MB, 'image/png'));

      expect(uploadDocument).not.toHaveBeenCalled();
      expect(state().error()).toContain('o limite é 10 MB');
      expect(slotText('PHOTO')).not.toContain('Enviando');
    });

    it('um CRLV de 11MB é recusado: o teto de 10MB vale para todo documento', async () => {
      await setup();

      await attachAndSettle('CRLV', photo('crlv.pdf', 11 * MB));

      expect(uploadDocument).not.toHaveBeenCalled();
      expect(state().error()).toContain('o limite é 10 MB');
    });

    it('«Cancelar envio» durante a compressão não sobe nada ao terminar', async () => {
      let finish: (file: File) => void = () => undefined;
      compress.mockReturnValue(new Promise<File>((resolve) => (finish = resolve)));
      await setup();

      attach('PHOTO', photo('camera.jpg', 6 * MB, 'image/jpeg'));
      const cancelar = Array.from(slotEl('PHOTO').querySelectorAll('button')).find((b) =>
        (b.textContent ?? '').includes('Cancelar envio'),
      );
      cancelar?.click();
      fixture.detectChanges();
      finish(photo('leve.jpg', MB, 'image/jpeg'));
      await fixture.whenStable();

      expect(uploadDocument).not.toHaveBeenCalled();
      expect(slotText('PHOTO')).not.toContain('Enviando');
    });

    it('o 413 da foto fala do teto da foto', async () => {
      uploadDocument.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 413, statusText: 'Payload Too Large' })),
      );
      await setup();

      await attachAndSettle('PHOTO', photo('foto.jpg', MB, 'image/jpeg'));

      expect(state().error()).toContain('limite de 10 MB');
    });
  });

  /** Alguns Android entregam `type` vazio para HEIC — o nome salva o envio. */
  it('aceita HEIC sem content-type pelo nome do arquivo', async () => {
    await setup();

    attach('CRLV', photo('IMG_0042.HEIC', 1024, ''));

    expect(uploadDocument).toHaveBeenCalledTimes(1);
  });

  /**
   * Estado indeterminado, nunca barra falsa — e DENTRO do slot que o usuário
   * tocou, não num aviso solto no topo do card.
   */
  it('mostra o estado indeterminado dentro do slot, sem barra de progresso', async () => {
    const pending = new Subject<VehicleDocument>();
    uploadDocument.mockReturnValue(pending.asObservable());
    await setup();

    attach('CRLV', photo());

    expect(slotText('CRLV')).toContain('Enviando o documento…');
    expect(slotText('OTHER')).not.toContain('Enviando o documento…');
    expect(host().querySelector('progress')).toBeNull();
    expect(host().querySelector('[role="progressbar"]')).toBeNull();
    expect(slotEl('CRLV').querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  /**
   * O cancelamento tem que DESFAZER A ASSINATURA, não só esconder o aviso: é o
   * `unsubscribe` que dispara o `AbortController` do FetchBackend e mata o
   * request no browser.
   */
  it('"Cancelar envio" desfaz a assinatura, abortando o request de verdade', async () => {
    let aborted = false;
    uploadDocument.mockReturnValue(
      new Observable<VehicleDocument>(() => {
        // Teardown do Observable: só roda em unsubscribe.
        return () => {
          aborted = true;
        };
      }),
    );

    await setup();
    attach('CRLV', photo());
    expect(aborted).toBe(false);

    const cancelar = Array.from(slotEl('CRLV').querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes('Cancelar envio'),
    );
    expect(cancelar).toBeDefined();
    cancelar?.click();
    fixture.detectChanges();

    expect(aborted).toBe(true);
    expect(slotText('CRLV')).not.toContain('Enviando o documento…');
    expect(state().documents()).toHaveLength(0);
    expect(infoToast).toHaveBeenCalledWith('Envio cancelado.');
    expect(successToast).not.toHaveBeenCalled();
  });

  /** `ngOnDestroy` também aborta: sair da tela não pode deixar request órfão. */
  it('aborta o envio em voo quando o card é destruído', async () => {
    let aborted = false;
    uploadDocument.mockReturnValue(
      new Observable<VehicleDocument>(() => () => {
        aborted = true;
      }),
    );

    await setup();
    attach('CRLV', photo());
    expect(aborted).toBe(false);

    fixture.destroy();

    expect(aborted).toBe(true);
  });

  it('traduz o 413 do upload para o teto do cliente', async () => {
    uploadDocument.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 413, statusText: 'Payload Too Large' })),
    );
    await setup();

    attach('CRLV', photo());

    expect(host().textContent).toContain('limite de 10 MB');
    expect(slotText('CRLV')).not.toContain('Enviando o documento…');
  });

  /**
   * O backend recusa o 21º anexo com a mensagem em `fieldErrors.file`. Ela é
   * regra de negócio: aparece INLINE dentro do card, onde o usuário está
   * olhando, e nunca como toast. O texto diz que o teto é TÉCNICO — não é
   * restrição de plano e não pode virar uma venda.
   */
  it('renderiza o erro de negócio de fieldErrors.file inline, sem toast', async () => {
    const limite =
      'Limite técnico de 20 anexos por veículo atingido. Remova um documento antes de enviar outro.';
    uploadDocument.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            statusText: 'Bad Request',
            error: { fieldErrors: { file: limite } },
          }),
      ),
    );
    await setup();

    attach('CRLV', photo());

    expect(state().error()).toBe(limite);
    expect(host().textContent).toContain('Limite técnico de 20 anexos por veículo atingido.');
    expect(errorToast).not.toHaveBeenCalled();
  });

  // -------------------------------------------------- UM arquivo por tipo

  /**
   * FIX-0232 — a regra nova: sempre o CRLV MAIS RECENTE, um por tipo. O slot
   * preenchido não abre o seletor: o segundo gesto é remover o atual, nunca
   * acrescentar mais um ano.
   */
  it('slot preenchido não abre o seletor nem aceita um segundo CRLV', async () => {
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();
    expect(slotFileRows('CRLV')).toHaveLength(1);

    expect(slotButton('CRLV').disabled).toBe(true);
    slotButton('CRLV').click();
    fixture.detectChanges();
    dispatchFile(photo('crlv-2026.pdf'));

    expect(uploadDocument).not.toHaveBeenCalled();
    expect(slotFileRows('CRLV')).toHaveLength(1);
    // O outro slot continua anexável — o bloqueio é por tipo.
    expect(slotButton('OTHER').disabled).toBe(false);
  });

  /**
   * DADO LEGADO: CRLVs de anos diferentes gravados antes do FIX-0232 continuam
   * TODOS visíveis e removíveis — esconder o excedente tiraria a única forma
   * de resolvê-lo. O plural só existe para esse legado.
   */
  it('mantém visíveis dois CRLVs legados, sem aceitar um terceiro', async () => {
    listDocuments.mockReturnValue(of([crlvAnterior, savedDocument]));
    await setup();

    const linhas = slotFileRows('CRLV');
    expect(linhas).toHaveLength(2);
    expect(linhas[0].textContent).toContain('crlv-2024.pdf');
    expect(linhas[1].textContent).toContain('crlv-2025.pdf');
    expect(slotText('CRLV')).toContain('2 arquivos');
    expect(slotButton('CRLV').disabled).toBe(true);
  });

  it('marca o slot preenchido como "Anexado"', async () => {
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();

    expect(slotText('CRLV')).toContain('Anexado');
    expect(slotEl('CRLV').getAttribute('data-filled')).toBe('true');
  });

  /**
   * FIX-0232: o servidor TAMBÉM recusa o kind duplicado (400
   * `fieldErrors.kind`, shipped hoje) — corrida entre duas abas, por exemplo.
   * A mensagem do servidor é user-ready e aparece INLINE, nunca toast.
   */
  it('renderiza o 400 de kind duplicado (fieldErrors.kind) inline, sem toast', async () => {
    const duplicado = 'Já existe um CRLV anexado a este veículo. Remova o atual para substituir.';
    uploadDocument.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            statusText: 'Bad Request',
            error: { fieldErrors: { kind: duplicado } },
          }),
      ),
    );
    await setup();

    attach('CRLV', photo());

    expect(state().error()).toBe(duplicado);
    expect(host().textContent).toContain(duplicado);
    expect(errorToast).not.toHaveBeenCalled();
  });

  it('agrupa cada arquivo sob o slot do seu próprio tipo', async () => {
    listDocuments.mockReturnValue(
      of([savedDocument, { ...savedDocument, id: 'd-o', kind: 'OTHER' as const }]),
    );
    await setup();

    expect(slotFileRows('CRLV')).toHaveLength(1);
    expect(slotFileRows('OTHER')).toHaveLength(1);
  });

  it('renderiza nome, tipo e tamanho a partir do DTO', async () => {
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();

    const text = slotText('CRLV');
    expect(text).toContain('crlv-2025.pdf');
    // Rótulo e tamanho saem na MESMA linha de metadados, vindos do DTO.
    expect(text).toContain('CRLV · 200.0 KB');
  });

  // ------------------------------------------------------------------ abrir

  it('abre o documento no visualizador do app, sem aba nova', async () => {
    const windowOpen = vi.spyOn(window, 'open');
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();

    slotFileRows('CRLV')[0]
      .querySelector<HTMLButtonElement>('[aria-label="Abrir documento crlv-2025.pdf"]')
      ?.click();
    fixture.detectChanges();

    expect(windowOpen).not.toHaveBeenCalled();
    expect(previewOpen).toHaveBeenCalledTimes(1);
    const [request] = previewOpen.mock.calls[0] as [
      { source: () => Observable<{ url: string }>; fileName: string; errorMessage: string },
    ];
    expect(request.fileName).toBe('crlv-2025.pdf');
    expect(request.errorMessage).toBe('Não foi possível abrir o documento.');
    // A signed URL só é pedida quando o visualizador carrega — e é a DESTE documento.
    expect(documentSignedUrl).not.toHaveBeenCalled();
    let url = '';
    request.source().subscribe((res) => (url = res.url));
    expect(documentSignedUrl).toHaveBeenCalledWith(VEHICLE_ID, 'doc-1');
    expect(url).toBe('https://signed/doc');
    windowOpen.mockRestore();
  });

  // ----------------------------------------------------------------- remover

  it('remove só o CRLV escolhido e deixa o do outro ano (dado legado)', async () => {
    listDocuments.mockReturnValue(of([crlvAnterior, savedDocument]));
    await setup();
    expect(slotFileRows('CRLV')).toHaveLength(2);

    slotFileRows('CRLV')[0]
      .querySelector<HTMLButtonElement>('[aria-label="Remover documento crlv-2024.pdf"]')
      ?.click();
    fixture.detectChanges();
    // A confirmação é um passo real: quem apaga é o botão do diálogo.
    confirmDialogButton('Remover').click();
    fixture.detectChanges();

    expect(deleteDocument).toHaveBeenCalledWith(VEHICLE_ID, 'doc-0');
    const restantes = slotFileRows('CRLV');
    expect(restantes).toHaveLength(1);
    expect(restantes[0].textContent).toContain('crlv-2025.pdf');
    expect(slotText('CRLV')).toContain('Anexado');
    expect(successToast).toHaveBeenCalledWith('Documento removido.');
  });

  it('remoção só acontece depois da confirmação', async () => {
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();

    slotFileRows('CRLV')[0]
      .querySelector<HTMLButtonElement>('[aria-label="Remover documento crlv-2025.pdf"]')
      ?.click();
    fixture.detectChanges();

    expect(deleteDocument).not.toHaveBeenCalled();
    expect(slotFileRows('CRLV')).toHaveLength(1);
  });

  it('o slot volta a "Falta anexar" quando o último arquivo sai', async () => {
    listDocuments.mockReturnValue(of([savedDocument]));
    await setup();

    slotFileRows('CRLV')[0]
      .querySelector<HTMLButtonElement>('[aria-label="Remover documento crlv-2025.pdf"]')
      ?.click();
    fixture.detectChanges();
    confirmDialogButton('Remover').click();
    fixture.detectChanges();

    expect(slotFileRows('CRLV')).toHaveLength(0);
    expect(slotEl('CRLV').getAttribute('data-filled')).toBe('false');
    expect(slotText('CRLV')).toContain('Falta anexar');
  });

  // --------------------------------------------------------- carga da lista

  /**
   * A garantia que importa é que `documents()` seja SEMPRE um array: `slots()`
   * faz `.filter` sobre ele. Um corpo de erro que não seja lista passaria por
   * um `?? []` e estouraria — a forma exata do `TypeError` que já derrubou uma
   * view aqui.
   */
  it('não estoura quando a listagem devolve um corpo que não é array', async () => {
    listDocuments.mockReturnValue(
      of({ fieldErrors: { file: 'nada disso é uma lista' } } as unknown as VehicleDocument[]),
    );

    await setup();

    expect(slotKinds()).toEqual(['CRLV', 'PHOTO', 'OTHER']);
    expect(slotFileRows('CRLV')).toHaveLength(0);
    expect(state().documents()).toEqual([]);
  });

  /**
   * O `main` do backend está congelado antes da V68: contra a API em produção
   * hoje a rota devolve 404. Vira banner inline e a tela do veículo continua
   * utilizável, nunca branca.
   */
  it('zera a lista e avisa inline quando a carga falha', async () => {
    listDocuments.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' })),
    );

    await setup();

    expect(state().documents()).toEqual([]);
    expect(host().textContent).toContain('Não foi possível carregar os documentos.');
    expect(slotKinds()).toEqual(['CRLV', 'PHOTO', 'OTHER']);
  });

  /**
   * O caminho de ERRO zera a lista, nao so mostra o banner. Sem isso um erro
   * que chega DEPOIS de a lista ja ter conteudo deixaria na tela arquivos que
   * a carga corrente nao confirmou — o usuario leria dado velho como atual.
   * Aqui o fluxo emite e so entao falha, que e a unica forma de observar a
   * guarda pela superficie publica do card.
   */
  it('limpa a lista quando a carga falha depois de ja ter emitido', async () => {
    listDocuments.mockReturnValue(
      new Observable<VehicleDocument[]>((subscriber) => {
        subscriber.next([savedDocument]);
        subscriber.error(new HttpErrorResponse({ status: 500, statusText: 'Server Error' }));
      }),
    );

    await setup();

    expect(state().documents()).toEqual([]);
    expect(slotFileRows('CRLV')).toHaveLength(0);
    expect(host().textContent).toContain('Não foi possível carregar os documentos.');
  });
});

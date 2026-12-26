import { TestBed } from '@angular/core/testing';
import { HttpEventType } from '@angular/common/http';
import { signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';

import { RentalInspectionCard } from './rental-inspection-card';
import { RentalService, RentalStateSnapshot } from '../rental.service';
import { InspectionPdfService } from '../inspection-pdf.service';
import { DriverService } from '../../../services/driver.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { NotificationService } from '../../../services/notification.service';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { ImageCompressionService } from '../../../services/image-compression.service';
import { signInOwner } from '../../../services/staff-access.testing';

/**
 * Cobre o fluxo de foto da vistoria: escolha da fonte (câmera vs galeria) e
 * compressão client-side antes do POST — inclusive o fallback que preserva o
 * arquivo original quando o browser não consegue decodificar (HEIC).
 */
describe('RentalInspectionCard — fonte da foto e compressão', () => {
  const RID = 'rid';
  const state = signal<RentalStateSnapshot | null>(null);

  const rentalService = {
    rentalState: vi.fn(() => state),
    loadRentalState: vi.fn(),
    refreshRentalState: vi.fn(),
    uploadPhotoWithProgress: vi.fn(),
    getById: vi.fn(),
    documentSignedUrl: vi.fn(),
    deleteDocument: vi.fn(),
  };
  const inspectionPdf = {
    progress: signal({ message: '' }),
    generateAndUpload: vi.fn(),
    reset: vi.fn(),
  };
  const notifications = { push: vi.fn() };
  const preview = { open: vi.fn() };
  const compression = { compress: vi.fn() };

  function file(sizeBytes: number, type = 'image/jpeg', name = 'IMG_0001.jpg'): File {
    const f = new File(['x'], name, { type });
    Object.defineProperty(f, 'size', { value: sizeBytes });
    return f;
  }

  function fileEvent(f: File): Event {
    const input = document.createElement('input');
    input.type = 'file';
    Object.defineProperty(input, 'files', { value: [f], configurable: true });
    return { target: input } as unknown as Event;
  }

  function makeFixture(kind: 'CHECKIN' | 'CHECKOUT' = 'CHECKIN') {
    const fixture = TestBed.createComponent(RentalInspectionCard);
    fixture.componentRef.setInput('rentalId', RID);
    fixture.componentRef.setInput('kind', kind);
    fixture.detectChanges();
    return fixture;
  }

  /** Acesso tipado aos membros protegidos exercitados pelos testes. */
  function api(fixture: ReturnType<typeof makeFixture>) {
    return fixture.componentInstance as unknown as {
      pending: string | null;
      onFileSelected: (e: Event) => void;
      cancelUpload: (angle: string) => void;
      slots: () => Array<{ angle: string; uploading: boolean }>;
      sourceSheetOpen: () => boolean;
    };
  }

  /** Promise controlada manualmente — simula uma compressão ainda em voo. */
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  beforeEach(() => {
    // FIX-0638 (auto-defesa): token DRIVER sujo faz o card abrir a camera ao vivo.
    sessionStorage.clear();
    signInOwner();
    vi.clearAllMocks();
    state.set({
      documents: [],
      checkinPhotos: [],
      checkoutPhotos: [],
      contractSignature: null,
    } as unknown as RentalStateSnapshot);
    rentalService.uploadPhotoWithProgress.mockReturnValue(
      of({ type: HttpEventType.Response, body: { id: 'p1' } } as never),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    TestBed.configureTestingModule({
      providers: [
        { provide: RentalService, useValue: rentalService },
        { provide: InspectionPdfService, useValue: inspectionPdf },
        { provide: VehiclesService, useValue: { getOne: vi.fn() } },
        { provide: DriverService, useValue: { getOne: vi.fn() } },
        { provide: DocumentPreviewService, useValue: preview },
        { provide: NotificationService, useValue: notifications },
        { provide: ImageCompressionService, useValue: compression },
      ],
    });
  });

  afterEach(() => {
    // FIX-0638 (parar de poluir): o bloco de papel escreve token DRIVER.
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  describe('compressão antes do upload', () => {
    // A confirmacao de foto e agrupada numa janela de setTimeout — timers falsos
    // deixam o fechamento do lote deterministico.
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('sobe o arquivo COMPRIMIDO quando a compressão reduz uma foto acima do cap', async () => {
      const original = file(12 * 1024 * 1024, 'image/jpeg', 'IMG_0002.jpg');
      const compressed = file(900 * 1024);
      compression.compress.mockResolvedValue(compressed);

      const fixture = makeFixture();
      const cmp = api(fixture);
      cmp.pending = 'FRONT';
      cmp.onFileSelected(fileEvent(original));
      await Promise.resolve();
      await Promise.resolve();

      expect(compression.compress).toHaveBeenCalledWith(original);
      expect(rentalService.uploadPhotoWithProgress).toHaveBeenCalledWith(
        RID,
        'CHECKIN',
        'FRONT',
        compressed,
      );
      // A confirmacao sai no fim do lote, nao na resposta de cada upload.
      expect(notifications.push).not.toHaveBeenCalledWith('success', 'Foto enviada.');
      vi.advanceTimersByTime(2000);
      expect(notifications.push).toHaveBeenCalledWith('success', 'Foto enviada.');
    });

    it('lote de fotos gera UMA confirmacao, nao uma por foto', async () => {
      const compressed = file(500 * 1024);
      compression.compress.mockResolvedValue(compressed);

      const fixture = makeFixture();
      const cmp = api(fixture);

      // Tres angulos enviados em sequencia, dentro da janela de agrupamento.
      for (const angle of ['FRONT', 'BACK', 'LEFT']) {
        cmp.pending = angle;
        cmp.onFileSelected(fileEvent(compressed));
        await Promise.resolve();
        await Promise.resolve();
      }

      expect(rentalService.uploadPhotoWithProgress).toHaveBeenCalledTimes(3);

      vi.advanceTimersByTime(2000);

      const confirmations = notifications.push.mock.calls.filter((call) => call[0] === 'success');
      expect(confirmations).toHaveLength(1);
      expect(confirmations[0]).toEqual(['success', '3 fotos enviadas.']);
    });

    it('fallback: compressão devolve o original (HEIC) e o upload prossegue', async () => {
      const original = file(3 * 1024 * 1024, 'image/heic', 'IMG_0003.HEIC');
      compression.compress.mockResolvedValue(original);

      const fixture = makeFixture();
      const cmp = api(fixture);
      cmp.pending = 'BACK';
      cmp.onFileSelected(fileEvent(original));
      await Promise.resolve();
      await Promise.resolve();

      expect(rentalService.uploadPhotoWithProgress).toHaveBeenCalledWith(
        RID,
        'CHECKIN',
        'BACK',
        original,
      );
      expect(notifications.push).not.toHaveBeenCalledWith('error', 'Imagem excede 8MB.');
    });

    it('bloqueia com toast quando nem a compressão traz o arquivo abaixo de 8MB', async () => {
      const original = file(30 * 1024 * 1024, 'image/heic', 'IMG_0004.HEIC');
      compression.compress.mockResolvedValue(original);

      const fixture = makeFixture();
      const cmp = api(fixture);
      cmp.pending = 'LEFT';
      cmp.onFileSelected(fileEvent(original));
      await Promise.resolve();
      await Promise.resolve();

      expect(rentalService.uploadPhotoWithProgress).not.toHaveBeenCalled();
      expect(notifications.push).toHaveBeenCalledWith('error', 'Imagem excede 8MB.');
      expect(cmp.slots().find((s) => s.angle === 'LEFT')?.uploading).toBe(false);
    });

    it('cancelar durante a compressão e re-selecionar o slot NÃO duplica o upload', async () => {
      const first = deferred<File>();
      const retryFile = file(700 * 1024, 'image/jpeg', 'IMG_retry.jpg');
      compression.compress.mockReturnValueOnce(first.promise);

      const fixture = makeFixture();
      const cmp = api(fixture);

      cmp.pending = 'FRONT';
      cmp.onFileSelected(fileEvent(file(5 * 1024 * 1024)));
      expect(cmp.slots().find((s) => s.angle === 'FRONT')?.uploading).toBe(true);

      // Usuário cancela enquanto a 1ª compressão ainda está em voo.
      cmp.cancelUpload('FRONT');
      expect(cmp.slots().find((s) => s.angle === 'FRONT')?.uploading).toBe(false);

      // ...e re-seleciona o MESMO slot; essa tentativa comprime na hora.
      compression.compress.mockResolvedValueOnce(retryFile);
      cmp.pending = 'FRONT';
      cmp.onFileSelected(fileEvent(file(5 * 1024 * 1024)));
      await Promise.resolve();
      await Promise.resolve();

      expect(rentalService.uploadPhotoWithProgress).toHaveBeenCalledTimes(1);
      expect(rentalService.uploadPhotoWithProgress).toHaveBeenCalledWith(
        RID,
        'CHECKIN',
        'FRONT',
        retryFile,
      );

      // A promise órfã resolve depois — não pode disparar um 2º POST.
      first.resolve(file(600 * 1024));
      await Promise.resolve();
      await Promise.resolve();
      expect(rentalService.uploadPhotoWithProgress).toHaveBeenCalledTimes(1);
    });

    it('compressão rejeitada libera o slot e avisa, sem unhandled rejection', async () => {
      compression.compress.mockRejectedValue(new Error('canvas indisponível'));

      const fixture = makeFixture();
      const cmp = api(fixture);
      cmp.pending = 'TRUNK';
      cmp.onFileSelected(fileEvent(file(2 * 1024 * 1024)));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(cmp.slots().find((s) => s.angle === 'TRUNK')?.uploading).toBe(false);
      expect(rentalService.uploadPhotoWithProgress).not.toHaveBeenCalled();
      expect(notifications.push).toHaveBeenCalledWith(
        'error',
        'Não foi possível preparar a foto. Tente novamente.',
      );
    });

    it('rejeita MIME fora do allowlist sem chamar a compressão', () => {
      const fixture = makeFixture();
      const cmp = api(fixture);
      cmp.pending = 'RIGHT';
      cmp.onFileSelected(fileEvent(file(1024, 'application/pdf', 'doc.pdf')));

      expect(compression.compress).not.toHaveBeenCalled();
      expect(notifications.push).toHaveBeenCalledWith(
        'error',
        'Formato inválido. Use JPG, PNG, WebP ou HEIC.',
      );
    });
  });

  describe('escolha da fonte', () => {
    /** jsdom não implementa matchMedia — injetamos o ponteiro grosso/fino. */
    function setCoarsePointer(coarse: boolean): void {
      Object.defineProperty(window, 'matchMedia', {
        value: () => ({ matches: coarse }) as MediaQueryList,
        configurable: true,
        writable: true,
      });
    }

    afterEach(() => {
      Reflect.deleteProperty(window, 'matchMedia');
    });

    function slotButton(fixture: ReturnType<typeof makeFixture>): HTMLButtonElement {
      const el = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        'button[aria-label="Enviar foto: Frente"]',
      );
      if (!el) throw new Error('slot button not found');
      return el;
    }

    function pickers(fixture: ReturnType<typeof makeFixture>) {
      const root = fixture.nativeElement as HTMLElement;
      const inputs = root.querySelectorAll<HTMLInputElement>('input[type=file]');
      return { camera: inputs[0], gallery: inputs[1] };
    }

    /**
     * FIX-0637 — causa NOMEADA da "folha com rotulos vazios" / `spyOn(undefined)`:
     * nao e ordem de `detectChanges` nem fixture compartilhada, e o VALOR do
     * token no sessionStorage. Com papel DRIVER o card renderiza a camera ao
     * vivo e nenhum `input[type=file]`, entao `pickers()` devolve `undefined`
     * e a folha de origem nao e a do seletor. Forcar a condicao falha sempre; sem ela
     * (storage limpo pelo `beforeEach` de topo, FIX-0638) o bloco passa sempre.
     */
    it('token DRIVER no storage tira os inputs de arquivo e abre a camera (a causa do flake)', () => {
      setCoarsePointer(true);
      const payload = { role: 'DRIVER', exp: Math.floor(Date.now() / 1000) + 3600 };
      sessionStorage.setItem('token', `header.${btoa(JSON.stringify(payload))}.signature`);

      const fixture = makeFixture();
      const { camera, gallery } = pickers(fixture);
      expect(camera).toBeUndefined();
      expect(gallery).toBeUndefined();
      slotButton(fixture).click();
      fixture.detectChanges();
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('app-live-camera-sheet'),
      ).not.toBeNull();
    });

    it('com o storage limpo os dois inputs de arquivo existem (condicao nao forcada)', () => {
      setCoarsePointer(true);
      const { camera, gallery } = pickers(makeFixture());
      expect(camera).toBeDefined();
      expect(gallery).toBeDefined();
    });

    it('em tela de toque abre a folha com os dois botões rotulados', () => {
      setCoarsePointer(true);
      const fixture = makeFixture();
      slotButton(fixture).click();
      fixture.detectChanges();

      const dialog = (fixture.nativeElement as HTMLElement).querySelector('[role=dialog]');
      expect(dialog).toBeTruthy();
      const labels = Array.from(dialog?.querySelectorAll('button') ?? []).map((b) =>
        b.textContent?.trim(),
      );
      expect(labels).toContain('Tirar foto');
      expect(labels).toContain('Escolher da galeria');
      expect(dialog?.getAttribute('aria-label')).toBe('Enviar foto: Frente');
    });

    it('"Tirar foto" dispara o input com capture; "Escolher da galeria" o input sem capture', () => {
      setCoarsePointer(true);
      const fixture = makeFixture();
      const { camera, gallery } = pickers(fixture);
      expect(camera.getAttribute('capture')).toBe('environment');
      expect(gallery.hasAttribute('capture')).toBe(false);
      const cameraClick = vi.spyOn(camera, 'click').mockImplementation(() => undefined);
      const galleryClick = vi.spyOn(gallery, 'click').mockImplementation(() => undefined);

      slotButton(fixture).click();
      fixture.detectChanges();
      const dialog = (fixture.nativeElement as HTMLElement).querySelector('[role=dialog]');
      const buttons = Array.from(dialog?.querySelectorAll('button') ?? []);
      buttons[0].click();
      expect(cameraClick).toHaveBeenCalledOnce();
      expect(api(fixture).pending).toBe('FRONT');

      fixture.detectChanges();
      slotButton(fixture).click();
      fixture.detectChanges();
      const reopened = (fixture.nativeElement as HTMLElement).querySelector('[role=dialog]');
      Array.from(reopened?.querySelectorAll('button') ?? [])[1].click();
      expect(galleryClick).toHaveBeenCalledOnce();
    });

    it('devolve o foco ao slot antes de abrir o diálogo nativo (câmera e galeria)', () => {
      setCoarsePointer(true);
      const fixture = makeFixture();
      const { camera, gallery } = pickers(fixture);
      vi.spyOn(camera, 'click').mockImplementation(() => undefined);
      vi.spyOn(gallery, 'click').mockImplementation(() => undefined);
      const trigger = slotButton(fixture);
      const focusSpy = vi.spyOn(trigger, 'focus');

      trigger.click();
      fixture.detectChanges();
      const sheetButtons = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          '[role=dialog] button',
        ),
      );
      sheetButtons[0].click();
      expect(focusSpy).toHaveBeenCalledTimes(1);

      fixture.detectChanges();
      trigger.click();
      fixture.detectChanges();
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          '[role=dialog] button',
        ),
      )[1].click();
      expect(focusSpy).toHaveBeenCalledTimes(2);
    });

    it('o Tab circula dentro da folha e o card fica inert', () => {
      setCoarsePointer(true);
      const fixture = makeFixture();
      const root = fixture.nativeElement as HTMLElement;
      slotButton(fixture).click();
      fixture.detectChanges();

      expect(root.querySelector('app-page-card')?.hasAttribute('inert')).toBe(true);

      const [first, , last] = Array.from(
        root.querySelectorAll<HTMLButtonElement>('[role=dialog] button'),
      );
      last.focus();
      last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      expect(document.activeElement).toBe(first);

      first.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
      );
      expect(document.activeElement).toBe(last);
    });

    it('no desktop abre direto o seletor de arquivos, sem folha', () => {
      setCoarsePointer(false);
      const fixture = makeFixture();
      const { camera, gallery } = pickers(fixture);
      const cameraClick = vi.spyOn(camera, 'click').mockImplementation(() => undefined);
      const galleryClick = vi.spyOn(gallery, 'click').mockImplementation(() => undefined);

      slotButton(fixture).click();
      fixture.detectChanges();

      expect(api(fixture).sourceSheetOpen()).toBe(false);
      expect(galleryClick).toHaveBeenCalledOnce();
      expect(cameraClick).not.toHaveBeenCalled();
    });
  });

  /**
   * Rótulos visíveis da vistoria. "Check-in/Check-out (entrada/saída)" lia ao
   * contrário pra quem opera locadora — o carro "sai" do pátio no começo. A UI
   * fala retirada/devolução; `CHECKIN`/`CHECKOUT` seguem como termos técnicos
   * (enum, rota, storage) e nunca aparecem na tela. Os mesmos rótulos estão
   * duplicados em `rental-progress-checklist.ts` — mudou aqui, muda lá.
   */
  describe('abrir o laudo', () => {
    it('"Abrir PDF" abre o visualizador do app com a signed URL do laudo, sem aba nova', () => {
      const windowOpen = vi.spyOn(window, 'open');
      rentalService.documentSignedUrl.mockReturnValue(of({ url: 'https://signed/laudo.pdf' }));
      state.set({
        documents: [
          {
            id: 'doc-laudo',
            rentalId: RID,
            kind: 'CHECKIN',
            mimeType: 'application/pdf',
            sizeBytes: 1024,
            generated: true,
            uploadedBy: null,
            createdDate: '2026-10-01T10:00:00',
          },
        ],
        checkinPhotos: [],
        checkoutPhotos: [],
        contractSignature: null,
      } as unknown as RentalStateSnapshot);
      const fixture = makeFixture('CHECKIN');

      const button = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
      ).find((b) => b.textContent?.trim() === 'Abrir PDF');
      button?.click();

      expect(windowOpen).not.toHaveBeenCalled();
      expect(preview.open).toHaveBeenCalledTimes(1);
      const [request] = preview.open.mock.calls[0] as [
        { source: () => Observable<{ url: string }>; fileName: string },
      ];
      expect(request.fileName).toBe('vistoria-retirada.pdf');
      expect(rentalService.documentSignedUrl).not.toHaveBeenCalled();
      let url = '';
      request.source().subscribe((res) => (url = res.url));
      expect(rentalService.documentSignedUrl).toHaveBeenCalledWith(RID, 'doc-laudo');
      expect(url).toBe('https://signed/laudo.pdf');
      windowOpen.mockRestore();
    });
  });

  describe('rótulos de retirada/devolução', () => {
    function labels(fixture: ReturnType<typeof makeFixture>) {
      return fixture.componentInstance as unknown as {
        title: () => string;
        downloadLabel: () => string;
        pdfFileName: () => string;
        deleteDialogTitle: () => string;
      };
    }

    it('CHECKIN fala "retirada" no título, no download, no arquivo e no diálogo', () => {
      const fixture = makeFixture('CHECKIN');
      const l = labels(fixture);

      expect(l.title()).toBe('Vistoria de retirada');
      expect(l.downloadLabel()).toBe('Baixar PDF de retirada');
      expect(l.pdfFileName()).toBe('vistoria-retirada.pdf');
      expect(l.deleteDialogTitle()).toBe('Remover PDF da vistoria de retirada?');
      expect(fixture.nativeElement.querySelector('h2')?.textContent?.trim()).toBe(
        'Vistoria de retirada',
      );
    });

    it('CHECKOUT fala "devolução" nos mesmos quatro pontos', () => {
      const fixture = makeFixture('CHECKOUT');
      const l = labels(fixture);

      expect(l.title()).toBe('Vistoria de devolução');
      expect(l.downloadLabel()).toBe('Baixar PDF de devolução');
      expect(l.pdfFileName()).toBe('vistoria-devolucao.pdf');
      expect(l.deleteDialogTitle()).toBe('Remover PDF da vistoria de devolução?');
      expect(fixture.nativeElement.querySelector('h2')?.textContent?.trim()).toBe(
        'Vistoria de devolução',
      );
    });

    it('não sobra nenhum rótulo antigo no card renderizado', () => {
      for (const kind of ['CHECKIN', 'CHECKOUT'] as const) {
        const text = (makeFixture(kind).nativeElement as HTMLElement).textContent ?? '';
        expect(text).not.toMatch(/check-?in|check-?out|vistoria de (entrada|saída)/i);
      }
    });
  });

  /**
   * A REGRA POR PAPEL: o motorista fotografa AO VIVO, sem seletor; dono e gerente
   * mantem o seletor. O rigor e por conflito de interesse — quem dirige o carro e
   * quem teria motivo para mandar uma foto antiga dele.
   *
   * Aqui se afirma o DESVIO (qual caminho abre), nao o desenho da camera: o
   * comportamento da camera em si mora em `live-camera-sheet.spec.ts`.
   */
  describe('RentalInspectionCard — origem da foto por papel', () => {
    function abrirSlot(fixture: ReturnType<typeof makeFixture>): void {
      const slot = (fixture.nativeElement as HTMLElement).querySelector(
        'button[data-angle], [data-slot] button, button',
      ) as HTMLButtonElement | null;
      slot?.click();
      fixture.detectChanges();
    }

    /**
     * Semeia o papel no TOKEN, que e de onde a trava le. O espelho
     * `selectedRole` e semeado JUNTO so para o caso normal parecer com a
     * sessao real; quem separa os dois e o caso de fraude logo abaixo.
     */
    function signInAs(role: string): void {
      const payload = { role, exp: Math.floor(Date.now() / 1000) + 3600 };
      const b64 = btoa(JSON.stringify(payload))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      sessionStorage.setItem('token', `header.${b64}.signature`);
      sessionStorage.setItem('selectedRole', role);
    }

    it('MOTORISTA abre a camera ao vivo, e nao a folha de origem', () => {
      signInAs('DRIVER');
      const fixture = makeFixture();

      abrirSlot(fixture);
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('app-live-camera-sheet')).not.toBeNull();
      expect(host.textContent).not.toContain('Escolher da galeria');
    });

    for (const papel of ['OWNER', 'MANAGER']) {
      it(`${papel} mantem o seletor atual`, () => {
        signInAs(papel);
        const fixture = makeFixture();

        abrirSlot(fixture);
        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('app-live-camera-sheet')).toBeNull();
        // ANCORA POSITIVA do lado de dono/gerente: o seletor existe mesmo.
        expect(host.querySelector('input[type="file"]')).not.toBeNull();
      });
    }

    /**
     * >>> A FRAUDE QUE O ALTO DESCREVE, COMO TESTE. <<<
     *
     * O motorista abre o DevTools e escreve `selectedRole = 'OWNER'` — a unica
     * coisa daqui que ele consegue editar. O TOKEN continua dizendo DRIVER,
     * porque e assinado pelo backend e ele nao o forja.
     *
     * Se a trava voltar a ler o espelho, ele reconquista o seletor de arquivo e
     * o requisito do dono ("foto tirada AGORA, nunca da galeria") cai por uma
     * linha de console. Este caso e o que impede a volta.
     */
    it('espelho FORJADO para OWNER nao devolve o seletor ao motorista', () => {
      signInAs('DRIVER');
      sessionStorage.setItem('selectedRole', 'OWNER');

      const fixture = makeFixture();
      abrirSlot(fixture);
      const host = fixture.nativeElement as HTMLElement;

      // Continua no caminho da camera ao vivo...
      expect(host.querySelector('app-live-camera-sheet')).not.toBeNull();
      // ...e nao ha seletor de arquivo em lugar nenhum do componente.
      expect(host.querySelector('input[type="file"]')).toBeNull();
      expect(host.textContent).not.toContain('Escolher da galeria');
    });

    /**
     * "Ver como empresa": `getCompanyRoleFromToken()` ramifica no claim de
     * impersonacao ANTES de ler `role` e devolve `IMPERSONATED_ROLE`, hoje
     * 'OWNER'. Entao quem observa cai no ramo de dono e mantem o seletor — que
     * e o certo: quem esta olhando nao e o motorista.
     */
    it('impersonacao cai no ramo de dono e mantem o seletor', () => {
      const payload = {
        role: 'DRIVER',
        impersonation: true,
        exp: Math.floor(Date.now() / 1000) + 3600,
      };
      const b64 = btoa(JSON.stringify(payload))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      sessionStorage.setItem('token', `header.${b64}.signature`);

      const fixture = makeFixture();
      abrirSlot(fixture);
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('app-live-camera-sheet')).toBeNull();
      expect(host.querySelector('input[type="file"]')).not.toBeNull();
    });
  });

  /**
   * FIX-0638 — o spec e VITIMA e POLUIDOR do mesmo `sessionStorage`: o bloco de
   * papel escreve token DRIVER, e um token DRIVER sujo faz o card renderizar a
   * camera ao vivo em vez dos inputs de arquivo (`pickers()` vira undefined).
   * O `beforeEach` de topo limpa (auto-defesa) e o `afterEach` limpa (para de
   * poluir). As duas linhas parecem redundantes; os tres blocos abaixo rodam em
   * sequencia, depois de tudo, e falham se qualquer uma sair. `beforeAll` roda
   * ANTES do `beforeEach` de topo e DEPOIS do `afterEach` do teste anterior, e
   * por isso enxerga o que cada gancho deixou (ou nao).
   */
  describe('isolamento do sessionStorage entre testes do arquivo', () => {
    describe('1. um teste suja o storage', () => {
      it('escreve token DRIVER, como o bloco de papel faz', () => {
        const payload = { role: 'DRIVER', exp: Math.floor(Date.now() / 1000) + 3600 };
        sessionStorage.setItem('token', `header.${btoa(JSON.stringify(payload))}.signature`);
        sessionStorage.setItem('selectedRole', 'DRIVER');
        expect(sessionStorage.getItem('token')).not.toBeNull();
      });
    });

    describe('2. o afterEach do teste anterior deixa o storage limpo', () => {
      let leftBehind = -1;
      beforeAll(() => {
        leftBehind = sessionStorage.length;
        sessionStorage.clear();
      });

      it('nao ha sobra do teste que sujou (falha se o afterEach perder a limpeza)', () => {
        expect(leftBehind).toBe(0);
      });
    });

    describe('3. o beforeEach limpa um storage ja sujo por fora', () => {
      beforeAll(() => {
        const payload = { role: 'DRIVER', exp: Math.floor(Date.now() / 1000) + 3600 };
        sessionStorage.setItem('token', `header.${btoa(JSON.stringify(payload))}.signature`);
        sessionStorage.setItem('selectedRole', 'DRIVER');
      });
      afterAll(() => {
        sessionStorage.clear();
      });

      it('chega limpo e o card renderiza os inputs de arquivo, nao a camera (falha se o beforeEach perder a limpeza)', () => {
        expect(sessionStorage.getItem('selectedRole')).toBeNull();
        const fixture = makeFixture();
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelectorAll('input[type=file]').length).toBeGreaterThan(0);
      });
    });
  });
});

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STAFF_SETS, signInStaff } from '../../services/staff-access.testing';
import { VehicleForm } from './vehicle-form';
import { VehiclesService } from '../../services/vehicles.service';
import { InsurancesService } from '../../services/insurances.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import { FipeService } from '../../services/fipe.service';
import { SessionService } from '../../services/session.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { VehiclePhotoField } from '../../components/vehicles/vehicle-photo-field/vehicle-photo-field';
import { LOOKS, lookProviders, renderNext } from '../../services/ui-next.testing';
import { openSaved, savedMoment } from '../../components/core/result-sheet/saved-moment.testing';

/**
 * Foto do veículo no formulário (cadastro e edição): campo opcional, só dono e
 * gerente, enviado DEPOIS de o veículo existir pelo mesmo anexo PHOTO do card
 * de documentos. A falha da foto nunca perde o veículo.
 */
describe.each(LOOKS)('VehicleForm — foto do veículo ($look)', ({ next }) => {
  const NEW_ID = 'veh-novo';
  const EDIT_ID = 'veh-1';

  let create: ReturnType<typeof vi.fn>;
  let update: ReturnType<typeof vi.fn>;
  let getOne: ReturnType<typeof vi.fn>;
  let uploadDocument: ReturnType<typeof vi.fn>;
  let deleteDocument: ReturnType<typeof vi.fn>;
  let listDocuments: ReturnType<typeof vi.fn>;
  let documentSignedUrl: ReturnType<typeof vi.fn>;
  let notifySuccess: ReturnType<typeof vi.fn>;
  let compress: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let fixture: ReturnType<typeof TestBed.createComponent<VehicleForm>>;

  const photo = new File(['jpg'], 'frente.jpg', { type: 'image/jpeg' });
  const otherPhoto = new File(['png'], 'lateral.png', { type: 'image/png' });

  interface FormApi {
    form: { patchValue: (v: unknown) => void };
    submit: () => void;
    isEdit: () => boolean;
  }

  const api = (): FormApi => fixture.componentInstance as unknown as FormApi;
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T | null => host().querySelector<T>(sel);

  function fillValidVehicle(): void {
    api().form.patchValue({
      plate: 'ABC1D23',
      brand: 'Fiat',
      model: 'Mobi',
      yearManufacture: 2022,
      yearModel: 2022,
      hodometer: 1000,
    });
  }

  /** O campo comprime antes de entregar: o gesto só termina quando a promessa resolve. */
  async function choose(file: File): Promise<void> {
    const input = q<HTMLInputElement>('[data-photo-input]');
    if (!input) throw new Error('o seletor da foto não está na tela');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** O que abre o seletor: o botão "Escolher foto" hoje, a própria folha no visual novo. */
  const picker = () =>
    next ? q<HTMLButtonElement>('[data-photo-tile] > button') : q<HTMLButtonElement>('[data-photo-pick]');

  /** No visual novo, "Trocar" e "Remover" moram nos 3 pontos da folha. */
  function openMenu(): void {
    if (!next) return;
    q<HTMLButtonElement>('[data-photo-tile] [aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
  }

  /** A imagem em si, onde quer que ela apareça. */
  const preview = () => q<HTMLImageElement>(next ? '[data-photo-tile] [data-tile-image]' : '[data-photo-preview]');

  function click(sel: string): void {
    openMenu();
    const el = document.querySelector<HTMLButtonElement>(sel);
    if (!el) throw new Error(`${sel} não está na tela`);
    el.click();
    fixture.detectChanges();
  }

  async function setup(opts: { role: string | null; editing?: boolean; listPending?: boolean }): Promise<void> {
    TestBed.resetTestingModule();
    create = vi.fn().mockReturnValue(of({ id: NEW_ID }));
    update = vi.fn().mockReturnValue(of({ id: EDIT_ID }));
    getOne = vi.fn().mockReturnValue(
      of({
        id: EDIT_ID,
        plate: 'ABC1D23',
        type: 'CAR',
        brand: 'Fiat',
        model: 'Mobi',
        yearManufacture: 2022,
        yearModel: 2022,
        hodometer: 1000,
      }),
    );
    uploadDocument = vi.fn().mockReturnValue(of({ id: 'doc-novo' }));
    deleteDocument = vi.fn().mockReturnValue(of(void 0));
    listDocuments = vi
      .fn()
      .mockReturnValue(opts.listPending ? NEVER : of([{ id: 'doc-foto', kind: 'PHOTO' }]));
    documentSignedUrl = vi.fn().mockReturnValue(of({ url: 'https://cdn.test/foto.jpg' }));
    notifySuccess = vi.fn();
    compress = vi.fn((file: File) => Promise.resolve(file));

    await TestBed.configureTestingModule({
      imports: [VehicleForm],
      providers: [
        ...lookProviders(next),
        provideRouter([]),
        ApiErrorService,
        { provide: ImageCompressionService, useValue: { compress } },
        {
          provide: VehiclesService,
          useValue: {
            create,
            update,
            getOne,
            uploadDocument,
            deleteDocument,
            listDocuments,
            documentSignedUrl,
            plateLookupUnavailable: signal(false),
          },
        },
        { provide: InsurancesService, useValue: { create: vi.fn() } },
        { provide: FipeService, useValue: { brands: () => of([]), models: () => of([]), years: () => of([]) } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => (opts.editing ? EDIT_ID : null) },
              queryParamMap: { get: () => null },
            },
          },
        },
        {
          provide: NotificationService,
          useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: notifySuccess },
        },
      ],
    }).compileComponents();

    vi.spyOn(TestBed.inject(SessionService), 'getCompanyRoleFromToken').mockReturnValue(opts.role);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(VehicleForm);
    fixture.detectChanges();
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  describe('cadastro', () => {
    beforeEach(async () => {
      await setup({ role: 'OWNER' });
    });

    if (next) {
      it('saiu antes da resposta: o aviso diz que o carro foi cadastrado, e ninguém é puxado', () => {
        const reply = new Subject<unknown>();
        create.mockReturnValue(reply);
        fillValidVehicle();
        api().submit();
        fixture.destroy();
        reply.next({ id: NEW_ID, plate: 'ABC1D23' });
        expect(notifySuccess.mock.calls).toEqual([['Veículo ABC-1D23 cadastrado.']]);
        expect(navigate).not.toHaveBeenCalled();
      });

      it('saiu da conta antes da resposta: nada aparece', () => {
        const reply = new Subject<unknown>();
        create.mockReturnValue(reply);
        fillValidVehicle();
        api().submit();
        fixture.destroy();
        TestBed.inject(SessionService).clear();
        reply.next({ id: NEW_ID, plate: 'ABC1D23' });
        expect(notifySuccess).not.toHaveBeenCalled();
      });
    }

    it('cria COM foto: o veículo é criado primeiro e a foto sobe como PHOTO, depois navega', async () => {
      fillValidVehicle();
      await choose(photo);
      expect(preview()).not.toBeNull();
      openMenu();
      expect(document.body.textContent).toContain('frente.jpg');

      api().submit();
      fixture.detectChanges();

      expect(create).toHaveBeenCalledTimes(1);
      expect(uploadDocument).toHaveBeenCalledTimes(1);
      expect(uploadDocument).toHaveBeenCalledWith(NEW_ID, 'PHOTO', photo);
      expect(create.mock.invocationCallOrder[0]).toBeLessThan(
        uploadDocument.mock.invocationCallOrder[0],
      );
      if (next) expect(savedMoment()!.textContent).toMatch(/Salvo junto\s*Foto/i);
      else expect(notifySuccess).toHaveBeenCalledWith('Foto do veículo salva.');
      openSaved(next);
      expect(navigate).toHaveBeenCalledWith(['/veiculos', NEW_ID], { state: { onboardingNextStep: true } });
    });

    it('cria SEM foto: nenhum envio de anexo e o fluxo é o de sempre', () => {
      fillValidVehicle();
      api().submit();
      fixture.detectChanges();

      expect(create).toHaveBeenCalledTimes(1);
      expect(uploadDocument).not.toHaveBeenCalled();
      expect(deleteDocument).not.toHaveBeenCalled();
      openSaved(next);
      expect(navigate).toHaveBeenCalledWith(['/veiculos', NEW_ID], { state: { onboardingNextStep: true } });
    });

    it('a falha da foto NÃO perde o veículo: avisa, oferece reenviar e o reenvio sobe só a foto', async () => {
      uploadDocument.mockReturnValueOnce(
        throwError(
          () => new HttpErrorResponse({ status: 500, error: { message: 'Falha no armazenamento.' } }),
        ),
      );
      fillValidVehicle();
      await choose(photo);
      api().submit();
      fixture.detectChanges();

      expect(create).toHaveBeenCalledTimes(1);
      expect(api().isEdit()).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
      const failure = q('[data-photo-failure]');
      expect(failure?.textContent).toContain('O veículo foi salvo, mas a foto não foi enviada.');
      expect(failure?.textContent).toContain('Falha no armazenamento.');
      expect(q('[data-photo-retry]')?.textContent).toContain('Tentar enviar a foto de novo');

      click('[data-photo-retry]');

      expect(create).toHaveBeenCalledTimes(1);
      expect(update).not.toHaveBeenCalled();
      expect(uploadDocument).toHaveBeenCalledTimes(2);
      expect(uploadDocument).toHaveBeenLastCalledWith(NEW_ID, 'PHOTO', photo);
      expect(navigate).toHaveBeenCalledWith(['/veiculos', NEW_ID]);
    });

    it('a foto falhou: o preço e o proprietário já gravados viram texto para quem não os muda', async () => {
      signInStaff(STAFF_SETS.Administrativo);
      await setup({ role: 'STAFF' });
      create.mockReturnValue(of({ id: NEW_ID, purchasePrice: 7_200_000, documentOwnerIsCompany: true }));
      uploadDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
      fillValidVehicle();
      await choose(photo);
      expect(q('[data-testid="price-locked"]')).toBeNull();
      api().submit();
      fixture.detectChanges();
      expect(q('[data-testid="price-locked"]')?.textContent?.replace(/\s/g, ' ')).toContain('R$ 72.000,00');
      expect(q('[data-testid="owner-locked"]')?.textContent).toContain('Da minha empresa');
    });

    it('«Continuar sem a foto» leva ao veículo já criado', async () => {
      uploadDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
      fillValidVehicle();
      await choose(photo);
      api().submit();
      fixture.detectChanges();

      click('[data-photo-skip]');

      expect(navigate).toHaveBeenCalledWith(['/veiculos', NEW_ID]);
      expect(create).toHaveBeenCalledTimes(1);
    });

    it('recusa PDF e HEIC antes de qualquer envio, com a razão na tela', async () => {
      await choose(new File(['x'], 'crlv.pdf', { type: 'application/pdf' }));
      expect(q('[data-photo-rejection]')?.textContent).toContain('JPG, PNG ou WebP');
      await choose(new File(['x'], 'iphone.heic', { type: 'image/heic' }));
      expect(q('[data-photo-rejection]')).not.toBeNull();
      expect(preview()).toBeNull();

      fillValidVehicle();
      api().submit();
      expect(uploadDocument).not.toHaveBeenCalled();
    });

    it('remover antes de salvar descarta a escolha', async () => {
      await choose(photo);
      click('[data-photo-remove]');
      expect(q('[data-photo-name]')).toBeNull();
      expect(q('[data-photo-remove]')).toBeNull();
      expect(q('[data-photo-tile] app-actions-menu')).toBeNull();

      fillValidVehicle();
      api().submit();
      expect(uploadDocument).not.toHaveBeenCalled();
    });

    it.runIf(!next)('botões a partir de 44px (min-h-11) e texto de 16px (text-base)', async () => {
      await choose(photo);
      for (const sel of ['[data-photo-pick]', '[data-photo-remove]']) {
        const cls = q(sel)?.className ?? '';
        expect(cls).toContain('min-h-11');
        expect(cls).toContain('text-base');
      }
      expect(q('[data-photo-thumb]')?.className).toContain('aspect-square');
    });

    it('não envia a foto enquanto o veículo ainda está sendo criado (a foto vem DEPOIS)', async () => {
      const pending = new Subject<{ id: string }>();
      create.mockReturnValue(pending);
      fillValidVehicle();
      await choose(photo);
      api().submit();
      expect(uploadDocument).not.toHaveBeenCalled();
      pending.next({ id: NEW_ID });
      pending.complete();
      expect(uploadDocument).toHaveBeenCalledWith(NEW_ID, 'PHOTO', photo);
    });
  });

  describe('compressão ao escolher', () => {
    const MB = 1024 * 1024;

    function sized(name: string, bytes: number): File {
      const file = new File(['x'], name, { type: 'image/jpeg' });
      Object.defineProperty(file, 'size', { value: bytes, configurable: true });
      return file;
    }

    beforeEach(async () => {
      await setup({ role: 'OWNER' });
    });

    it('o que sobe é o arquivo COMPRIMIDO, não o original', async () => {
      const original = sized('camera.jpg', 6 * MB);
      const light = sized('camera-leve.jpg', 400 * 1024);
      compress.mockResolvedValue(light);

      fillValidVehicle();
      await choose(original);
      api().submit();
      fixture.detectChanges();

      expect(compress).toHaveBeenCalledWith(original);
      expect(uploadDocument).toHaveBeenCalledWith(NEW_ID, 'PHOTO', light);
    });

    it('foto acima do teto que a compressão resolve é ACEITA: o teto vale para o resultado', async () => {
      compress.mockResolvedValue(sized('reduzida.jpg', MB));

      await choose(sized('camera.jpg', 18 * MB));

      expect(q('[data-photo-rejection]')).toBeNull();
      openMenu();
      expect(document.body.textContent).toContain('reduzida.jpg');
    });

    it('sem conseguir reduzir abaixo do teto, recusa com o limite real e não entrega o arquivo', async () => {
      await choose(sized('nao-decodifica.png', 11 * MB));

      const rejection = q('[data-photo-rejection]')?.textContent ?? '';
      expect(rejection).toContain('11.0 MB');
      expect(rejection).toContain('o limite é 10 MB');
      expect(q('[data-photo-name]')).toBeNull();
    });

    it('a dica do campo promete o limite real', () => {
      const texto = host().textContent ?? '';
      expect(texto).toContain('WebP, até 10 MB.');
    });

    it('enquanto comprime, o campo avisa e o Salvar fica travado (nem a tecla Enter passa)', async () => {
      let finish: (file: File) => void = () => undefined;
      compress.mockReturnValue(new Promise<File>((resolve) => (finish = resolve)));
      fillValidVehicle();

      const input = q<HTMLInputElement>('[data-photo-input]');
      Object.defineProperty(input, 'files', { value: [photo], configurable: true });
      input?.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(q('[data-photo-preparing]')?.textContent).toContain('Preparando a foto');
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
      expect(picker()?.disabled).toBe(true);

      api().submit();
      expect(create).not.toHaveBeenCalled();

      finish(photo);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(q('[data-photo-preparing]')).toBeNull();
      expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);

      api().submit();
      fixture.detectChanges();

      expect(create).toHaveBeenCalledTimes(1);
      expect(uploadDocument).toHaveBeenCalledWith(NEW_ID, 'PHOTO', photo);
    });

    it('sair da tela no meio da compressão não estoura ao terminar', async () => {
      let finish: (file: File) => void = () => undefined;
      compress.mockReturnValue(new Promise<File>((resolve) => (finish = resolve)));

      const input = q<HTMLInputElement>('[data-photo-input]');
      Object.defineProperty(input, 'files', { value: [photo], configurable: true });
      input?.dispatchEvent(new Event('change'));
      const form = fixture.componentInstance as unknown as { photoFile: () => File | null };
      fixture.destroy();

      // Emitir num output destruído lança dentro do handler assíncrono: o vitest
      // acusa a rejeição solta e o run fica vermelho.
      finish(photo);
      await new Promise((resolve) => setTimeout(resolve));

      expect(form.photoFile()).toBeNull();
    });
  });

  describe('edição', () => {
    beforeEach(async () => {
      await setup({ role: 'MANAGER', editing: true });
    });

    it('mostra a foto atual (URL assinada) com trocar e remover', () => {
      expect(listDocuments).toHaveBeenCalledWith(EDIT_ID);
      expect(documentSignedUrl).toHaveBeenCalledWith(EDIT_ID, 'doc-foto');
      expect(preview()?.getAttribute('src')).toBe(
        'https://cdn.test/foto.jpg',
      );
      openMenu();
      expect(document.querySelector('[data-photo-pick]')?.textContent).toContain('Trocar foto');
      expect(document.querySelector('[data-photo-remove]')).not.toBeNull();
    });

    it('trocar envia a NOVA primeiro e só então apaga a antiga pelo id (nunca acumula)', async () => {
      await choose(otherPhoto);
      api().submit();
      fixture.detectChanges();

      expect(update).toHaveBeenCalledTimes(1);
      expect(uploadDocument).toHaveBeenCalledWith(EDIT_ID, 'PHOTO', otherPhoto);
      expect(deleteDocument).toHaveBeenCalledTimes(1);
      expect(deleteDocument).toHaveBeenCalledWith(EDIT_ID, 'doc-foto');
      expect(uploadDocument.mock.invocationCallOrder[0]).toBeLessThan(
        deleteDocument.mock.invocationCallOrder[0],
      );
      expect(navigate).toHaveBeenCalledWith(['/veiculos', EDIT_ID]);
    });

    it('se apagar a antiga falhar, tenta de novo em silêncio e a troca não vira erro', async () => {
      deleteDocument
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
        .mockReturnValueOnce(of(void 0));
      await choose(otherPhoto);
      api().submit();
      fixture.detectChanges();

      expect(deleteDocument).toHaveBeenCalledTimes(2);
      expect(q('[data-photo-failure]')).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/veiculos', EDIT_ID]);
    });

    it('se apagar a antiga falhar sempre, a foto nova já está salva e nada é mostrado como erro', async () => {
      deleteDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      await choose(otherPhoto);
      api().submit();
      fixture.detectChanges();

      expect(deleteDocument).toHaveBeenCalledTimes(3);
      expect(q('[data-photo-failure]')).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/veiculos', EDIT_ID]);
    });

    it('remover apaga o anexo ao salvar e não envia nada', () => {
      click('[data-photo-remove]');
      expect(deleteDocument).not.toHaveBeenCalled();
      expect(preview()).toBeNull();

      api().submit();
      fixture.detectChanges();

      expect(deleteDocument).toHaveBeenCalledWith(EDIT_ID, 'doc-foto');
      expect(uploadDocument).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/veiculos', EDIT_ID]);
    });

    it('salvar sem mexer na foto não toca no anexo', () => {
      api().submit();
      fixture.detectChanges();

      expect(update).toHaveBeenCalledTimes(1);
      expect(deleteDocument).not.toHaveBeenCalled();
      expect(uploadDocument).not.toHaveBeenCalled();
    });

    it('se o ENVIO da nova falha, a foto antiga continua lá: nada é apagado', async () => {
      uploadDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      await choose(otherPhoto);
      api().submit();
      fixture.detectChanges();

      expect(update).toHaveBeenCalledTimes(1);
      expect(deleteDocument).not.toHaveBeenCalled();
      const failure = q('[data-photo-failure]')?.textContent ?? '';
      expect(failure).toContain('a foto não foi enviada');
      expect(failure).not.toContain('removida');
      expect(navigate).not.toHaveBeenCalled();

      click('[data-photo-retry]');

      // O retry envia de novo e só então apaga a antiga, uma única vez.
      expect(uploadDocument).toHaveBeenCalledTimes(2);
      expect(deleteDocument).toHaveBeenCalledTimes(1);
      expect(deleteDocument).toHaveBeenCalledWith(EDIT_ID, 'doc-foto');
      expect(update).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/veiculos', EDIT_ID]);
    });
  });

  describe('retry com resposta perdida', () => {
    it('relista os anexos: se a foto já chegou ao servidor, envia a nova e apaga a fantasma', async () => {
      await setup({ role: 'OWNER' });
      uploadDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 504 })));
      fillValidVehicle();
      await choose(photo);
      api().submit();
      fixture.detectChanges();

      listDocuments.mockReturnValue(of([{ id: 'doc-fantasma', kind: 'PHOTO' }]));
      click('[data-photo-retry]');

      expect(listDocuments).toHaveBeenCalledWith(NEW_ID);
      expect(deleteDocument).toHaveBeenCalledWith(NEW_ID, 'doc-fantasma');
      expect(uploadDocument).toHaveBeenCalledTimes(2);
      expect(navigate).toHaveBeenCalledWith(['/veiculos', NEW_ID]);
    });
  });

  describe('edição — carregamento', () => {
    it('o campo fica travado até a listagem de anexos responder', async () => {
      await setup({ role: 'OWNER', editing: true, listPending: true });
      expect(picker()?.disabled).toBe(true);
    });

    it('e destravado quando ela responde', async () => {
      await setup({ role: 'OWNER', editing: true });
      expect(picker()?.disabled).toBe(false);
    });
  });

  describe('permissões', () => {
    it('o motorista não vê o campo, não lista anexos e não tem seletor de foto', async () => {
      await setup({ role: 'DRIVER', editing: true });

      expect(q('app-vehicle-photo-field')).toBeNull();
      expect(q('[data-photo-input]')).toBeNull();
      expect(listDocuments).not.toHaveBeenCalled();
      expect(host().textContent).not.toMatch(/Foto do (veículo|carro)/);
    });

    it('sem papel conhecido o campo também não aparece (fail-closed)', async () => {
      await setup({ role: null });
      expect(q('app-vehicle-photo-field')).toBeNull();
    });

    it('dono vê o campo no cadastro', async () => {
      await setup({ role: 'OWNER' });
      expect(q('app-vehicle-photo-field')).not.toBeNull();
      expect(host().textContent).toContain(next ? 'Foto do carro' : 'Foto do veículo (opcional)');
    });
  });

  it.runIf(next)('a foto escolhida aparece no Resumo, e some dele ao remover', async () => {
    await setup({ role: 'OWNER' });
    const inSummary = () => q<HTMLImageElement>('[data-form-summary] app-vehicle-thumb img')?.src;
    const before = inSummary();
    await choose(photo);
    const tile = q<HTMLImageElement>('[data-photo-tile] [data-tile-image]')!.src;
    expect(tile).toMatch(/^blob:/);
    expect(inSummary()).toBe(tile);
    openMenu();
    q<HTMLButtonElement>('[data-photo-remove]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(inSummary()).toBe(before);
  });

  it.runIf(next)('as fotos seguem a largura do cartão, não a da janela', async () => {
    await setup({ role: 'OWNER' });
    const tiles = q('[data-photo-tile]')!.closest('ul')!;
    expect(tiles.className).toContain('next:@max-lg:grid-cols-2');
    expect(tiles.closest('[class*="@container"]')).not.toBeNull();
  });

  it.runIf(next)('travada, a foto fica apagada e sem os 3 pontos', async () => {
    const field = renderNextPhoto({ disabled: true, hasCurrent: true });
    expect(field.querySelector('app-attachment-tile')!.classList.contains('opacity-60')).toBe(true);
    expect(field.querySelector('[aria-haspopup="menu"]')).toBeNull();
    expect(field.querySelector<HTMLButtonElement>('[data-photo-tile] > button')!.disabled).toBe(true);
  });
});

function renderNextPhoto(inputs: Record<string, unknown>): HTMLElement {
  TestBed.resetTestingModule();
  return renderNext(VehiclePhotoField, inputs).nativeElement as HTMLElement;
}

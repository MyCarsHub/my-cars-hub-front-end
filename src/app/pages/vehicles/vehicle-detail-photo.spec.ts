import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, firstValueFrom, isObservable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { everyTestAsOwner } from '../../services/staff-access.testing';

import { VehicleDetail } from './vehicle-detail';
import { DocumentPreviewService } from '../../components/document-preview/document-preview.service';
import { ApiErrorService } from '../../services/api-error.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { NotificationService } from '../../services/notification.service';
import { VehiclesService } from '../../services/vehicles.service';
import { VehicleIpvaService } from '../../services/vehicle-ipva.service';
import { RentalService } from '../rentals/rental.service';
import type { Vehicle, VehicleDocument } from '../../types/vehicle.types';
import { provideUiNextOn } from '../../services/ui-next.testing';

/**
 * A foto no detalhe do veículo é a mesma da lista: o backend resolve (o anexo
 * PHOTO, senão a frente da última vistoria aprovada) e a tela só mostra. A lista
 * do card de documentos serve de aviso: enviar ou remover no slot pergunta de
 * novo ao backend.
 */
everyTestAsOwner();

describe.each([
  { look: 'visual de hoje', on: false },
  { look: 'visual novo', on: true },
])('VehicleDetail — foto do veículo ($look)', ({ on }) => {
  const VEHICLE_ID = 'veh-1';

  const vehicle = {
    id: VEHICLE_ID,
    plate: 'ABC1D23',
    type: 'CAR',
    brand: 'Fiat',
    model: 'Argo',
    yearManufacture: 2022,
    yearModel: 2022,
    hodometer: 10_000,
    status: 'AVAILABLE',
    sale: null,
  } as unknown as Vehicle;

  const doc = (id: string, kind: VehicleDocument['kind']): VehicleDocument => ({
    id,
    vehicleId: VEHICLE_ID,
    kind,
    kindLabel: kind,
    fileName: `${id}.jpg`,
    mimeType: 'image/jpeg',
    sizeBytes: 1024,
    uploadedBy: null,
    createdDate: '2026-10-29T10:00:00',
  });

  const withPhoto = (
    url: string | null,
    source: Vehicle['photoSource'] = url ? 'VEHICLE' : null,
  ): Vehicle => ({ ...vehicle, photoUrl: url, photoSource: source });

  let getOne: ReturnType<typeof vi.fn>;
  let updateStatus: ReturnType<typeof vi.fn>;
  let listDocuments: ReturnType<typeof vi.fn>;
  let documentSignedUrl: ReturnType<typeof vi.fn>;
  let uploadDocument: ReturnType<typeof vi.fn>;
  let deleteDocument: ReturnType<typeof vi.fn>;
  let previewOpen: ReturnType<typeof vi.fn>;
  let claim: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<VehicleDetail>;

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const photoButton = () => host().querySelector<HTMLButtonElement>('[data-vehicle-detail-photo]');
  const photoImg = () => host().querySelector<HTMLImageElement>('[data-vehicle-detail-photo-img]');
  const skeleton = () => host().querySelector('[data-vehicle-detail-photo-skeleton]');
  /** O cartão neutro: é para ele que a tela volta sem foto. */
  const fallbackIcon = () => host().querySelector('[data-vehicle-no-photo]');


  async function setup(): Promise<void> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [...(on ? [provideUiNextOn()] : []), 
        provideRouter([]),
        provideNoopAnimations(),
        // A seção de IPVA nunca vai à rede neste spec.
        { provide: VehicleIpvaService, useValue: { listYears: vi.fn(() => of([])) } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => VEHICLE_ID } },
            queryParamMap: of(convertToParamMap({})),
          },
        },
        {
          provide: RentalService,
          useValue: {
            list: vi.fn(() => of({ content: [], page: 0, size: 1, total: 0 })),
            getById: vi.fn(),
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            getOne,
            updateStatus,
            listDocuments,
            documentSignedUrl,
            uploadDocument,
            deleteDocument,
            getGerenciaSummary: vi.fn(() => EMPTY),
            getPendencias: vi.fn(() => of([])),
            listRentals: vi.fn(() => of({ content: [], page: 0, size: 1, total: 0 })),
          },
        },
        { provide: DocumentPreviewService, useValue: { open: previewOpen } },
        { provide: ImageCompressionService, useValue: { compress: (f: File) => Promise.resolve(f) } },
        {
          provide: NotificationService,
          useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
        },
        {
          provide: ApiErrorService,
          useValue: { claim, messageFor: (_: unknown, fallback?: string) => fallback ?? '' },
        },
      ],
    });
    fixture = TestBed.createComponent(VehicleDetail);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    getOne = vi.fn(() => of(withPhoto('https://cdn.test/foto.jpg')));
    updateStatus = vi.fn(() => of({ ...vehicle, status: 'MAINTENANCE' }));
    listDocuments = vi.fn(() => of([doc('foto', 'PHOTO')]));
    documentSignedUrl = vi.fn(() => of({ url: 'https://cdn.test/assinada.jpg', expiresInSeconds: 300 }));
    uploadDocument = vi.fn(() => of(doc('nova', 'PHOTO')));
    deleteDocument = vi.fn(() => of(void 0));
    previewOpen = vi.fn();
    claim = vi.fn();
  });

  it('pede a foto ao backend e mostra a URL que ele resolveu', async () => {
    await setup();

    expect(getOne).toHaveBeenCalledWith(VEHICLE_ID, { includePhoto: true });
    expect(photoImg()?.getAttribute('src')).toBe('https://cdn.test/foto.jpg');
    expect(photoButton()?.getAttribute('data-photo-source')).toBe('VEHICLE');
    expect(fallbackIcon()).toBeNull();
  });

  it('veículo sem foto mantém o ícone', async () => {
    getOne.mockReturnValue(of(withPhoto(null)));
    listDocuments.mockReturnValue(of([doc('crlv', 'CRLV')]));
    await setup();

    expect(photoButton()).toBeNull();
    expect(fallbackIcon()).not.toBeNull();
  });

  it('o esqueleto fica até a imagem carregar e então sai', async () => {
    await setup();

    expect(skeleton()).not.toBeNull();
    expect(photoImg()?.className).toContain('opacity-0');

    photoImg()?.dispatchEvent(new Event('load'));
    fixture.detectChanges();

    expect(skeleton()).toBeNull();
    expect(photoImg()?.className).not.toContain('opacity-0');
  });

  it('imagem que não baixa volta ao ícone, sem quadro quebrado', async () => {
    await setup();

    photoImg()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(photoButton()).toBeNull();
    expect(fallbackIcon()).not.toBeNull();
  });

  it('tocar abre o visualizador do app e pede uma URL NOVA (a da tela pode ter vencido)', async () => {
    await setup();
    getOne.mockClear();
    getOne.mockReturnValue(of(withPhoto('https://cdn.test/nova.jpg')));

    photoButton()?.click();

    expect(previewOpen).toHaveBeenCalledTimes(1);
    const request = previewOpen.mock.calls[0][0] as {
      source: () => unknown;
      title: string;
      fileName: string;
    };
    expect(request.title).toBe('Foto do veículo');
    // A página não lista mais os anexos (Documentos virou sub-página): o nome vem da placa.
    expect(request.fileName).toBe('foto-ABC-1D23');
    expect(getOne).not.toHaveBeenCalled();

    const source = request.source();
    if (!isObservable(source)) throw new Error('a origem deveria ser o carregador da URL');
    await expect(firstValueFrom(source)).resolves.toMatchObject({ url: 'https://cdn.test/nova.jpg' });
    expect(getOne).toHaveBeenCalledWith(VEHICLE_ID, { includePhoto: true });
  });

  it('o visualizador falha, em vez de abrir vazio, se a foto sumiu nesse meio-tempo', async () => {
    await setup();
    getOne.mockReturnValue(of(withPhoto(null)));

    photoButton()?.click();

    const request = previewOpen.mock.calls[0][0] as { source: () => unknown };
    const source = request.source();
    if (!isObservable(source)) throw new Error('a origem deveria ser o carregador da URL');
    await expect(firstValueFrom(source)).rejects.toThrow();
  });

  it('o botão tem nome acessível com a placa e a imagem é decorativa', async () => {
    await setup();

    expect(photoButton()?.getAttribute('aria-label')).toBe('Ampliar a foto do veículo ABC-1D23');
    expect(photoImg()?.getAttribute('alt')).toBe('');
  });

  it('venda e status respondem sem foto, e isso não apaga o quadro', async () => {
    await setup();

    (
      fixture.componentInstance as unknown as {
        transitionStatus: (t: 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE') => void;
      }
    ).transitionStatus('MAINTENANCE');
    fixture.detectChanges();

    expect(updateStatus).toHaveBeenCalledTimes(1);
    expect(photoImg()?.getAttribute('src')).toBe('https://cdn.test/foto.jpg');
  });

  describe('sem anexo PHOTO, a frente da vistoria', () => {
    const FRONT = 'https://cdn.test/frente.jpg';

    beforeEach(() => {
      getOne.mockReturnValue(of(withPhoto(FRONT, 'INSPECTION')));
      listDocuments.mockReturnValue(of([doc('crlv', 'CRLV')]));
    });

    it('mostra a mesma foto da lista, com a origem marcada', async () => {
      await setup();

      expect(photoImg()?.getAttribute('src')).toBe(FRONT);
      expect(photoButton()?.getAttribute('data-photo-source')).toBe('INSPECTION');
      expect(fallbackIcon()).toBeNull();
    });

    it('não diz que é um anexo: nome acessível e título falam da vistoria', async () => {
      await setup();

      expect(photoButton()?.getAttribute('aria-label')).toBe(
        'Ampliar a foto da vistoria do veículo ABC-1D23',
      );
      photoButton()?.click();

      const request = previewOpen.mock.calls[0][0] as { title: string; fileName: string };
      expect(request.title).toBe('Frente da última vistoria aprovada');
      expect(request.fileName).toBe('foto-ABC-1D23');
    });

    it('ampliar não usa endpoint de anexo: não existe documento para assinar', async () => {
      await setup();
      getOne.mockClear();

      photoButton()?.click();
      const request = previewOpen.mock.calls[0][0] as { source: () => unknown };
      const source = request.source();
      if (!isObservable(source)) throw new Error('a origem deveria ser o carregador da URL');
      await expect(firstValueFrom(source)).resolves.toMatchObject({ url: FRONT });

      expect(getOne).toHaveBeenCalledWith(VEHICLE_ID, { includePhoto: true });
      expect(documentSignedUrl).not.toHaveBeenCalled();
    });

  });

  /** Envia a foto pelo convite do herói (carro sem foto). */
  async function uploadPhotoInTheHero(): Promise<void> {
    const input = host().querySelector<HTMLInputElement>('[data-photo-input]')!;
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'carro.jpg', { type: 'image/jpeg' })],
      configurable: true,
    });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('foto enviada pelo herói: o backend é perguntado de novo e o quadro mostra a nova', async () => {
    getOne.mockReturnValue(of(withPhoto(null)));
    await setup();
    getOne.mockReturnValue(of(withPhoto('https://cdn.test/nova.jpg')));

    await uploadPhotoInTheHero();

    expect(uploadDocument).toHaveBeenCalledWith(VEHICLE_ID, 'PHOTO', expect.any(File));
    expect(getOne).toHaveBeenCalledTimes(2);
    expect(photoImg()?.getAttribute('src')).toBe('https://cdn.test/nova.jpg');
  });

  it('foto que falhou volta a aparecer quando o anexo muda', async () => {
    await setup();
    photoImg()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(photoButton()).toBeNull();
    getOne.mockReturnValue(of(withPhoto('https://cdn.test/nova.jpg')));

    await uploadPhotoInTheHero();

    expect(photoImg()?.getAttribute('src')).toBe('https://cdn.test/nova.jpg');
  });

  it('se a nova consulta falha, o quadro sai e o erro é reivindicado, sem toast de sobra', async () => {
    getOne.mockReturnValue(of(withPhoto(null)));
    await setup();
    const err = new HttpErrorResponse({ status: 404 });
    getOne.mockReturnValue(throwError(() => err));

    await uploadPhotoInTheHero();

    expect(claim).toHaveBeenCalledWith(err);
    expect(photoButton()).toBeNull();
    expect(fallbackIcon()).not.toBeNull();
  });
});

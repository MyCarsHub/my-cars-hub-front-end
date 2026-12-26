import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RentalInspectionCard } from './rental-inspection-card';
import { RentalProgressChecklist } from './rental-progress-checklist';
import { RentalService, RentalStateSnapshot } from '../rental.service';
import { InspectionPdfService } from '../inspection-pdf.service';
import { DriverService } from '../../../services/driver.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { InspectionsService } from '../../../services/inspections.service';
import { NotificationService } from '../../../services/notification.service';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { ImageCompressionService } from '../../../services/image-compression.service';
import { RENTAL_PHOTO_ANGLES, RentalPhotoDto } from '../../../types/rental.types';
import type { InspectionPhotoSet } from '../../../types/inspection.types';
import { signInOwner } from '../../../services/staff-access.testing';

const CAR_SET: InspectionPhotoSet = {
  vehicleType: 'CAR',
  required: RENTAL_PHOTO_ANGLES.map((a) => ({ angle: a.value, label: a.label })),
  optional: [],
};

const MOTO_SET: InspectionPhotoSet = {
  vehicleType: 'MOTORCYCLE',
  required: [
    { angle: 'FRONT', label: 'Frente' },
    { angle: 'BACK', label: 'Traseira' },
    { angle: 'LEFT', label: 'Lateral esquerda' },
    { angle: 'RIGHT', label: 'Lateral direita' },
    { angle: 'FRONT_WHEEL', label: 'Pneu dianteiro' },
    { angle: 'REAR_WHEEL', label: 'Pneu traseiro' },
    { angle: 'ENGINE', label: 'Motor' },
    { angle: 'CHAIN', label: 'Corrente e relação' },
    { angle: 'EXHAUST', label: 'Escapamento' },
    { angle: 'HANDLEBAR', label: 'Guidão, manetes e retrovisores' },
    { angle: 'DASHBOARD', label: 'Painel' },
    { angle: 'ODOMETER', label: 'Hodômetro' },
  ],
  optional: [
    { angle: 'SEAT', label: 'Banco' },
    { angle: 'TOP_CASE', label: 'Baú ou bag de entrega' },
  ],
};

/**
 * Retirada/devolução DENTRO do aluguel, com o veículo moto (V175): o card pergunta ao servidor
 * as fotos do veículo (`photo-set`) em vez de desenhar as 18 de carro.
 */
describe('RentalInspectionCard — roteiro de fotos pelo tipo do veículo', () => {
  const state = signal<RentalStateSnapshot | null>(null);
  const photoSet = vi.fn();

  function photo(angle: string) {
    return {
      id: `p-${angle}`,
      rentalId: 'rid',
      kind: 'CHECKIN',
      angle,
      mimeType: 'image/jpeg',
      sizeBytes: 1,
      signedUrl: `https://cdn.test/${angle}.jpg`,
      createdDate: '2026-12-05T12:00:00Z',
    };
  }

  function render(vehicleId: string | null) {
    const fixture = TestBed.createComponent(RentalInspectionCard);
    fixture.componentRef.setInput('rentalId', 'rid');
    fixture.componentRef.setInput('kind', 'CHECKIN');
    fixture.componentRef.setInput('vehicleId', vehicleId);
    fixture.detectChanges();
    return fixture;
  }

  const slotLabels = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('[aria-label^="Enviar foto: "]')).map((b) =>
      b.getAttribute('aria-label')?.replace('Enviar foto: ', ''),
    );
  const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ');

  beforeEach(() => {
    sessionStorage.clear();
    signInOwner();
    vi.clearAllMocks();
    state.set({
      documents: [],
      checkinPhotos: [],
      checkoutPhotos: [],
      contractSignature: null,
    } as unknown as RentalStateSnapshot);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: RentalService,
          useValue: {
            rentalState: vi.fn(() => state),
            loadRentalState: vi.fn(),
            refreshRentalState: vi.fn(),
          },
        },
        {
          provide: InspectionPdfService,
          useValue: {
            progress: signal({ message: '' }),
            generateAndUpload: vi.fn(),
            reset: vi.fn(),
          },
        },
        { provide: InspectionsService, useValue: { photoSet } },
        { provide: VehiclesService, useValue: { getOne: vi.fn() } },
        { provide: DriverService, useValue: { getOne: vi.fn() } },
        { provide: DocumentPreviewService, useValue: { open: vi.fn() } },
        { provide: NotificationService, useValue: { push: vi.fn() } },
        { provide: ImageCompressionService, useValue: { compress: vi.fn() } },
      ],
    });
  });

  afterEach(() => sessionStorage.clear());

  it('CARRO continua com os 18 quadros e "N/18"', () => {
    photoSet.mockReturnValue(of(CAR_SET));
    const fixture = render('veh-car');
    const el = fixture.nativeElement as HTMLElement;

    expect(photoSet).toHaveBeenCalledWith('veh-car');
    expect(slotLabels(el)).toEqual(RENTAL_PHOTO_ANGLES.map((a) => a.label));
    expect(text(el)).toContain('Gerar PDF do laudo (0/18)');
    expect(text(el)).not.toContain('(opcional)');
  });

  it('sem veículo informado, o roteiro de carro de sempre (18)', () => {
    const fixture = render(null);
    expect(photoSet).not.toHaveBeenCalled();
    expect(slotLabels(fixture.nativeElement as HTMLElement)).toHaveLength(18);
  });

  it('MOTO mostra 12 obrigatórias + 2 opcionais, e as opcionais não contam no "N/12"', () => {
    photoSet.mockReturnValue(of(MOTO_SET));
    state.set({
      documents: [],
      checkinPhotos: [photo('FRONT'), photo('SEAT')],
      checkoutPhotos: [],
      contractSignature: null,
    } as unknown as RentalStateSnapshot);
    const fixture = render('veh-moto');
    const el = fixture.nativeElement as HTMLElement;

    expect(slotLabels(el)).toEqual([
      ...MOTO_SET.required.map((a) => a.label),
      'Banco (opcional)',
      'Baú ou bag de entrega (opcional)',
    ]);
    expect(text(el)).toContain('Gerar PDF do laudo (1/12)');
    expect(slotLabels(el)).not.toContain('Porta-malas');
  });

  it('MOTO: foto de ângulo fora do roteiro não some — vai para o fim e não conta', () => {
    photoSet.mockReturnValue(of(MOTO_SET));
    state.set({
      documents: [],
      checkinPhotos: [photo('FRONT'), photo('TRUNK')],
      checkoutPhotos: [],
      contractSignature: null,
    } as unknown as RentalStateSnapshot);
    const fixture = render('veh-moto');
    const el = fixture.nativeElement as HTMLElement;

    const labels = slotLabels(el);
    expect(labels).toHaveLength(15);
    expect(labels[14]).toBe('Porta-malas (fora do roteiro)');
    expect(text(el)).toContain('Gerar PDF do laudo (1/12)');
    const outside = el.querySelector<HTMLButtonElement>(
      '[aria-label="Enviar foto: Porta-malas (fora do roteiro)"]',
    )!;
    expect(outside.disabled).toBe(true);
  });

  it('falha ao perguntar o roteiro: o carro fica como sempre (18) e há "Tentar novamente"', () => {
    photoSet.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 503, statusText: 'Unavailable' })),
    );
    const fixture = render('veh-moto');
    const el = fixture.nativeElement as HTMLElement;

    expect(slotLabels(el)).toEqual(RENTAL_PHOTO_ANGLES.map((a) => a.label));
    expect(text(el)).toContain('Gerar PDF do laudo (0/18)');
    expect(el.querySelector('[data-route-error]')).not.toBeNull();

    photoSet.mockReturnValueOnce(of(MOTO_SET));
    (
      Array.from(el.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Tentar novamente'),
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(slotLabels(el)).toHaveLength(14);
    expect(slotLabels(el)).toContain('Banco (opcional)');
    expect(el.querySelector('[data-route-error]')).toBeNull();
  });
});

describe('RentalProgressChecklist — contagem pelo roteiro do veículo', () => {
  const state = signal<RentalStateSnapshot | null>(null);
  const photoSet = vi.fn();

  function photos(angles: readonly string[]) {
    return angles.map((angle) => ({ angle }) as unknown as RentalPhotoDto);
  }

  function checkinStep(vehicleId: string | null) {
    const fixture = TestBed.createComponent(RentalProgressChecklist);
    fixture.componentRef.setInput('rentalId', 'rid');
    fixture.componentRef.setInput('vehicleId', vehicleId);
    fixture.componentRef.setInput('status', 'RESERVED');
    fixture.detectChanges();
    const steps = (
      fixture.componentInstance as unknown as {
        steps: () => Array<{ key: string; badge: unknown; description: string }>;
      }
    ).steps();
    return steps.find((step) => step.key === 'CHECKIN')!;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: RentalService,
          useValue: {
            rentalState: vi.fn(() => state),
            rentalStateFailed: vi.fn(() => signal(false)),
            loadRentalState: vi.fn(),
            refreshRentalState: vi.fn(),
          },
        },
        { provide: InspectionsService, useValue: { photoSet } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
      ],
    });
  });

  it('MOTO com as 12 obrigatórias e nenhuma opcional: "12/12 fotos", verde', () => {
    photoSet.mockReturnValue(of(MOTO_SET));
    state.set({
      documents: [],
      checkinPhotos: photos(MOTO_SET.required.map((a) => a.angle)),
      checkoutPhotos: [],
      contractSignature: null,
    });
    const checkin = checkinStep('veh-moto');
    expect(checkin.badge).toEqual({ label: '12/12 fotos', tone: 'emerald' });
    expect(checkin.description).toContain('12 de 12 fotos enviadas');
  });

  it('MOTO: opcional não conta — 11 obrigatórias + banco + baú é "11/12"', () => {
    photoSet.mockReturnValue(of(MOTO_SET));
    state.set({
      documents: [],
      checkinPhotos: photos([
        ...MOTO_SET.required.slice(0, 11).map((a) => a.angle),
        'SEAT',
        'TOP_CASE',
      ]),
      checkoutPhotos: [],
      contractSignature: null,
    });
    expect(checkinStep('veh-moto').badge).toEqual({ label: '11/12 fotos', tone: 'amber' });
  });

  it('CARRO continua "N/18", contando as fotos como sempre', () => {
    photoSet.mockReturnValue(of(CAR_SET));
    state.set({
      documents: [],
      checkinPhotos: photos(['FRONT', 'BACK', 'LEFT']),
      checkoutPhotos: [],
      contractSignature: null,
    });
    expect(checkinStep('veh-car').badge).toEqual({ label: '3/18 fotos', tone: 'amber' });
  });
});

describe('InspectionPdfService — ordem do laudo do aluguel', () => {
  type Order = (
    photos: RentalPhotoDto[],
    angles: ReadonlyArray<{ value: string; label: string }>,
    custom: boolean,
  ) => Array<{ label: string }>;

  function order(): Order {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    const service = TestBed.inject(InspectionPdfService) as unknown as { orderPhotos: Order };
    return service.orderPhotos.bind(service);
  }

  const list = (angles: readonly string[]) =>
    angles.map((angle) => ({ angle }) as unknown as RentalPhotoDto);

  it('MOTO: roteiro primeiro e a foto fora do roteiro no fim, nunca descartada', () => {
    const angles = [...MOTO_SET.required, ...MOTO_SET.optional].map((a) => ({
      value: a.angle,
      label: a.label,
    }));
    const out = order()(list(['TRUNK', 'CHAIN', 'FRONT']), angles, true);
    expect(out.map((o) => o.label)).toEqual(['Frente', 'Corrente e relação', 'Porta-malas']);
  });

  it('CARRO (sem roteiro do card): exatamente como antes, só os 14', () => {
    const out = order()(list(['BACK', 'FRONT_LEFT_PANEL', 'FRONT']), RENTAL_PHOTO_ANGLES, false);
    expect(out.map((o) => o.label)).toEqual(['Frente', 'Traseira']);
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InspectionCapture } from './inspection-capture';
import { InspectionsService } from '../../services/inspections.service';
import { ImageCompressionService } from '../../services/image-compression.service';
import { SessionService } from '../../services/session.service';
import { ApiErrorService } from '../../services/api-error.service';
import type { Inspection, InspectionPhoto } from '../../types/inspection.types';
import { buildFrames, photoProgress } from './inspection-view';
import { requiredTotalOf } from './angle-label';
import { angleGuide } from './driver/driver-inspection-guide';

/**
 * Vistoria de MOTO (V175) — pedido do dono: "coloquei veículo como moto, as coisas devem
 * aparecer adaptadas para ela". Nenhum ajuste novo: o tipo do veículo decide.
 *
 * Dois lados, e os dois tem prova aqui:
 *  - CARRO segue o proprio roteiro (14 de antes das diagonais, 18 desde a V186);
 *  - MOTO mostra as 12 obrigatorias + 2 opcionais, e as opcionais nunca seguram o envio.
 *
 * As listas abaixo sao a forma REAL do servidor: `requiredAngles` chega em ordem ALFABETICA
 * (e como o retrato e guardado), e a tela e quem poe a moto na ordem do roteiro.
 */

const CAR_DIAGONALS = ['FRONT_LEFT_CORNER', 'FRONT_RIGHT_CORNER', 'REAR_LEFT_CORNER', 'REAR_RIGHT_CORNER'];

const CAR_REQUIRED_ALPHA = [
  'BACK',
  'DASHBOARD',
  'ENGINE',
  'FRONT',
  'FRONT_LEFT_TIRE',
  'FRONT_RIGHT_TIRE',
  'FRONT_SEAT',
  'LEFT',
  'ODOMETER',
  'REAR_LEFT_TIRE',
  'REAR_RIGHT_TIRE',
  'REAR_SEAT',
  'RIGHT',
  'TRUNK',
];

const MOTO_REQUIRED_ALPHA = [
  'BACK',
  'CHAIN',
  'DASHBOARD',
  'ENGINE',
  'EXHAUST',
  'FRONT',
  'FRONT_WHEEL',
  'HANDLEBAR',
  'LEFT',
  'ODOMETER',
  'REAR_WHEEL',
  'RIGHT',
];

const MOTO_ROUTE_LABELS = [
  'Frente',
  'Traseira',
  'Lateral esquerda',
  'Lateral direita',
  'Pneu dianteiro',
  'Pneu traseiro',
  'Motor',
  'Corrente e relação',
  'Escapamento',
  'Guidão, manetes e retrovisores',
  'Painel',
  'Hodômetro',
];

const CAR_ROUTE_LABELS = [
  'Frente',
  'Traseira',
  'Lateral esquerda',
  'Lateral direita',
  'Pneu dianteiro esquerdo',
  'Pneu dianteiro direito',
  'Pneu traseiro esquerdo',
  'Pneu traseiro direito',
  'Motor',
  'Porta-malas',
  'Painel',
  'Hodômetro',
  'Banco dianteiro',
  'Banco traseiro',
];

function photo(angle: string): InspectionPhoto {
  return {
    id: `ph-${angle}`,
    inspectionId: 'insp-1',
    angle,
    mimeType: 'image/jpeg',
    sizeBytes: 1000,
    signedUrl: `https://cdn.test/${angle}.jpg`,
    createdDate: '2026-12-05T12:00:00Z',
  };
}

describe('Vistoria de moto — o que a tela conta e desenha', () => {
  describe('photoProgress (a linha da lista)', () => {
    it('CARRO: 14 de total, e o feito e o photoCount de sempre', () => {
      expect(
        photoProgress({
          photoCount: 9,
          vehicleType: 'CAR',
          requiredAngles: CAR_REQUIRED_ALPHA,
          capturedAngles: CAR_REQUIRED_ALPHA.slice(0, 9),
        }),
      ).toEqual({ got: 9, total: 14, incomplete: true });
    });

    it('MOTO: 12 de total; foto opcional nao conta como obrigatoria feita', () => {
      expect(
        photoProgress({
          // 11 obrigatorias + banco + bau = 13 fotos no servidor
          photoCount: 13,
          vehicleType: 'MOTORCYCLE',
          requiredAngles: MOTO_REQUIRED_ALPHA,
          capturedAngles: [...MOTO_REQUIRED_ALPHA.slice(0, 11), 'SEAT', 'TOP_CASE'],
        }),
      ).toEqual({ got: 11, total: 12, incomplete: true });
    });

    it('MOTO completa sem nenhuma opcional e "completa"', () => {
      expect(
        photoProgress({
          photoCount: 12,
          vehicleType: 'MOTORCYCLE',
          requiredAngles: MOTO_REQUIRED_ALPHA,
          capturedAngles: MOTO_REQUIRED_ALPHA,
        }),
      ).toEqual({ got: 12, total: 12, incomplete: false });
    });

    it('MOTO sem lista nunca cai nos 14 de carro: o total e o catalogo da moto', () => {
      expect(photoProgress({ photoCount: 3, vehicleType: 'MOTORCYCLE' })?.total).toBe(12);
      expect(requiredTotalOf({ vehicleType: 'MOTORCYCLE' })).toBe(12);
    });

    it('a vistoria LEGADA (sem lista e sem tipo) e de carro: 18 em andamento', () => {
      expect(photoProgress({ photoCount: 3 })?.total).toBe(18);
      expect(requiredTotalOf({})).toBe(18);
    });

    it('carro sem lista ja enviada antes das diagonais fica nos 14 de antes', () => {
      const old = CAR_REQUIRED_ALPHA;
      expect(
        photoProgress({
          photoCount: 14,
          vehicleType: 'CAR',
          capturedAngles: old,
          status: 'APPROVED',
        }),
      ).toEqual({ got: 14, total: 14, incomplete: false });
      expect(
        requiredTotalOf({ vehicleType: 'CAR', capturedAngles: [...old, 'REAR_LEFT_CORNER'], status: 'APPROVED' }),
      ).toBe(18);
    });

    it('CARRO com roteiro proprio conta sobre ele (14 de antes das diagonais, 12 da empresa)', () => {
      const twelve = CAR_REQUIRED_ALPHA.slice(0, 12);
      expect(
        photoProgress({
          photoCount: 12,
          vehicleType: 'CAR',
          requiredAngles: twelve,
          capturedAngles: twelve,
        }),
      ).toEqual({ got: 12, total: 12, incomplete: false });
      expect(requiredTotalOf({ vehicleType: 'CAR', requiredAngles: CAR_REQUIRED_ALPHA })).toBe(14);
    });
  });

  describe('buildFrames (os quadros do detalhe)', () => {
    it('CARRO: os 14 quadros na ordem de sempre, nenhum opcional', () => {
      const frames = buildFrames([], CAR_REQUIRED_ALPHA, false, {
        vehicleType: 'CAR',
        optionalAngles: [],
      });
      expect(frames.map((f) => f.label)).toEqual(CAR_ROUTE_LABELS);
      expect(frames.some((f) => f.optional)).toBe(false);
    });

    it('MOTO: 12 obrigatorias na ordem do roteiro + 2 opcionais marcadas no fim', () => {
      const frames = buildFrames([photo('SEAT')], MOTO_REQUIRED_ALPHA, false, {
        vehicleType: 'MOTORCYCLE',
        optionalAngles: ['SEAT', 'TOP_CASE'],
      });
      expect(frames.filter((f) => !f.optional).map((f) => f.label)).toEqual(MOTO_ROUTE_LABELS);
      expect(frames.filter((f) => f.optional).map((f) => f.label)).toEqual([
        'Banco (opcional)',
        'Baú ou bag de entrega (opcional)',
      ]);
      expect(frames.find((f) => f.angle === 'SEAT')?.hasPhoto).toBe(true);
      expect(frames.find((f) => f.angle === 'TOP_CASE')?.hasPhoto).toBe(false);
    });
  });

  describe('guia do motorista', () => {
    it('fala da MOTO na moto e do CARRO no carro', () => {
      expect(angleGuide('FRONT', 'Frente', 'MOTORCYCLE').frame).toBe('a frente da moto');
      expect(angleGuide('CHAIN', 'Corrente e relação', 'MOTORCYCLE').frame).toBe(
        'a corrente e a relação',
      );
      expect(angleGuide('FRONT', 'Frente', 'CAR').frame).toBe('a frente do carro');
      expect(angleGuide('FRONT', 'Frente').frame).toBe('a frente do carro');
    });
  });
});

describe('Vistoria de moto — captura', () => {
  let role: string;
  let getOne: ReturnType<typeof vi.fn>;

  const base: Inspection = {
    id: 'insp-1',
    companyId: 'co-1',
    vehicleId: 'veh-1',
    rentalId: null,
    kind: 'FLEET',
    performedBy: 'user-1',
    performedAt: '2026-12-05T12:00:00Z',
    requiredAngles: [],
    capturedAngles: [],
    status: 'PENDING',
  };

  /** Vistoria PERIODICA (frota, sem aluguel) de uma moto — a lista vem da propria vistoria. */
  const motoPeriodic: Inspection = {
    ...base,
    vehicleType: 'MOTORCYCLE',
    requiredAngles: MOTO_REQUIRED_ALPHA,
    optionalAngles: ['SEAT', 'TOP_CASE'],
  };

  const car: Inspection = {
    ...base,
    vehicleType: 'CAR',
    requiredAngles: CAR_REQUIRED_ALPHA,
    optionalAngles: [],
  };

  function open(detail: Inspection): ComponentFixture<InspectionCapture> {
    TestBed.resetTestingModule();
    getOne = vi.fn().mockReturnValue(of(detail));
    const photoSet = vi.fn();
    TestBed.configureTestingModule({
      imports: [InspectionCapture],
      providers: [
        provideRouter([]),
        ApiErrorService,
        {
          provide: InspectionsService,
          useValue: {
            getOne,
            photoSet,
            photos: vi.fn().mockReturnValue(of([])),
            create: vi.fn(),
            uploadPhoto: vi.fn(),
            submit: vi.fn(),
            recapture: vi.fn(),
          },
        },
        { provide: ImageCompressionService, useValue: { compress: vi.fn() } },
        { provide: SessionService, useValue: { getCompanyRoleFromToken: () => role } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ id: 'insp-1' }),
              queryParamMap: convertToParamMap({}),
            },
            paramMap: of(convertToParamMap({ id: 'insp-1' })),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(InspectionCapture);
    fixture.detectChanges();
    // O motorista leva 403 na rota do catalogo: a captura NUNCA depende dela.
    expect(photoSet).not.toHaveBeenCalled();
    return fixture;
  }

  const el = (f: ComponentFixture<InspectionCapture>) => f.nativeElement as HTMLElement;
  const q = (f: ComponentFixture<InspectionCapture>, selector: string) =>
    el(f).querySelector<HTMLElement>(selector);
  const text = (f: ComponentFixture<InspectionCapture>, selector: string) =>
    q(f, selector)?.textContent?.replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    role = 'DRIVER';
  });

  describe('motorista, vistoria periodica de MOTO', () => {
    it('comeca na Frente, "Foto 1 de 12", com o guia da moto', () => {
      const fixture = open(motoPeriodic);
      expect(text(fixture, '[data-wizard-step]')).toBe('Foto 1 de 12');
      expect(text(fixture, '[data-wizard-angle]')).toBe('Frente');
      expect(el(fixture).textContent).toContain('Enquadre a frente da moto dentro das marcas');
      expect(q(fixture, '[data-wizard-skip]')).toBeNull();
      // A barra e o "N de total": so as 12 obrigatorias, nenhum segmento de opcional.
      const bar = q(fixture, '[role="progressbar"]')!;
      expect(bar.getAttribute('aria-valuemax')).toBe('12');
      expect(bar.children.length).toBe(12);
    });

    it('reaberta com uma obrigatoria faltando, vai direto para ela', () => {
      const fixture = open({
        ...motoPeriodic,
        capturedAngles: MOTO_REQUIRED_ALPHA.filter((a) => a !== 'CHAIN'),
      });
      expect(text(fixture, '[data-wizard-angle]')).toBe('Corrente e relação');
      expect(text(fixture, '[data-wizard-step]')).toBe('Foto 8 de 12');
    });

    it('reaberta com as 12 obrigatorias feitas vai ao hodometro; a opcional nao segura', () => {
      const fixture = open({ ...motoPeriodic, capturedAngles: MOTO_REQUIRED_ALPHA });
      expect(q(fixture, '[data-wizard-km]')).not.toBeNull();

      const km = q(fixture, '[data-wizard-km]') as HTMLInputElement;
      km.value = '1200';
      km.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      q(fixture, '[data-wizard-continue]')!.click();
      fixture.detectChanges();

      // Na revisao, a opcional sem foto aparece como "Sem foto"; o toque abre o passo dela.
      const optionalTiles = el(fixture).querySelectorAll<HTMLElement>(
        '[data-review-tile-optional]',
      );
      expect(optionalTiles).toHaveLength(2);
      optionalTiles[0].click();
      fixture.detectChanges();
      expect(text(fixture, '[data-wizard-step]')).toBe('Foto opcional');
      expect(text(fixture, '[data-wizard-angle]')).toBe('Banco (opcional)');

      q(fixture, '[data-wizard-skip]')!.click();
      fixture.detectChanges();
      expect(text(fixture, '[data-wizard-angle]')).toBe('Baú ou bag de entrega (opcional)');

      q(fixture, '[data-wizard-skip]')!.click();
      fixture.detectChanges();
      // Pulou as duas: volta a revisao, com "Enviar vistoria" liberado.
      expect(q(fixture, '[data-review-grid]')).not.toBeNull();
      expect((q(fixture, '[data-wizard-send]') as HTMLButtonElement).disabled).toBe(false);
    });

    it('o hodometro fala do painel da MOTO', () => {
      role = 'OWNER';
      const fixture = open({ ...motoPeriodic, capturedAngles: MOTO_REQUIRED_ALPHA });
      expect(el(fixture).textContent).toContain('Digite o número que aparece no painel da moto.');
    });
  });

  describe('motorista, CARRO continua igual', () => {
    it('"Foto 1 de 14", sem foto opcional e sem "Pular"', () => {
      const fixture = open(car);
      expect(text(fixture, '[data-wizard-step]')).toBe('Foto 1 de 14');
      expect(q(fixture, '[data-wizard-skip]')).toBeNull();
      expect(q(fixture, '[role="progressbar"]')!.children.length).toBe(14);
      expect(el(fixture).textContent).not.toContain('(opcional)');
      expect(q(fixture, '[data-corner-diagram]')).toBeNull();
    });

    it('CARRO de 18 (V186): depois dos 4 lados vem a diagonal, com o carro visto de cima', () => {
      const fixture = open({
        ...car,
        requiredAngles: [...CAR_REQUIRED_ALPHA, ...CAR_DIAGONALS],
        capturedAngles: ['FRONT', 'BACK', 'LEFT', 'RIGHT'],
      });
      expect(text(fixture, '[data-wizard-step]')).toBe('Foto 5 de 18');
      expect(text(fixture, '[data-wizard-angle]')).toBe('Frente + lateral esquerda');
      expect(el(fixture).textContent).toContain('Enquadre a frente e a lateral esquerda dentro das marcas');
      expect(q(fixture, '[data-corner-diagram] svg')?.getAttribute('aria-label')).toBe(
        'Carro visto de cima, com a posição da pessoa no canto dianteiro esquerdo',
      );
    });
  });

  describe('dono, grade da captura', () => {
    beforeEach(() => {
      role = 'OWNER';
    });

    it('MOTO: 14 quadros (12 + 2 opcionais), contagem sobre 12, completa sem as opcionais', () => {
      const fixture = open({ ...motoPeriodic, capturedAngles: MOTO_REQUIRED_ALPHA });
      const labels = Array.from(
        el(fixture).querySelectorAll(
          '[aria-label^="Refazer foto: "], [aria-label^="Fotografar: "]',
        ),
      ).map((b) => b.getAttribute('aria-label'));
      expect(labels).toHaveLength(14);
      expect(labels.filter((l) => l?.includes('(opcional)'))).toEqual([
        'Fotografar: Banco (opcional)',
        'Fotografar: Baú ou bag de entrega (opcional)',
      ]);
      expect(el(fixture).textContent?.replace(/\s+/g, ' ')).toContain('12 de 12 fotos');
      expect(el(fixture).textContent).toContain('completa');
    });

    it('CARRO: 14 quadros e "N de 14 fotos", como sempre', () => {
      const fixture = open({ ...car, capturedAngles: ['FRONT'] });
      const buttons = el(fixture).querySelectorAll(
        '[aria-label^="Refazer foto: "], [aria-label^="Fotografar: "]',
      );
      expect(buttons).toHaveLength(14);
      expect(el(fixture).textContent?.replace(/\s+/g, ' ')).toContain('1 de 14 fotos');
      expect(el(fixture).textContent).not.toContain('(opcional)');
    });
  });
});

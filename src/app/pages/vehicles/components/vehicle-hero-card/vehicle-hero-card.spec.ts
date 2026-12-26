import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MAX_PHOTO_BYTES } from '../../../../components/documents/document-file-rules';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocumentPreviewService } from '../../../../components/document-preview/document-preview.service';
import { ApiErrorService } from '../../../../services/api-error.service';
import { ImageCompressionService } from '../../../../services/image-compression.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import type { Vehicle, VehiclePhotoSource } from '../../../../types/vehicle.types';
import { VehicleHeroCard } from './vehicle-hero-card';
import { heroSpecs } from './vehicle-hero.model';
import { provideUiNextOn } from '../../../../services/ui-next.testing';
import { everyTestAsOwner } from '../../../../services/staff-access.testing';

everyTestAsOwner();

const VEHICLE: Vehicle = {
  id: 'veh-1',
  companyId: 'co-1',
  plate: 'RTA4B21',
  type: 'CAR',
  brand: 'Fiat',
  model: 'Argo',
  yearManufacture: 2023,
  yearModel: 2024,
  chassis: null,
  hodometer: 48_210,
  licensingExpiration: null,
  renavam: null,
  color: 'Prata',
  purchaseDate: null,
  purchasePrice: null,
  ipvaAmount: null,
  ipvaDueDate: null,
  ipvaStatus: null,
  ipvaExpired: false,
  status: 'AVAILABLE',
  fuel: 'FLEX',
  activeFinancing: null,
  sale: null,
  createdDate: '2026-03-02',
  modifyDate: null,
  transmission: 'AUTOMATIC',
  fipe: {
    code: '005340-6',
    price: 7_140_000,
    referenceMonth: '2026-12',
    checkedAt: '2026-12-19T10:00:00',
  },
};

/** `Intl` escreve o espaço do "R$" como NBSP; a conta aqui é do texto, não do espaço. */
const plain = (s: string | null | undefined): string => (s ?? '').replace(/\s/g, ' ').trim();

describe('heroSpecs', () => {
  it('KM, Combustível, Câmbio e FIPE, nesta ordem e com o texto do canvas', () => {
    const specs = heroSpecs(VEHICLE);
    expect(specs.map((s) => s.label)).toEqual(['Hodômetro', 'Combustível', 'Câmbio', 'FIPE']);
    expect(specs.map((s) => plain(String(s.value)))).toEqual([
      '48.210 km',
      'Flex',
      'Automático',
      'R$ 71.400,00',
    ]);
  });

  it.each([
    ['MANUAL', 'Manual'],
    ['AUTOMATIC', 'Automático'],
    ['CVT', 'CVT'],
    ['AUTOMATED', 'Automatizado'],
  ] as const)('câmbio %s vira "%s"', (transmission, label) => {
    expect(heroSpecs({ ...VEHICLE, transmission })[2].value).toBe(label);
  });

  it('o que não foi informado fica nulo, e a faixa mostra traço', () => {
    const specs = heroSpecs({ ...VEHICLE, fuel: null, transmission: null, fipe: null });
    expect(specs.slice(1).map((s) => s.value)).toEqual([null, null, null]);
    // Resposta antiga, sem os campos novos, também não inventa nada.
    const { transmission: _t, fipe: _f, ...old } = VEHICLE;
    expect(
      heroSpecs(old)
        .slice(2)
        .map((s) => s.value),
    ).toEqual([null, null]);
  });

  it('FIPE só formata os centavos que vieram: catálogo sem o carro (price nulo) é traço', () => {
    expect(heroSpecs({ ...VEHICLE, fipe: { ...VEHICLE.fipe!, price: null } })[3].value).toBeNull();
    expect(
      plain(String(heroSpecs({ ...VEHICLE, fipe: { ...VEHICLE.fipe!, price: 1 } })[3].value)),
    ).toBe('R$ 0,01');
  });
});

@Component({
  imports: [VehicleHeroCard],
  template: `
    <app-vehicle-hero-card
      [vehicle]="vehicle()"
      [sold]="sold()"
      [photo]="photo()"
      [showPhoto]="showPhoto()"
      plate="RTA-4B21"
      (photoAdded)="added = added + 1"
    />
  `,
})
class Host {
  readonly vehicle = signal<Vehicle>(VEHICLE);
  readonly sold = signal(false);
  readonly photo = signal<{ url: string; source: VehiclePhotoSource } | null>(null);
  readonly showPhoto = signal(false);
  added = 0;
}

describe.each([
  { look: 'visual de hoje', on: false },
  { look: 'visual novo', on: true },
])('VehicleHeroCard ($look)', ({ on }) => {
  let uploadDocument: ReturnType<typeof vi.fn>;
  let compress: ReturnType<typeof vi.fn>;
  let listDocuments: ReturnType<typeof vi.fn>;
  let deleteDocument: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    uploadDocument = vi.fn(() => of({ id: 'doc-1' }));
    compress = vi.fn((f: File) => Promise.resolve(f));
    listDocuments = vi.fn(() => of([]));
    deleteDocument = vi.fn(() => of(void 0));
    TestBed.configureTestingModule({
      providers: [
        ...(on ? [provideUiNextOn()] : []),
        provideRouter([]),
        { provide: VehiclesService, useValue: { uploadDocument, listDocuments, deleteDocument } },
        { provide: ImageCompressionService, useValue: { compress } },
        { provide: DocumentPreviewService, useValue: { open: vi.fn() } },
        { provide: ApiErrorService, useValue: { messageFor: (_: unknown, f: string) => f } },
      ],
    });
  });

  function render(init: (h: Host) => void = () => undefined) {
    const fixture = TestBed.createComponent(Host);
    init(fixture.componentInstance);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      root,
      upload: () => root.querySelector<HTMLButtonElement>('[data-photo-upload]'),
      photo: () => root.querySelector('[data-vehicle-detail-photo]'),
      noPhoto: () => root.querySelector('[data-vehicle-no-photo]'),
    };
  }

  it('o cartão tem o h1 com o ano, a placa e o status, e "Vendido" só no vendido', () => {
    const { fixture, root } = render();
    if (on) {
      // Visual novo: o nome, a placa e o status são do cabeçalho da página, uma vez só.
      expect(root.querySelector('h1')).toBeNull();
      expect(root.querySelector('app-plate-chip')).toBeNull();
      expect(root.querySelector('[data-vehicle-status]')).toBeNull();
      return;
    }
    expect(plain(root.querySelector('h1')?.textContent)).toBe('Fiat Argo 2024');
    expect(root.textContent).toContain('Prata · 2023/2024');
    expect(plain(root.querySelector('app-plate-chip')?.textContent)).toBe('RTA-4B21');
    expect(plain(root.querySelector('[data-vehicle-status]')?.textContent)).toBe('Disponível');
    expect(root.textContent).not.toContain('Vendido');
    fixture.componentInstance.sold.set(true);
    fixture.detectChanges();
    expect(root.textContent).toContain('Vendido');
  });

  it('com foto: mostra a foto, sem marcação de upload', () => {
    const { upload, photo } = render((h) => {
      h.photo.set({ url: 'https://cdn.test/foto.jpg', source: 'VEHICLE' });
      h.showPhoto.set(true);
    });
    expect(photo()).not.toBeNull();
    expect(upload()).toBeNull();
  });

  it('sem foto: a área vira "Adicionar foto", com nome acessível e a marcação do campo de foto', () => {
    const { upload } = render();
    expect(upload()?.textContent).toContain('Adicionar foto');
    expect(upload()?.getAttribute('aria-label')).toBe('Adicionar foto do veículo');
    // A mesma marcação do app-vehicle-photo-field: superfície rebaixada, sem borda.
    expect(upload()?.className).toContain('bg-surface-sunken');
    expect(upload()?.className).not.toMatch(/\bborder/);
    expect(upload()?.textContent).toContain('Toque para enviar ou arraste a imagem');
    expect(upload()?.textContent).toContain('JPG, PNG ou WebP');
  });

  it('vendido sem foto: só consulta, sem marcação de upload', () => {
    const { upload, noPhoto } = render((h) => h.sold.set(true));
    expect(upload()).toBeNull();
    expect(noPhoto()?.textContent).toContain('Sem foto');
  });

  it('foto que existe mas não baixou não oferece upload: seria um segundo anexo', () => {
    const { upload, noPhoto } = render((h) =>
      h.photo.set({ url: 'https://cdn.test/foto.jpg', source: 'VEHICLE' }),
    );
    expect(upload()).toBeNull();
    expect(noPhoto()?.textContent).toContain('Sem foto');
  });

  it('escolher a imagem envia o anexo PHOTO e avisa a página', async () => {
    const { fixture, root } = render();
    const input = root.querySelector<HTMLInputElement>('[data-photo-input]')!;
    const file = new File(['x'], 'carro.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(uploadDocument).toHaveBeenCalledWith('veh-1', 'PHOTO', file);
    expect(fixture.componentInstance.added).toBe(1);
  });

  async function pick(
    fixture: { whenStable(): Promise<unknown>; detectChanges(): void },
    root: HTMLElement,
  ): Promise<File> {
    const input = root.querySelector<HTMLInputElement>('[data-photo-input]')!;
    const file = new File(['x'], 'carro.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    return file;
  }

  it('o servidor recusa: a mensagem fica no cartão, a área volta a aceitar e a página não é avisada', async () => {
    uploadDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { fixture, root, upload } = render();
    await pick(fixture, root);

    expect(uploadDocument).toHaveBeenCalledTimes(1);
    expect(root.querySelector('app-alert-banner')?.textContent).toContain(
      'Não foi possível enviar a foto.',
    );
    expect(upload()?.disabled).toBe(false);
    expect(fixture.componentInstance.added).toBe(0);
  });

  it('acima do teto depois de comprimir: recusa na tela com o tamanho, sem ir ao servidor', async () => {
    compress.mockResolvedValue({ size: MAX_PHOTO_BYTES + 1, name: 'grande.jpg' } as File);
    const { fixture, root, upload } = render();
    await pick(fixture, root);

    expect(compress).toHaveBeenCalledTimes(1);
    expect(uploadDocument).not.toHaveBeenCalled();
    expect(root.querySelector('app-alert-banner')?.textContent).toContain('e o limite é 10 MB');
    expect(upload()?.disabled).toBe(false);
  });

  it('Trocar foto: a nova é gravada primeiro, depois os outros PHOTO saem; a atual fica', async () => {
    listDocuments.mockReturnValue(
      of([
        { id: 'old', kind: 'PHOTO' },
        { id: 'doc-1', kind: 'PHOTO' },
        { id: 'crlv', kind: 'CRLV' },
      ]),
    );
    const { fixture, root } = render((h) => {
      h.photo.set({ url: 'https://cdn.test/foto.jpg', source: 'VEHICLE' });
      h.showPhoto.set(true);
    });
    const input = root.querySelector<HTMLInputElement>('[data-photo-input]')!;
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    const card = fixture.debugElement.children[0].componentInstance as VehicleHeroCard;
    card.pickPhoto();
    expect(click).toHaveBeenCalledTimes(1);

    const file = new File(['x'], 'nova.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(uploadDocument).toHaveBeenCalledWith('veh-1', 'PHOTO', file);
    expect(deleteDocument.mock.calls).toEqual([['veh-1', 'old']]);
    expect(fixture.componentInstance.added).toBe(1);
  });

  /** Troca de foto: o cartão já tem uma, e o seletor recebe a nova. */
  async function swap(): Promise<ReturnType<typeof render>> {
    const rendered = render((h) => {
      h.photo.set({ url: 'https://cdn.test/foto.jpg', source: 'VEHICLE' });
      h.showPhoto.set(true);
    });
    await pick(rendered.fixture, rendered.root);
    return rendered;
  }

  it('troca com envio recusado: nada é lido nem apagado, e a falha aparece', async () => {
    uploadDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { fixture, root } = await swap();

    expect(listDocuments).not.toHaveBeenCalled();
    expect(deleteDocument).not.toHaveBeenCalled();
    expect(root.querySelector('app-alert-banner')?.textContent).toContain(
      'Não foi possível enviar a foto.',
    );
    expect(fixture.componentInstance.added).toBe(0);
  });

  it('troca com a antiga que não sai: a nova vale, e o cartão avisa em uma frase', async () => {
    listDocuments.mockReturnValue(
      of([
        { id: 'old', kind: 'PHOTO' },
        { id: 'doc-1', kind: 'PHOTO' },
      ]),
    );
    deleteDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { fixture, root } = await swap();

    expect(deleteDocument).toHaveBeenCalledWith('veh-1', 'old');
    expect(fixture.componentInstance.added).toBe(1);
    expect(root.querySelector('app-alert-banner')?.textContent?.trim()).toBe(
      'A foto nova foi salva, mas a antiga não pôde ser removida.',
    );
  });

  it('troca com a lista que não lê: mesmo aviso, sem apagar às cegas', async () => {
    listDocuments.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const { fixture, root } = await swap();

    expect(deleteDocument).not.toHaveBeenCalled();
    expect(fixture.componentInstance.added).toBe(1);
    expect(root.querySelector('app-alert-banner')?.textContent).toContain('a antiga não pôde');
  });

  it('vendido: Trocar foto não abre o seletor', () => {
    const { fixture, root } = render((h) => {
      h.sold.set(true);
      h.photo.set({ url: 'https://cdn.test/foto.jpg', source: 'VEHICLE' });
    });
    const input = root.querySelector<HTMLInputElement>('[data-photo-input]')!;
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    (fixture.debugElement.children[0].componentInstance as VehicleHeroCard).pickPhoto();
    expect(click).not.toHaveBeenCalled();
  });

  it('soltar a imagem na área envia como o seletor', async () => {
    const { fixture, upload } = render();
    const file = new File(['x'], 'carro.jpg', { type: 'image/jpeg' });
    const drop = new Event('drop', { cancelable: true }) as Event & { dataTransfer: unknown };
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    upload()!.dispatchEvent(drop);
    await fixture.whenStable();
    expect(drop.defaultPrevented).toBe(true);
    expect(uploadDocument).toHaveBeenCalledWith('veh-1', 'PHOTO', file);
  });

  it('PDF é recusado na tela, sem ir ao servidor', async () => {
    const { fixture, root } = render();
    const input = root.querySelector<HTMLInputElement>('[data-photo-input]')!;
    const pdf = new File(['x'], 'crlv.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [pdf], configurable: true });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(uploadDocument).not.toHaveBeenCalled();
    expect(root.textContent).toContain('A foto precisa ser JPG, PNG ou WebP.');
  });

  it('a faixa mostra os quatro dados e traço no que falta', () => {
    const { root } = render((h) => h.vehicle.set({ ...VEHICLE, transmission: null }));
    const values = [...root.querySelectorAll('[data-spec] dd')].map((d) => plain(d.textContent));
    expect(values).toEqual(['48.210 km', 'Flex', '—', 'R$ 71.400,00']);
  });
});

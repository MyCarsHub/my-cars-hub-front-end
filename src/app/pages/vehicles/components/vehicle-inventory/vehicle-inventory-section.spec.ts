import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { invItem, invOf, words } from '../../../../components/inventory/inventory.testing';
import { ImageCompressionService } from '../../../../services/image-compression.service';
import { NotificationService } from '../../../../services/notification.service';
import { InventoryPhoto } from '../../../../types/inventory.types';
import { environment } from '../../../../../environments/environment';
import { INVENTORY_UNDO_MS, VehicleInventorySection } from './vehicle-inventory-section';

const API = environment.apiUrl;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('VehicleInventorySection', () => {
  let http: HttpTestingController;
  const success = vi.fn();

  beforeEach(() => {
    success.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: NotificationService, useValue: { success, error: vi.fn() } },
        { provide: ImageCompressionService, useValue: { compress: async (f: File) => f } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function mount(locked = false) {
    const fixture = TestBed.createComponent(VehicleInventorySection);
    fixture.componentRef.setInput('vehicleId', 'v1');
    fixture.componentRef.setInput('locked', locked);
    fixture.detectChanges();
    http.expectOne(`${API}/vehicles/v1/inventory`).flush(
      invOf([
        invItem(),
        invItem({ itemId: 'i2', name: 'Macaco', status: 'MISSING', quantity: 0 }),
        invItem({ itemId: 'i3', name: 'Tag de pedágio', status: null, quantity: null }),
        invItem({ itemId: 'i4', name: 'Desligado', itemActive: false, status: null, quantity: null }),
      ]),
    );
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('mostra cada item com o chip do estado e o resumo; desligado sem estado fica de fora', () => {
    const { host } = mount();
    const rows = Array.from(host.querySelectorAll('[data-inventory-item]')).map(words);
    expect(rows).toEqual(['Estepe 1× Presente', 'Macaco Faltando', 'Tag de pedágio Não conferido']);
    expect(host.querySelector('[data-inventory-summary]')!.textContent).toContain('2 de 3 conferidos · 1 faltando');
  });

  it('Conferir itens → muda um item → salva MANUAL só com o que mudou', async () => {
    const { fixture, host } = mount();
    (host.querySelector('[data-inventory-edit]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await flush();
    const row = host.querySelector('[data-item="i3"]') as HTMLElement;
    Array.from(row.querySelectorAll<HTMLButtonElement>('[role=radio]')).find((b) => b.textContent?.trim() === 'Presente')!.click();
    fixture.detectChanges();
    (host.querySelector('[data-inventory-save]') as HTMLButtonElement).click();
    const req = http.expectOne(`${API}/vehicles/v1/inventory`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      source: 'MANUAL',
      rentalId: null,
      inspectionId: null,
      items: [{ itemId: 'i3', status: 'PRESENT', quantity: 1, note: null }],
    });
    req.flush(invOf([invItem(), invItem({ itemId: 'i3', name: 'Tag de pedágio' })]));
    fixture.detectChanges();
    expect(success).toHaveBeenCalledWith('Inventário atualizado.');
  });

  it('carro vendido: só leitura (sem Conferir itens), mas com o histórico', () => {
    const { host } = mount(true);
    expect(host.querySelector('[data-inventory-edit]')).toBeNull();
    expect(host.querySelector('[data-inventory-history]')).not.toBeNull();
  });

  it('histórico paginado: 20 por vez e «Ver mais» pede a página seguinte', async () => {
    const { fixture, host } = mount();
    (host.querySelector('[data-inventory-history]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const event = (id: string) => ({
      id, itemId: 'i1', itemName: 'Estepe', source: 'CHECKOUT', oldStatus: 'PRESENT', newStatus: 'MISSING',
      oldQuantity: 1, newQuantity: 0, oldNote: null, newNote: null, rentalId: 'r', inspectionId: null,
      actorUserId: 'u', actorName: 'Ana', createdAt: '2026-12-17T16:40:00Z',
    });
    http.expectOne(`${API}/vehicles/v1/inventory/history?page=0&size=20`).flush({ content: [event('e1')], page: 0, size: 20, total: 2 });
    fixture.detectChanges();
    await flush();
    const rows = () => host.querySelectorAll('[data-history-row]');
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('presente (1) → faltando');
    expect(rows()[0].textContent).toContain('17/12/2026 · 13:40 · Devolução · Ana');
    (host.querySelector('[data-history-more]') as HTMLButtonElement).click();
    http.expectOne(`${API}/vehicles/v1/inventory/history?page=1&size=20`).flush({ content: [event('e2')], page: 1, size: 20, total: 2 });
    fixture.detectChanges();
    expect(rows().length).toBe(2);
    expect(host.querySelector('[data-history-more]')).toBeNull();
  });

  describe('fotos e erros na folha', () => {
    const PHOTOS = `${API}/vehicles/v1/inventory/i1/photos`;
    const photo = (id: string): InventoryPhoto => ({ id, url: `https://x/${id}.jpg`, createdAt: '2026-12-17T12:00:00Z' });

    async function openWith(photos: InventoryPhoto[]) {
      const fixture = TestBed.createComponent(VehicleInventorySection);
      fixture.componentRef.setInput('vehicleId', 'v1');
      fixture.detectChanges();
      http.expectOne(`${API}/vehicles/v1/inventory`).flush(invOf([invItem({ photos })]));
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      (host.querySelector('[data-inventory-edit]') as HTMLButtonElement).click();
      fixture.detectChanges();
      await flush();
      const row = () => host.querySelector('[data-item="i1"]') as HTMLElement;
      const pickFile = async (file: File) => {
        const input = row().querySelector('[data-inventory-photo-input]') as HTMLInputElement;
        Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input.dispatchEvent(new Event('change'));
        await flush();
        fixture.detectChanges();
      };
      return { fixture, host, row, pickFile };
    }

    const jpg = (bytes = 3) => new File([new Uint8Array(bytes)], 'estepe.jpg', { type: 'image/jpeg' });

    it('envia a foto válida e ela aparece na linha', async () => {
      const { fixture, row, pickFile } = await openWith([]);
      await pickFile(jpg());
      const req = http.expectOne(PHOTOS);
      expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
      req.flush(photo('p1'));
      fixture.detectChanges();
      expect(row().querySelectorAll('img').length).toBe(1);
      expect(row().querySelector('[data-inventory-photo-error]')).toBeNull();
    });

    it('recusa HEIC e foto acima de 8 MB na própria linha, sem chamar a API', async () => {
      const { row, pickFile } = await openWith([]);
      await pickFile(new File(['x'], 'IMG_1.HEIC', { type: 'image/heic' }));
      expect(row().querySelector('[data-inventory-photo-error]')!.textContent).toContain('JPG, PNG ou WebP');
      await pickFile(jpg(8 * 1024 * 1024 + 1));
      expect(row().querySelector('[data-inventory-photo-error]')!.textContent).toContain('o limite é 8 MB');
      http.expectNone(PHOTOS);
    });

    it('409 do limite de 5 e erro genérico aparecem na linha do item, não no topo', async () => {
      const { fixture, host, row, pickFile } = await openWith([]);
      await pickFile(jpg());
      http
        .expectOne(PHOTOS)
        .flush({ message: 'Limite de 5 fotos por item atingido. Remova uma antes.' }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();
      expect(row().querySelector('[data-inventory-photo-error]')!.textContent).toContain('Limite de 5 fotos');
      expect(host.querySelector('app-alert-banner')).toBeNull();

      await pickFile(jpg());
      http.expectOne(PHOTOS).flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(row().querySelector('[data-inventory-photo-error]')).not.toBeNull();
      expect(host.querySelector('app-alert-banner')).toBeNull();
    });

    it('o «×» some com a foto, «Desfazer» a traz de volta sem chamar a API', async () => {
      const { fixture, row } = await openWith([photo('p1'), photo('p2')]);
      (row().querySelector('[data-inventory-photo-remove]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(row().querySelectorAll('img').length).toBe(1);
      (row().querySelector('[data-inventory-photo-undo-btn]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(row().querySelectorAll('img').length).toBe(2);
      expect(row().querySelector('[data-inventory-photo-undo]')).toBeNull();
      http.expectNone((r) => r.method === 'DELETE');
    });

    it('sem desfazer, o DELETE sai no fim do prazo; erro devolve a foto e avisa na linha', async () => {
      const { fixture, row } = await openWith([photo('p1')]);
      vi.useFakeTimers();
      try {
        (row().querySelector('[data-inventory-photo-remove]') as HTMLButtonElement).click();
        fixture.detectChanges();
        http.expectNone((r) => r.method === 'DELETE');
        vi.advanceTimersByTime(INVENTORY_UNDO_MS);
        http.expectOne(`${PHOTOS}/p1`).flush(null, { status: 500, statusText: 'Server Error' });
        fixture.detectChanges();
        expect(row().querySelectorAll('img').length).toBe(1);
        expect(row().querySelector('[data-inventory-photo-error]')!.textContent).toContain('Não foi possível remover a foto.');

        (row().querySelector('[data-inventory-photo-remove]') as HTMLButtonElement).click();
        vi.advanceTimersByTime(INVENTORY_UNDO_MS);
        http.expectOne(`${PHOTOS}/p1`).flush(null);
        fixture.detectChanges();
        expect(row().querySelectorAll('img').length).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('fechar a folha com remoção pendente grava na hora', async () => {
      const { fixture, host, row } = await openWith([photo('p1')]);
      (row().querySelector('[data-inventory-photo-remove]') as HTMLButtonElement).click();
      fixture.detectChanges();
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Cancelar')!.click();
      http.expectOne(`${PHOTOS}/p1`).flush(null);
    });

    it('erro ao salvar fica no aviso da folha e ela continua aberta', async () => {
      const { fixture, host } = await openWith([]);
      const row = host.querySelector('[data-item="i1"]') as HTMLElement;
      Array.from(row.querySelectorAll<HTMLButtonElement>('[role=radio]')).find((b) => b.textContent?.trim() === 'Faltando')!.click();
      fixture.detectChanges();
      (host.querySelector('[data-inventory-save]') as HTMLButtonElement).click();
      http
        .expectOne((r) => r.method === 'PUT')
        .flush({ message: 'Item do inventário desativado.' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(host.querySelector('app-alert-banner')!.textContent).toContain('Item do inventário desativado.');
      expect(host.querySelector('[data-inventory-save]')).not.toBeNull();
      expect(success).not.toHaveBeenCalled();
    });

    it('troca de carro no meio da leitura: a resposta velha é descartada', () => {
      const fixture = TestBed.createComponent(VehicleInventorySection);
      fixture.componentRef.setInput('vehicleId', 'v1');
      fixture.detectChanges();
      const stale = http.expectOne(`${API}/vehicles/v1/inventory`);
      fixture.componentRef.setInput('vehicleId', 'v2');
      fixture.detectChanges();
      expect(stale.cancelled).toBe(true);
      http.expectOne(`${API}/vehicles/v2/inventory`).flush(invOf([invItem({ name: 'Macaco' })], 'v2'));
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Macaco');
    });
  });
});

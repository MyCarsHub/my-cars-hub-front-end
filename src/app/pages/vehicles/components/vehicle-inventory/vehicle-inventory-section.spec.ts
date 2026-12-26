import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { invItem, invOf, words } from '../../../../components/inventory/inventory.testing';
import { ImageCompressionService } from '../../../../services/image-compression.service';
import { NotificationService } from '../../../../services/notification.service';
import { InventoryPhoto } from '../../../../types/inventory.types';
import { environment } from '../../../../../environments/environment';
import { INVENTORY_UNDO_MS, VehicleInventorySection } from './vehicle-inventory-section';
import { everyTestAsOwner } from '../../../../services/staff-access.testing';

everyTestAsOwner();

const API = environment.apiUrl;
const flush = () => new Promise((r) => setTimeout(r, 0));
/** A folha fecha depois da animação de saída. */
const leave = () => new Promise((r) => setTimeout(r, 400));

describe('VehicleInventorySection', () => {
  let http: HttpTestingController;
  const success = vi.fn();
  const error = vi.fn();

  beforeEach(() => {
    success.mockReset();
    error.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: NotificationService, useValue: { success, error } },
        { provide: ImageCompressionService, useValue: { compress: async (f: File) => f } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function mount(locked = false) {
    const fixture = TestBed.createComponent(VehicleInventorySection);
    fixture.componentRef.setInput('vehicleId', 'v1');
    fixture.componentRef.setInput('locked', locked);
    fixture.componentRef.setInput('vehicleLabel', 'Onix · QWE1D23');
    fixture.detectChanges();
    http.expectOne(`${API}/vehicles/v1/inventory`).flush(
      invOf([
        invItem({ updatedAt: '2026-12-12T15:00:00Z', updatedByName: 'Ana' }),
        invItem({ itemId: 'i2', code: 'JACK', name: 'Macaco', status: 'MISSING', quantity: 0 }),
        invItem({ itemId: 'i3', code: 'TOLL_TAG', name: 'Tag de pedágio', status: null, quantity: null }),
        invItem({ itemId: 'i4', name: 'Desligado', itemActive: false, status: null, quantity: null }),
      ]),
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const click = async (selector: string) => {
      (host.querySelector(selector) as HTMLElement).click();
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
    };
    return { fixture, host, click };
  }

  it('quadro: anel e resumo, faltando sobe primeiro, desligado sem estado fica de fora', () => {
    const { host } = mount();
    expect(host.querySelector('app-inventory-ring')!.getAttribute('aria-label')).toBe('2 de 3 itens conferidos');
    expect(host.querySelector('[data-inventory-summary]')!.textContent).toContain('2 de 3 conferidos');
    const last = host.querySelector('[data-inventory-last]')!.textContent!;
    expect(last).toContain('Última conferência em 12 de dez');
    expect(last).toContain('por Ana');
    const tiles = Array.from(host.querySelectorAll('[data-inventory-tile]')).map(words);
    expect(tiles).toEqual(['Macaco Faltando', 'Tag de pedágio Falta conferir', 'Estepe Presente']);
    expect(host.querySelectorAll('[data-counter]').length).toBe(4);
  });

  it('Conferir agora → um item por vez → revisar → salva MANUAL só com o que mudou', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-edit]');
    expect(host.querySelector('[data-inventory-position]')!.textContent).toContain('1/3');
    await click('[data-inventory-next]');
    await click('[data-inventory-next]');
    expect(host.querySelector('app-inventory-step-item h2')!.textContent).toContain('Tag de pedágio');
    await click('[data-choice="PRESENT"]');
    await click('[data-inventory-next]');
    // Resumo: Macaco já estava faltando, então a tarefa não vem marcada.
    expect((host.querySelector('[data-inventory-task-input]') as HTMLInputElement).checked).toBe(false);
    await click('[data-inventory-save]');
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
    http.expectNone(`${API}/notes`);
    expect(success).toHaveBeenCalledWith('Inventário atualizado.');
    expect(host.querySelector('app-inventory-stepper')).toBeNull();
  });

  it('tocar num ladrilho confere só ele; marcar faltando oferece a tarefa em Anotações vinculada ao carro', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-tile][data-item="i1"] button');
    expect(host.querySelector('[data-inventory-next]')).toBeNull();
    await click('[data-choice="MISSING"]');
    const toggle = host.querySelector('[data-inventory-task]')!;
    expect(toggle.textContent).toContain('Criar uma tarefa em Anotações para repor «Estepe»');
    expect(toggle.textContent).toContain('Vinculada ao carro Onix · QWE1D23');
    await click('[data-inventory-save]');
    http
      .expectOne((r) => r.method === 'PUT')
      .flush(invOf([invItem({ status: 'MISSING', quantity: 0 })]));
    fixture.detectChanges();
    const note = http.expectOne(`${API}/notes`);
    expect(note.request.body).toMatchObject({ title: 'Repor «Estepe»', kind: 'TASK', linkType: 'VEHICLE', linkId: 'v1' });
    note.flush({});
    expect(success).toHaveBeenCalledWith('Inventário atualizado. Tarefa criada em Anotações.');
  });

  it('X e Cancelar descartam: nada é gravado e a próxima conferência parte do estado salvo', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-edit]');
    await click('[data-choice="DAMAGED"]');
    expect(host.querySelector('[data-inventory-close]')!.getAttribute('aria-label')).toBe('Fechar sem salvar');
    await click('[data-inventory-close]');
    await leave();
    fixture.detectChanges();
    expect(host.querySelector('app-inventory-stepper')).toBeNull();

    await click('[data-inventory-tile][data-item="i1"] button');
    await click('[data-choice="MISSING"]');
    await click('[data-inventory-cancel]');
    await leave();
    fixture.detectChanges();
    expect(host.querySelector('app-inventory-stepper')).toBeNull();
    http.expectNone((r) => r.method === 'PUT');
    http.expectNone((r) => r.method === 'POST');
    expect(success).not.toHaveBeenCalled();
    expect(words(host.querySelector('[data-inventory-tile][data-item="i1"]')!)).toBe('Estepe Presente');
  });

  it('Concluir duas vezes seguidas grava uma vez só; enquanto grava, Conferir agora fica travado', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-tile][data-item="i3"] button');
    await click('[data-choice="PRESENT"]');
    const save = host.querySelector('[data-inventory-save]') as HTMLButtonElement;
    save.click();
    save.click();
    fixture.detectChanges();
    const req = http.expectOne((r) => r.method === 'PUT');
    expect((host.querySelector('[data-inventory-edit]') as HTMLButtonElement).disabled).toBe(true);
    req.flush(invOf([invItem(), invItem({ itemId: 'i3', name: 'Tag de pedágio' })]));
    fixture.detectChanges();
    expect((host.querySelector('[data-inventory-edit]') as HTMLButtonElement).disabled).toBe(false);
    expect(success).toHaveBeenCalledTimes(1);
  });

  it('troca de carro durante a gravação: a resposta velha é descartada', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-tile][data-item="i3"] button');
    await click('[data-choice="PRESENT"]');
    await click('[data-inventory-save]');
    const stale = http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/vehicles/v1/inventory`);
    fixture.componentRef.setInput('vehicleId', 'v2');
    fixture.detectChanges();
    http.expectOne(`${API}/vehicles/v2/inventory`).flush(invOf([invItem({ name: 'Macaco', status: 'MISSING', quantity: 0 })], 'v2'));
    fixture.detectChanges();
    if (!stale.cancelled) stale.flush(invOf([invItem({ name: 'Estepe velho' })]));
    fixture.detectChanges();
    expect(Array.from(host.querySelectorAll('[data-inventory-tile]')).map(words)).toEqual(['Macaco Faltando']);
    expect(success).not.toHaveBeenCalled();
    expect((host.querySelector('[data-inventory-edit]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('nada mudou no inventário, só a tarefa: o aviso fala só da tarefa', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-tile][data-item="i2"] button');
    // Macaco já estava faltando: a caixinha vem desmarcada; marca para criar.
    (host.querySelector('[data-inventory-task-input]') as HTMLInputElement).click();
    fixture.detectChanges();
    await click('[data-inventory-save]');
    http.expectNone((r) => r.method === 'PUT');
    http.expectOne(`${API}/notes`).flush({});
    expect(success).toHaveBeenCalledWith('Tarefa criada em Anotações.');
  });

  it('a tarefa em Anotações falha depois de gravar: avisa que o inventário foi salvo', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-tile][data-item="i1"] button');
    await click('[data-choice="MISSING"]');
    await click('[data-inventory-save]');
    http.expectOne((r) => r.method === 'PUT').flush(invOf([invItem({ status: 'MISSING', quantity: 0 })]));
    fixture.detectChanges();
    http.expectOne(`${API}/notes`).flush({ message: 'falhou' }, { status: 500, statusText: 'Server Error' });
    expect(error).toHaveBeenCalledWith('O inventário foi salvo, mas a tarefa não foi criada em Anotações.');
    expect(success).not.toHaveBeenCalled();
  });

  it('já existe tarefa aberta para repor o item: não oferece outra', async () => {
    const { fixture, host, click } = mount();
    await click('[data-inventory-tile][data-item="i1"] button');
    const list = http.expectOne((r) => r.method === 'GET' && r.url === `${API}/notes`);
    expect(list.request.params.get('linkId')).toBe('v1');
    expect(list.request.params.get('status')).toBe('OPEN');
    list.flush({ content: [{ title: 'Repor «Estepe»' }], page: 0, size: 100, total: 1 });
    await click('[data-choice="MISSING"]');
    expect(host.querySelector('[data-inventory-task]')).toBeNull();
    expect(host.querySelector('[data-inventory-task-open]')!.textContent).toContain(
      'Já existe uma tarefa aberta em Anotações para «Estepe».',
    );
    await click('[data-inventory-save]');
    http.expectOne((r) => r.method === 'PUT').flush(invOf([invItem({ status: 'MISSING', quantity: 0 })]));
    http.expectNone((r) => r.method === 'POST' && r.url === `${API}/notes`);
    expect(success).toHaveBeenCalledWith('Inventário atualizado.');
  });

  it('carro vendido: só leitura (sem Conferir agora, ladrilho sem botão), mas com o histórico', () => {
    const { host } = mount(true);
    expect(host.querySelector('[data-inventory-edit]')).toBeNull();
    expect(host.querySelector('[data-inventory-tile] button')).toBeNull();
    expect(host.querySelector('[data-inventory-locked]')).not.toBeNull();
    expect(host.querySelector('[data-inventory-history]')).not.toBeNull();
  });

  it('openAll (o "Conferir inventário" do menu) não abre travado nem carregando', () => {
    const sold = mount(true);
    sold.fixture.componentInstance.openAll();
    sold.fixture.detectChanges();
    expect(sold.host.querySelector('app-inventory-stepper')).toBeNull();

    const fixture = TestBed.createComponent(VehicleInventorySection);
    fixture.componentRef.setInput('vehicleId', 'v1');
    fixture.componentRef.setInput('vehicleLabel', 'Onix · QWE1D23');
    fixture.detectChanges();
    fixture.componentInstance.openAll();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-inventory-stepper')).toBeNull();
    http.expectOne(`${API}/vehicles/v1/inventory`).flush(invOf([invItem()]));

    const free = mount();
    free.fixture.componentInstance.openAll();
    free.fixture.detectChanges();
    expect(free.host.querySelector('app-inventory-stepper')).not.toBeNull();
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
    (host.querySelector('[data-history-more]') as HTMLButtonElement).click();
    http.expectOne(`${API}/vehicles/v1/inventory/history?page=1&size=20`).flush({ content: [event('e2')], page: 1, size: 20, total: 2 });
    fixture.detectChanges();
    expect(rows().length).toBe(2);
    expect(host.querySelector('[data-history-more]')).toBeNull();
  });

  describe('fotos e erros na conferência', () => {
    const PHOTOS = `${API}/vehicles/v1/inventory/i1/photos`;
    const photo = (id: string): InventoryPhoto => ({ id, url: `https://x/${id}.jpg`, createdAt: '2026-12-17T12:00:00Z' });

    async function openWith(photos: InventoryPhoto[]) {
      const fixture = TestBed.createComponent(VehicleInventorySection);
      fixture.componentRef.setInput('vehicleId', 'v1');
      fixture.detectChanges();
      http.expectOne(`${API}/vehicles/v1/inventory`).flush(invOf([invItem({ photos })]));
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      (host.querySelector('[data-inventory-tile] button') as HTMLButtonElement).click();
      fixture.detectChanges();
      await flush();
      fixture.detectChanges();
      const step = () => host.querySelector('app-inventory-step-item') as HTMLElement;
      const pickFile = async (file: File) => {
        const input = step().querySelector('[data-inventory-photo-input]') as HTMLInputElement;
        Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input.dispatchEvent(new Event('change'));
        await flush();
        fixture.detectChanges();
      };
      return { fixture, host, step, pickFile };
    }

    const jpg = (bytes = 3) => new File([new Uint8Array(bytes)], 'estepe.jpg', { type: 'image/jpeg' });

    it('envia a foto válida, ela aparece no passo e a contagem sobe', async () => {
      const { fixture, step, pickFile } = await openWith([]);
      expect(step().querySelector('[data-inventory-photo-count]')!.textContent).toContain('0 de 5');
      await pickFile(jpg());
      const req = http.expectOne(PHOTOS);
      expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
      req.flush(photo('p1'));
      fixture.detectChanges();
      expect(step().querySelectorAll('img').length).toBe(1);
      expect(step().querySelector('[data-inventory-photo-count]')!.textContent).toContain('1 de 5');
    });

    it('recusa HEIC e foto acima de 8 MB no próprio passo, sem chamar a API', async () => {
      const { step, pickFile } = await openWith([]);
      await pickFile(new File(['x'], 'IMG_1.HEIC', { type: 'image/heic' }));
      expect(step().querySelector('[data-inventory-photo-error]')!.textContent).toContain('JPG, PNG ou WebP');
      await pickFile(jpg(8 * 1024 * 1024 + 1));
      expect(step().querySelector('[data-inventory-photo-error]')!.textContent).toContain('o limite é 8 MB');
      http.expectNone(PHOTOS);
    });

    it('409 do limite de 5 aparece no passo do item, não no topo', async () => {
      const { fixture, host, step, pickFile } = await openWith([]);
      await pickFile(jpg());
      http
        .expectOne(PHOTOS)
        .flush({ message: 'Limite de 5 fotos por item atingido. Remova uma antes.' }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();
      expect(step().querySelector('[data-inventory-photo-error]')!.textContent).toContain('Limite de 5 fotos');
      expect(host.querySelector('app-alert-banner')).toBeNull();
    });

    it('o «×» some com a foto, «Desfazer» a traz de volta sem chamar a API', async () => {
      const { fixture, step } = await openWith([photo('p1'), photo('p2')]);
      (step().querySelector('[data-inventory-photo-remove]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(step().querySelectorAll('img').length).toBe(1);
      (step().querySelector('[data-inventory-photo-undo-btn]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(step().querySelectorAll('img').length).toBe(2);
      http.expectNone((r) => r.method === 'DELETE');
    });

    it('sem desfazer, o DELETE sai no fim do prazo; erro devolve a foto e avisa no passo', async () => {
      const { fixture, step } = await openWith([photo('p1')]);
      vi.useFakeTimers();
      try {
        (step().querySelector('[data-inventory-photo-remove]') as HTMLButtonElement).click();
        fixture.detectChanges();
        http.expectNone((r) => r.method === 'DELETE');
        vi.advanceTimersByTime(INVENTORY_UNDO_MS);
        http.expectOne(`${PHOTOS}/p1`).flush(null, { status: 500, statusText: 'Server Error' });
        fixture.detectChanges();
        expect(step().querySelectorAll('img').length).toBe(1);
        expect(step().querySelector('[data-inventory-photo-error]')!.textContent).toContain('Não foi possível remover a foto.');
      } finally {
        vi.useRealTimers();
      }
    });

    it('cancelar com remoção pendente grava na hora', async () => {
      const { fixture, host, step } = await openWith([photo('p1')]);
      (step().querySelector('[data-inventory-photo-remove]') as HTMLButtonElement).click();
      fixture.detectChanges();
      Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Cancelar')!.click();
      await leave();
      fixture.detectChanges();
      http.expectOne(`${PHOTOS}/p1`).flush(null);
    });

    it('erro ao salvar fica no aviso da folha e ela continua aberta', async () => {
      const { fixture, host } = await openWith([]);
      (host.querySelector('[data-choice="MISSING"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      (host.querySelector('[data-inventory-task-input]') as HTMLInputElement).click();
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

  it('título, resumo e botões usam a escala de tipos', () => {
    const { host } = mount();
    for (const sel of ['#vehicle-inventory-title', '[data-inventory-summary]', '[data-inventory-last]', '[data-inventory-edit]']) {
      expect(host.querySelector(sel)?.getAttribute('class') ?? '', sel).not.toMatch(/text-\[\d/);
    }
  });
});

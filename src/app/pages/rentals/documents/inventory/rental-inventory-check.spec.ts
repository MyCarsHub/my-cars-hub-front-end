import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { invItem, invOf, words } from '../../../../components/inventory/inventory.testing';
import { NotificationService } from '../../../../services/notification.service';
import { RentalInventoryDiff } from '../../../../types/inventory.types';
import { RentalStatus } from '../../../../types/rental.types';
import { environment } from '../../../../../environments/environment';
import { InventoryCheckKind, RentalInventoryCheck } from './rental-inventory-check';
import { everyTestAsOwner } from '../../../../services/staff-access.testing';

everyTestAsOwner();

const API = environment.apiUrl;

function diff(over: Partial<RentalInventoryDiff> = {}): RentalInventoryDiff {
  return {
    rentalId: 'r1', vehicleId: 'v1', startConfirmedAt: null, startConfirmedByName: null,
    returnConfirmedAt: null, returnConfirmedByName: null, missingCount: 0, damagedCount: 0, lines: [],
    ...over,
  };
}

describe('RentalInventoryCheck', () => {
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
        { provide: NotificationService, useValue: { success, error } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function mount(kind: InventoryCheckKind, status: RentalStatus, d: RentalInventoryDiff = diff()) {
    const fixture = TestBed.createComponent(RentalInventoryCheck);
    fixture.componentRef.setInput('rentalId', 'r1');
    fixture.componentRef.setInput('vehicleId', 'v1');
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
    http.expectOne(`${API}/vehicles/v1/inventory`).flush(
      invOf([invItem(), invItem({ itemId: 'i2', name: 'Macaco', status: null, quantity: null })]),
    );
    http.expectOne(`${API}/rentals/r1/inventory-diff`).flush(d);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  const flush = () => new Promise((r) => setTimeout(r, 0));
  /** Passo a passo da conferência: clica e redesenha. */
  async function tap(fixture: { detectChanges(): void }, host: HTMLElement, selector: string) {
    (host.querySelector(selector) as HTMLElement).click();
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  }
  /** Abre, vai ao Macaco (segundo item) e escolhe o estado. */
  async function checkMacaco(fixture: { detectChanges(): void }, host: HTMLElement, choice = 'PRESENT') {
    await tap(fixture, host, '[data-inventory-check-open]');
    await tap(fixture, host, '[data-inventory-next]');
    expect(host.querySelector('app-inventory-step-item h2')!.textContent).toContain('Macaco');
    await tap(fixture, host, `[data-choice="${choice}"]`);
    await tap(fixture, host, '[data-inventory-next]');
  }

  it('entrega: não confirma com item sem estado; com todos, grava CHECKIN do aluguel', async () => {
    const { fixture, host } = mount('CHECKIN', 'RESERVED');
    expect(host.querySelector('[data-inventory-check-state]')!.textContent).toContain('antes de entregar o carro');
    expect(host.querySelector('[data-inventory-check-badge]')!.getAttribute('data-inventory-check-badge')).toBe('pending');
    await tap(fixture, host, '[data-inventory-check-open]');
    await tap(fixture, host, '[data-inventory-next]');
    await tap(fixture, host, '[data-inventory-next]');
    // Resumo: o item sem estado aparece como «Falta conferir» e não deixa concluir.
    expect(host.querySelector('[data-attention="TODO"]')!.textContent).toContain('Macaco');
    await tap(fixture, host, '[data-inventory-save]');
    expect(host.textContent).toContain('Escolha o estado de «Macaco».');
    http.expectNone((r) => r.method === 'PUT');

    // O toque na linha volta ao item.
    await tap(fixture, host, '[data-attention="TODO"] button');
    expect(host.querySelector('app-inventory-step-item h2')!.textContent).toContain('Macaco');
    await tap(fixture, host, '[data-choice="PRESENT"]');
    await tap(fixture, host, '[data-inventory-next]');
    await tap(fixture, host, '[data-inventory-save]');
    const req = http.expectOne((r) => r.method === 'PUT' && r.url === `${API}/vehicles/v1/inventory`);
    expect(req.request.body).toEqual({
      source: 'CHECKIN',
      rentalId: 'r1',
      inspectionId: null,
      items: [
        { itemId: 'i1', status: 'PRESENT', quantity: 1, note: null },
        { itemId: 'i2', status: 'PRESENT', quantity: 1, note: null },
      ],
    });
    req.flush(invOf([invItem(), invItem({ itemId: 'i2', name: 'Macaco' })]));
    http.expectOne(`${API}/rentals/r1/inventory-diff`).flush(
      diff({ startConfirmedAt: '2026-12-17T12:00:00Z', startConfirmedByName: 'Ana' }),
    );
    fixture.detectChanges();
    expect(success).toHaveBeenCalledWith('Itens da entrega confirmados.');
    expect(host.querySelector('[data-inventory-check-state]')!.textContent).toContain('Confirmados em 17/12/2026 · 09:00 por Ana');
    expect(host.querySelector('[data-inventory-check-open]')!.textContent).toContain('Conferir de novo');
    expect(host.querySelector('[data-inventory-check-badge]')!.getAttribute('data-inventory-check-badge')).toBe('done');
  });

  it('devolução com item faltando: cria a tarefa em Anotações depois de confirmar', async () => {
    const { fixture, host } = mount('CHECKOUT', 'ACTIVE');
    await checkMacaco(fixture, host, 'MISSING');
    expect((host.querySelector('[data-inventory-task-input]') as HTMLInputElement).checked).toBe(true);
    await tap(fixture, host, '[data-inventory-save]');
    http.expectOne((r) => r.method === 'PUT').flush(invOf([invItem(), invItem({ itemId: 'i2', name: 'Macaco', status: 'MISSING', quantity: 0 })]));
    http.expectOne(`${API}/rentals/r1/inventory-diff`).flush(diff({ returnConfirmedAt: '2026-12-17T12:00:00Z' }));
    const note = http.expectOne(`${API}/notes`);
    expect(note.request.body).toMatchObject({ title: 'Repor «Macaco»', kind: 'TASK', linkType: 'VEHICLE', linkId: 'v1' });
    expect(note.request.body.body).toContain('(Devolução)');
    note.flush({});
    expect(success).toHaveBeenCalledWith('Itens da devolução confirmados. Tarefa criada em Anotações.');
  });

  it('devolução conferida: «Faltando na devolução» lista o que faltou, com menos unidades ou avariado', () => {
    const { host } = mount(
      'CHECKOUT',
      'COMPLETED',
      diff({
        startConfirmedAt: '2026-12-01T12:00:00Z',
        returnConfirmedAt: '2026-12-17T12:00:00Z',
        returnConfirmedByName: 'Bruno',
        missingCount: 2,
        damagedCount: 1,
        lines: [
          { itemId: 'a', itemName: 'Estepe', change: 'OK', startStatus: 'PRESENT', startQuantity: 1, returnStatus: 'PRESENT', returnQuantity: 1, missingQuantity: 0, returnNote: null },
          { itemId: 'b', itemName: 'Macaco', change: 'MISSING', startStatus: 'PRESENT', startQuantity: 1, returnStatus: 'MISSING', returnQuantity: 0, missingQuantity: 1, returnNote: null },
          { itemId: 'c', itemName: 'Chave reserva', change: 'SHORT', startStatus: 'PRESENT', startQuantity: 2, returnStatus: 'PRESENT', returnQuantity: 1, missingQuantity: 1, returnNote: null },
          { itemId: 'd', itemName: 'Tapetes', change: 'DAMAGED', startStatus: 'PRESENT', startQuantity: 4, returnStatus: 'DAMAGED', returnQuantity: 4, missingQuantity: 0, returnNote: 'rasgado' },
          { itemId: 'e', itemName: 'Tag', change: 'NOT_CHECKED', startStatus: null, startQuantity: null, returnStatus: 'PRESENT', returnQuantity: 1, missingQuantity: 0, returnNote: null },
        ],
      }),
    );
    const block = host.querySelector('[data-inventory-missing]')!;
    expect(block.textContent).toContain('Faltando na devolução');
    expect(block.textContent).not.toContain('por Bruno');
    expect(host.querySelector('[data-inventory-check-state]')!.textContent).toContain('por Bruno');
    const problems = Array.from(block.querySelectorAll('[data-inventory-problem]')).map(words);
    expect(problems).toEqual([
      'Macaco Faltando Saiu com 1, não voltou.',
      'Chave reserva Faltou unidade Saiu com 2, voltou com 1 (faltam 1).',
      'Tapetes Voltou avariado Voltou avariado: rasgado',
    ]);
    expect(block.textContent).toContain('1 item não foi conferido');
  });

  it('devolução sem falta: diz que tudo voltou; antes de conferir, nenhum bloco', () => {
    const done = mount('CHECKOUT', 'ACTIVE', diff({ returnConfirmedAt: '2026-12-17T12:00:00Z', lines: [] }));
    expect(done.host.querySelector('[data-inventory-complete]')).not.toBeNull();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()] });
    http = TestBed.inject(HttpTestingController);
    const pending = mount('CHECKOUT', 'ACTIVE');
    expect(pending.host.querySelector('[data-inventory-missing]')).toBeNull();
  });

  it('fora da janela do backend o botão some e diz por quê', () => {
    expect(mount('CHECKOUT', 'RESERVED').host.textContent).toContain('Disponível quando o aluguel começar.');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()] });
    http = TestBed.inject(HttpTestingController);
    const canceled = mount('CHECKIN', 'CANCELED');
    expect(canceled.host.querySelector('[data-inventory-check-open]')).toBeNull();
    expect(canceled.host.textContent).toContain('Aluguel cancelado.');
  });

  it('409 na devolução de aluguel encerrado: fecha a folha, avisa em português e trava o botão', async () => {
    const { fixture, host } = mount('CHECKOUT', 'COMPLETED');
    await checkMacaco(fixture, host);
    await tap(fixture, host, '[data-inventory-save]');
    http
      .expectOne((r) => r.method === 'PUT' && r.url === `${API}/vehicles/v1/inventory`)
      .flush({ message: 'conflito' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(`${API}/rentals/r1/inventory-diff`).flush(diff({ returnConfirmedAt: '2026-12-17T12:00:00Z' }));
    fixture.detectChanges();
    expect(error).toHaveBeenCalledWith(
      'A devolução deste aluguel já foi conferida e o aluguel está encerrado. Não dá para conferir de novo.',
    );
    expect(host.querySelector('app-inventory-stepper')).toBeNull();
    expect(host.querySelector('[data-inventory-check-open]')).toBeNull();
    expect(host.textContent).toContain('a devolução não pode ser conferida de novo');
    expect(host.querySelector('[data-inventory-check-badge]')!.getAttribute('data-inventory-check-badge')).toBe('locked');
  });

  it('409 na entrega: usa a frase do servidor no aviso', async () => {
    const { fixture, host } = mount('CHECKIN', 'ACTIVE');
    await checkMacaco(fixture, host);
    await tap(fixture, host, '[data-inventory-save]');
    http
      .expectOne((r) => r.method === 'PUT')
      .flush(
        { message: 'O aluguel não está em um estado que aceite esta conferência.' },
        { status: 409, statusText: 'Conflict' },
      );
    http.expectOne(`${API}/rentals/r1/inventory-diff`).flush(diff());
    fixture.detectChanges();
    expect(error).toHaveBeenCalledWith('O aluguel não está em um estado que aceite esta conferência.');
    expect(host.querySelector('app-inventory-stepper')).toBeNull();
  });

  it('devolução já conferida de aluguel encerrado nasce travada', () => {
    const { host } = mount('CHECKOUT', 'COMPLETED', diff({ returnConfirmedAt: '2026-12-17T12:00:00Z' }));
    expect(host.querySelector('[data-inventory-check-open]')).toBeNull();
    expect(host.textContent).toContain('Aluguel encerrado: a devolução não pode ser conferida de novo.');
    expect(host.querySelector('[data-inventory-check-badge]')!.getAttribute('data-inventory-check-badge')).toBe('locked');
  });
});


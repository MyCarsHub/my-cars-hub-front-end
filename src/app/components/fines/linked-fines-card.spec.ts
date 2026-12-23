import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LinkedFinesCard } from './linked-fines-card';
import { signal } from '@angular/core';
import { UiNext } from '../../services/ui-next.service';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { FineListItem } from '../../types/fine.types';

/**
 * FEAT-0596 — "Multas do período" (aluguel) e "Multas" (motorista): consultam pelo
 * `query` (não mexem na página Multas), cada linha abre a multa.
 */
const AUTO: FineListItem = {
  id: 'f-1',
  vehicleId: 'v-1',
  driverId: 'd-1',
  description: 'Excesso de velocidade até 20%',
  infractionDate: '2026-12-02T14:37:00',
  amountCents: 13_016,
  severity: 'MEDIA',
  status: 'PENDING',
  dueDate: null,
  createdDate: '2026-12-02T15:00:00',
  source: 'DIRECTD',
  rentalId: 'r-1',
  rental: { id: 'r-1', driverId: 'd-1', status: 'ACTIVE', startDate: '2026-11-28', endDate: '2026-12-12' },
};
const PAID: FineListItem = {
  ...AUTO,
  id: 'f-2',
  vehicleId: 'v-2',
  description: 'Estacionar em local proibido',
  infractionDate: '2026-10-18T09:00:00',
  status: 'PAID',
  source: 'MANUAL',
  rentalId: null,
  rental: null,
};

describe('LinkedFinesCard (FEAT-0596)', () => {
  let query: ReturnType<typeof vi.fn>;
  let vehicles: ReturnType<typeof vi.fn>;
  let pageList: ReturnType<typeof vi.fn>;

  async function mount(
    inputs: Record<string, string | boolean>,
    result = of({ content: [AUTO, PAID], total: 2 }),
    newLook = false,
  ) {
    TestBed.resetTestingModule();
    query = vi.fn().mockReturnValue(result);
    pageList = vi.fn();
    vehicles = vi.fn().mockReturnValue(
      of({ content: [{ id: 'v-1', plate: 'RTA2C81' }, { id: 'v-2', plate: 'FQH7J12' }] }),
    );
    await TestBed.configureTestingModule({
      imports: [LinkedFinesCard],
      providers: [
        provideRouter([]),
        { provide: FinesService, useValue: { query, list: pageList } },
        { provide: VehiclesService, useValue: { list: vehicles } },
        { provide: UiNext, useValue: { on: signal(newLook) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(LinkedFinesCard);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => TestBed.resetTestingModule());

  it.each([
    ['aluguel sem a placa', { rentalId: 'r-1', vehiclePlate: 'RTA-2C81' }, '02/12, achada na consulta'],
    ['motorista com a placa', { driverId: 'd-1' }, 'RTA-2C81, 02/12, Aluguel de 28/11 a 12/12'],
  ])('visual novo, %s: a linha usa vírgulas', async (_, inputs, text) => {
    const el = await mount(inputs, undefined, true);
    const row = el.querySelector('a[data-linked-fine]');
    expect(row?.textContent).toContain(text);
    expect(row?.textContent).not.toContain('·');
    expect(row?.textContent?.includes('RTA-2C81')).toBe('driverId' in inputs);
  });

  it('aluguel: "Multas do período" filtra pelo aluguel e marca a achada na consulta', async () => {
    const el = await mount({ rentalId: 'r-1', vehiclePlate: 'RTA-2C81' });
    expect(query).toHaveBeenCalledWith(expect.objectContaining({ rentalId: 'r-1', size: 10 }));
    expect(vehicles).not.toHaveBeenCalled();
    // A seção nunca usa o `list()` com estado: a página Multas fica como o usuário deixou.
    expect(pageList).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Multas do período');
    const rows = Array.from(el.querySelectorAll<HTMLAnchorElement>('a[data-linked-fine]'));
    expect(rows[0].getAttribute('href')).toBe('/multas/f-1');
    expect(rows[0].textContent).toContain('RTA-2C81 · 02/12 · achada na consulta');
    expect(rows[0].textContent).toContain('R$');
    expect(rows[0].textContent).toContain('Em aberto');
    expect(rows[1].textContent).not.toContain('achada na consulta');
  });

  it('placa "—" (carro ainda não carregou) conta como ausente: busca as placas', async () => {
    const el = await mount({ rentalId: 'r-1', vehiclePlate: '—' });
    expect(vehicles).toHaveBeenCalled();
    expect(el.querySelector('a[data-linked-fine]')?.textContent).toContain('RTA-2C81 · 02/12');
  });

  it('motorista: "Multas" filtra pelo motorista e diz o aluguel de cada uma', async () => {
    const el = await mount({ driverId: 'd-1' });
    expect(query).toHaveBeenCalledWith(expect.objectContaining({ driverId: 'd-1' }));
    expect(pageList).not.toHaveBeenCalled();
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Multas');
    const rows = Array.from(el.querySelectorAll('a[data-linked-fine]'));
    expect(rows[0].textContent).toContain('RTA-2C81 · 02/12 · Aluguel de 28/11 a 12/12');
    expect(rows[1].textContent).toContain('FQH-7J12 · 18/10 · sem aluguel ligado');
  });

  it('sem multas: a seção diz que não há, sem esconder', async () => {
    const el = await mount({ rentalId: 'r-1', vehiclePlate: 'RTA-2C81' }, of({ content: [], total: 0 }));
    expect(el.querySelector('[data-linked-fines-empty]')?.textContent).toContain(
      'Nenhuma multa do carro neste aluguel.',
    );
  });

  it('mais multas que o limite: a nota diz quantas são no total', async () => {
    const el = await mount({ driverId: 'd-1' }, of({ content: [AUTO, PAID], total: 14 }));
    expect(el.querySelector('[data-fines-count]')?.textContent).toContain('As 2 mais recentes de 14');
  });

  it('dentro de uma folha, que já diz "Multas": sem repetir o título, e a nota do total fica', async () => {
    const el = await mount({ driverId: 'd-1', inSheet: true }, of({ content: [AUTO, PAID], total: 14 }));
    expect(el.querySelector('h2')).toBeNull();
    expect(el.querySelector('[data-fines-count]')?.textContent).toContain('As 2 mais recentes de 14');
  });

  it('falha ao carregar vira aviso dentro da seção', async () => {
    const el = await mount({ driverId: 'd-1' }, throwError(() => new Error('500')));
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Não foi possível carregar as multas.');
  });
});

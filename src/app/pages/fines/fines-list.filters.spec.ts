import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FinesList } from './fines-list';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { FineLookupSettingsService } from '../../services/fine-lookup-settings.service';
import type { FineListItem } from '../../types/fine.types';

/**
 * FEAT-0596 — lista de multas no padrão de Aluguéis: status em chips, o resto na folha
 * "Filtros" (rascunho que só vale no Aplicar), e a multa achada pela consulta ganha o chip
 * "Achada na consulta automática".
 */
const MANUAL: FineListItem = {
  id: 'f-1',
  vehicleId: 'v-1',
  driverId: null,
  description: 'Estacionar em local proibido',
  infractionDate: '2026-11-18T10:00:00',
  amountCents: 19_523,
  severity: 'MEDIA',
  status: 'PAID',
  dueDate: null,
  createdDate: '2026-11-19T10:00:00',
  source: 'MANUAL',
};
const AUTO: FineListItem = {
  ...MANUAL,
  id: 'f-2',
  description: 'Excesso de velocidade até 20%',
  status: 'PENDING',
  source: 'DIRECTD',
  autoNumber: 'S012345678',
};

describe('FinesList — chips de status, folha Filtros e origem (FEAT-0596)', () => {
  let list: ReturnType<typeof vi.fn>;

  async function mount(prefilter?: string) {
    TestBed.resetTestingModule();
    list = vi.fn().mockReturnValue(of({ content: [MANUAL, AUTO], total: 2 }));
    TestBed.configureTestingModule({
      imports: [FinesList],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        // O cartão da consulta automática (FEAT-0597) tem spec própria; aqui ele some.
        { provide: FineLookupSettingsService, useValue: { get: () => throwError(() => new Error('off')) } },
        {
          provide: FinesService,
          useValue: {
            items: signal<FineListItem[]>([MANUAL, AUTO]),
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(2),
            list,
            summary: () => throwError(() => new Error('off')),
            remove: vi.fn(),
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            list: vi.fn().mockReturnValue(
              of({ content: [{ id: 'v-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix' }] }),
            ),
          },
        },
        // FEAT-0658: nomes dos motoristas só para a pergunta "quem assume".
        { provide: DriverService, useValue: { list: vi.fn().mockReturnValue(of({ content: [] })) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(FinesList);
    if (prefilter) fixture.componentRef.setInput('vehicleIdPrefilter', prefilter);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const host = (f: { nativeElement: unknown }): HTMLElement => f.nativeElement as HTMLElement;
  const lastCall = () => list.mock.calls[list.mock.calls.length - 1][0];

  afterEach(() => TestBed.resetTestingModule());

  it('mostra os chips Todas, Em aberto, A decidir, Pagas e Recorridas; tocar filtra pelo status', async () => {
    const fixture = await mount();
    const chips = Array.from(
      host(fixture).querySelectorAll<HTMLButtonElement>('[aria-label="Filtrar por status"] [role="radio"]'),
    );
    // "Canceladas" continua alcançável: a tela antiga listava as canceladas.
    expect(chips.map((c) => c.textContent?.trim())).toEqual([
      'Todas',
      'Em aberto',
      // FEAT-0658: sem o resumo (falhou aqui) o chip vem sem a contagem.
      'A decidir',
      'Pagas',
      'Recorridas',
      'Canceladas',
    ]);
    expect(chips[0].getAttribute('aria-checked')).toBe('true');

    chips[4].click();
    fixture.detectChanges();
    expect(lastCall()).toMatchObject({ status: 'CONTESTED', page: 0 });
    chips[5].click();
    fixture.detectChanges();
    expect(lastCall()).toMatchObject({ status: 'CANCELED', page: 0 });
  });

  it('a folha Filtros só recarrega no Aplicar e o botão conta os filtros ativos', async () => {
    const fixture = await mount();
    const calls = list.mock.calls.length;
    host(fixture).querySelector<HTMLButtonElement>('button[aria-label="Abrir filtros"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const sheet = document.querySelector('app-filter-sheet') as HTMLElement;
    expect(sheet.textContent).toContain('Gravidade');
    const grave = Array.from(sheet.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(
      (b) => b.textContent?.trim() === 'Grave',
    )!;
    grave.click();
    const from = sheet.querySelector<HTMLInputElement>('[data-filter-from]')!;
    from.value = '2026-11-01';
    from.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(list.mock.calls.length).toBe(calls);

    sheet.querySelector<HTMLButtonElement>('[data-filter-apply]')!.click();
    fixture.detectChanges();
    expect(lastCall()).toMatchObject({ severity: 'GRAVE', from: '2026-11-01', page: 0 });
    const badge = host(fixture).querySelector('[data-filter-count]');
    expect(badge?.textContent?.trim()).toBe('2');
    expect(
      host(fixture).querySelector('app-filter-button button')!.getAttribute('aria-label'),
    ).toBe('Abrir filtros, 2 ativos');
  });

  it('"Limpar filtros" zera o rascunho; o veículo travado da Gerência continua', async () => {
    const fixture = await mount('v-1');
    host(fixture).querySelector<HTMLButtonElement>('button[aria-label="Abrir filtros"]')!.click();
    fixture.detectChanges();
    const sheet = document.querySelector('app-filter-sheet') as HTMLElement;
    expect(sheet.querySelector('[data-filter-vehicle]')).toBeNull();

    sheet.querySelector<HTMLButtonElement>('[data-filter-clear]')!.click();
    sheet.querySelector<HTMLButtonElement>('[data-filter-apply]')!.click();
    fixture.detectChanges();
    expect(lastCall()).toMatchObject({ vehicleId: 'v-1', severity: undefined, sort: 'infraction_date_desc' });
  });

  it('só a multa achada pela consulta ganha o chip de origem', async () => {
    const fixture = await mount();
    const cards = Array.from(host(fixture).querySelectorAll('article'));
    expect(cards[0].querySelector('[data-fine-origin]')).toBeNull();
    expect(cards[1].querySelector('[data-fine-origin]')?.textContent?.trim()).toBe(
      'Achada na busca de multas',
    );
    // O status da linha usa os rótulos da prancha.
    expect(cards[1].textContent).toContain('Em aberto');
  });
});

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
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

/**
 * Lista de multas (canvas "Multas: redesenho (15/12)"): os tiles filtram, a situação e o resto
 * moram na folha "Filtros" (rascunho que só vale no Aplicar).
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

  const openSheet = async (fixture: Awaited<ReturnType<typeof mount>>) => {
    host(fixture).querySelector<HTMLButtonElement>('button[aria-label^="Abrir filtros"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return document.querySelector('app-filter-sheet') as HTMLElement;
  };

  it('sem fileira de chips em cima da lista: a situação mora na folha Filtros', async () => {
    const fixture = await mount();
    expect(host(fixture).querySelector('[aria-label="Filtrar por status"]')).toBeNull();
    const sheet = await openSheet(fixture);
    const status = Array.from(
      sheet.querySelectorAll<HTMLButtonElement>('[aria-labelledby="fines-filter-status"] [role="radio"]'),
    );
    expect(status.map((c) => c.textContent?.trim())).toEqual([
      'Todas',
      'Em aberto',
      'A decidir',
      'Pagas',
      'Recorridas',
      'Canceladas',
    ]);
    status[4].click();
    sheet.querySelector<HTMLButtonElement>('[data-filter-apply]')!.click();
    fixture.detectChanges();
    expect(lastCall()).toMatchObject({ status: 'CONTESTED', page: 0 });
  });

  describe('tiles que filtram (canvas 15/12)', () => {
    const tile = (fixture: Awaited<ReturnType<typeof mount>>, key: string) =>
      host(fixture).querySelector<HTMLElement>(`[data-kpi="${key}"]`)!;

    it('"Em aberto" filtra PENDING e fica com o anel; tocar de novo volta para todas', async () => {
      const fixture = await mount();
      tile(fixture, 'open').click();
      fixture.detectChanges();
      expect(lastCall()).toMatchObject({ status: 'PENDING', sort: 'infraction_date_desc', page: 0 });
      expect(tile(fixture, 'open').getAttribute('aria-pressed')).toBe('true');
      expect(tile(fixture, 'open').querySelector('[data-kpi-filtering]')).not.toBeNull();
      tile(fixture, 'open').click();
      fixture.detectChanges();
      expect(lastCall().status).toBeUndefined();
      expect(tile(fixture, 'open').getAttribute('aria-pressed')).toBe('false');
    });

    it('"A decidir" filtra responsibilityPending=true, sem status', async () => {
      const fixture = await mount();
      tile(fixture, 'decide').click();
      fixture.detectChanges();
      expect(lastCall()).toMatchObject({ responsibilityPending: true, page: 0 });
      expect(lastCall().status).toBeUndefined();
      expect(tile(fixture, 'decide').getAttribute('aria-pressed')).toBe('true');
    });

    it('"Vencem em 7 dias": em aberto, o vencimento mais perto primeiro; sair volta a ordem', async () => {
      const fixture = await mount();
      tile(fixture, 'dueSoon').click();
      fixture.detectChanges();
      expect(lastCall()).toMatchObject({ status: 'PENDING', sort: 'due_date_asc' });
      expect(tile(fixture, 'dueSoon').getAttribute('aria-pressed')).toBe('true');
      expect(tile(fixture, 'open').getAttribute('aria-pressed')).toBe('false');
      tile(fixture, 'open').click();
      fixture.detectChanges();
      expect(lastCall()).toMatchObject({ status: 'PENDING', sort: 'infraction_date_desc' });
    });
  });

  it('a folha Filtros só recarrega no Aplicar e o botão conta os filtros ativos', async () => {
    const fixture = await mount();
    const calls = list.mock.calls.length;
    const sheet = await openSheet(fixture);
    expect(sheet.textContent).toContain('Gravidade');
    const grave = Array.from(
      sheet.querySelectorAll<HTMLButtonElement>('[aria-labelledby="fines-filter-severity"] [role="radio"]'),
    ).find(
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

  it('o chip da linha usa os rótulos da prancha; a origem não vira mais um chip na lista', async () => {
    const fixture = await mount();
    const cards = Array.from(host(fixture).querySelectorAll('[data-fine-card]'));
    expect(cards[0].querySelector('[data-fine-status]')?.textContent?.trim()).toBe('Paga');
    expect(cards[1].querySelector('[data-fine-status]')?.textContent?.trim()).toBe('Em aberto');
    expect(host(fixture).querySelector('[data-fine-origin]')).toBeNull();
  });
});

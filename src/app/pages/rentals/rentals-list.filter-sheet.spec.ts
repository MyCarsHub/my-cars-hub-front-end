import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RentalsList } from './rentals-list';
import { RentalService } from './rental.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';

/**
 * FEAT-0596 (absorve FEAT-0606) — Aluguéis usa a mesma folha "Filtros" da lista de Multas
 * (`app-filter-sheet` + `app-filter-button`): mesmos textos, rascunho que só vale no Aplicar.
 */
describe('RentalsList — folha Filtros compartilhada', () => {
  let list: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    list = vi.fn().mockReturnValue(of({ content: [], totalElements: 0 }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'alugueis', component: RentalsList }]),
        provideNoopAnimations(),
        {
          provide: RentalService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(0),
            list,
          },
        },
        {
          provide: VehiclesService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [] })) },
        },
        { provide: DriverService, useValue: { list: vi.fn().mockReturnValue(of({ content: [] })) } },
        { provide: NotificationService, useValue: { push: vi.fn(), success: vi.fn() } },
      ],
    });
  });

  it('abre a folha compartilhada, só recarrega no Aplicar e o botão conta o filtro', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/alugueis', RentalsList);
    harness.detectChanges();
    const host = harness.routeNativeElement as HTMLElement;

    host.querySelector<HTMLButtonElement>('app-filter-button button')!.click();
    harness.detectChanges();
    const sheet = document.querySelector('app-filter-sheet') as HTMLElement;
    expect(sheet).not.toBeNull();
    expect(sheet.querySelector('[data-filter-clear]')?.textContent?.trim()).toBe('Limpar filtros');
    expect(sheet.querySelector('[data-filter-apply]')?.textContent?.trim()).toBe('Aplicar');

    // Campos de 16px (abaixo disso o iOS dá zoom) e cantos iguais aos da folha de Multas.
    const fields = Array.from(sheet.querySelectorAll<HTMLElement>('select, input'));
    expect(fields.length).toBeGreaterThan(0);
    for (const f of fields) {
      expect(f.className).toContain('text-base');
      expect(f.className).toContain('rounded-xl');
      expect(f.className).not.toContain('text-sm');
    }

    const calls = list.mock.calls.length;
    const from = sheet.querySelector<HTMLInputElement>('input[type="date"]')!;
    from.value = '2026-12-01';
    from.dispatchEvent(new Event('input'));
    harness.detectChanges();
    expect(list.mock.calls.length).toBe(calls);

    sheet.querySelector<HTMLButtonElement>('[data-filter-apply]')!.click();
    harness.detectChanges();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-12-01' }));
    expect(host.querySelector('app-filter-button button')!.getAttribute('aria-label')).toBe(
      'Abrir filtros, 1 ativo',
    );
  });
});

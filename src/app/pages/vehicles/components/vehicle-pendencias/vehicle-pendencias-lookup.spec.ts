import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { VehiclePendencias } from './vehicle-pendencias';
import type { VehiclePendencia } from '../../../../types/vehicle-pendencia.types';
import { everyTestAsOwner } from '../../../../services/staff-access.testing';

everyTestAsOwner();

function fine(over: Partial<VehiclePendencia> = {}): VehiclePendencia {
  return {
    type: 'FINE',
    id: 'p-1',
    targetId: 'f-1',
    description: 'Excesso de velocidade até 20%',
    dueDate: '2027-01-05',
    amountCents: 13016,
    daysUntilDue: 22,
    urgency: 'LATER',
    dueHodometer: null,
    source: 'DIRECTD',
    foundAt: '2026-12-02T09:15:00',
    ...over,
  };
}

/** FEAT-0617 — a multa da busca diz "Achada na busca de multas" nas pendências do carro. */
describe('VehiclePendencias — multa achada na busca', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [VehiclePendencias], providers: [provideRouter([])] });
  });

  function render(items: VehiclePendencia[]): HTMLElement {
    const fixture = TestBed.createComponent(VehiclePendencias);
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('multa da busca: nota com o dia em que foi achada', () => {
    const row = render([fine()]).querySelector('a[data-pendencia="FINE"]');
    expect(row?.textContent).toContain('Achada na busca de multas em 02/12');
  });

  it('multa lançada à mão ou resposta antiga sem `source`: sem nota', () => {
    expect(render([fine({ source: 'MANUAL' })]).textContent).not.toContain('Achada na busca');
    expect(render([fine({ source: undefined, foundAt: undefined })]).textContent).not.toContain('Achada na busca');
  });

  it('carro sem RENAVAM (FEAT-0625): a pendência nova diz a frase e leva à edição', () => {
    const renavam = {
      ...fine({ source: null, foundAt: null }),
      id: 'p-2',
      type: 'MISSING_RENAVAM',
      targetId: 'v-1',
      description: 'Falta o RENAVAM',
      dueDate: null,
      amountCents: null,
      daysUntilDue: null,
      urgency: 'NO_DATE',
    } as unknown as VehiclePendencia;
    const el = render([renavam]);
    const row = el.querySelector('a[data-pendencia="MISSING_RENAVAM"]');
    expect(row?.textContent).toContain('Falta o RENAVAM');
    expect(row?.textContent).toContain('Sem ele, a busca de multas não confere este carro');
    expect(row?.getAttribute('href')).toBe('/veiculos/v-1/editar');
    expect(row?.querySelector('app-status-chip')).toBeNull();
  });

  it('pendência de RENAVAM sem targetId: nunca monta "/veiculos//editar"', () => {
    const renavam = {
      ...fine({ source: null, foundAt: null }),
      id: 'p-3',
      type: 'MISSING_RENAVAM',
      targetId: null,
      urgency: 'NO_DATE',
    } as unknown as VehiclePendencia;
    const href = render([renavam]).querySelector('a[data-pendencia="MISSING_RENAVAM"]')?.getAttribute('href');
    expect(href).toBe('/veiculos');
  });

  it('sem linhas entre as pendências e só a escala de tipos (padrão do dono)', () => {
    const el = render([fine(), fine({ id: 'p-2', type: 'IPVA' })]);
    // Só o que este bloco desenha: o título do grupo é do app-list-group compartilhado.
    const own = Array.from(el.querySelectorAll('[data-pendencias-note], table tr, th, td, small'));
    const classes = own.map((e) => e.getAttribute('class') ?? '');
    expect(classes.filter((c) => /\bborder-[tb]\b/.test(c))).toEqual([]);
    expect(classes.filter((c) => /text-\[\d/.test(c))).toEqual([]);
  });
});

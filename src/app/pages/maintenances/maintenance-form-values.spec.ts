import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { MaintenancesService } from '../../services/maintenances.service';
import { VehiclesService } from '../../services/vehicles.service';
import { MaintenanceForm } from './maintenance-form';

const VEHICLE = { id: 'veh-1', plate: 'TST1B11', brand: 'Fiat', model: 'Argo' };

function setup(next: boolean) {
  const create = vi.fn().mockReturnValue(EMPTY);
  TestBed.configureTestingModule({
    imports: [MaintenanceForm],
    providers: [
      ...lookProviders(next),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
      { provide: MaintenancesService, useValue: { getOne: vi.fn(), create, update: vi.fn(), remove: vi.fn() } },
      {
        provide: VehiclesService,
        useValue: { getOne: () => of(VEHICLE), list: () => of({ content: [VEHICLE], page: 0, size: 20, total: 1 }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(MaintenanceForm);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  const field = (name: string) => host.querySelector<HTMLInputElement>(`input[formcontrolname="${name}"], [data-control="${name}"] input`)!;
  const type = (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  /** Como no teclado: entra no fim do que o campo mostra depois do toque. */
  const tapAndType = (name: string, keys: string) => {
    field(name).focus();
    type(name, field(name).value + keys);
  };
  const leave = (name: string) => {
    field(name).blur();
    fixture.detectChanges();
  };
  const fillTheRest = () => {
    host.querySelector<HTMLButtonElement>('[data-testid="maint-vehicle"]')!.click();
    fixture.detectChanges();
    host.querySelector<HTMLElement>('[data-testid="maint-vehicle-veh-1"]')!.click();
    fixture.detectChanges();
    // No visual novo a data é digitada num campo sem `formControlName`: aqui só importa que ela exista.
    const { form } = fixture.componentInstance as unknown as { form: { patchValue(v: object): void } };
    form.patchValue({ serviceDate: '2026-12-28', description: 'Troca de óleo' });
    fixture.detectChanges();
  };
  const submit = () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  return { fixture, host, create, field, type, tapAndType, leave, fillTheRest, submit };
}

describe.each(LOOKS)('MaintenanceForm, valores ($look)', ({ next }) => {
  it.each(['labourReais', 'discountReais', 'surchargeReais'])('%s: digitar no "0,00" troca o zero, não soma ao fim', (name) => {
    const { field, tapAndType, leave } = setup(next);
    expect(field(name).value).toBe('0,00');
    tapAndType(name, '80');
    expect(field(name).value).toBe('80');
    leave(name);
    expect(field(name).value).toBe('80');
    expect(field(name).getAttribute('aria-invalid')).not.toBe('true');
  });

  it('o valor de cada peça também troca o zero', () => {
    const { fixture, host, field, tapAndType } = setup(next);
    [...host.querySelectorAll('button')].find((b) => /Adicionar peça/.test(b.textContent ?? ''))!.click();
    fixture.detectChanges();
    tapAndType('unitPriceReais', '45');
    expect(field('unitPriceReais').value).toBe('45');
  });

  it('entrar e sair sem digitar, ou apagar tudo, volta ao "0,00" sem erro', () => {
    const { field, type, leave } = setup(next);
    field('labourReais').focus();
    leave('labourReais');
    expect(field('labourReais').value).toBe('0,00');
    field('labourReais').focus();
    type('labourReais', '');
    leave('labourReais');
    expect(field('labourReais').value).toBe('0,00');
    expect(field('labourReais').getAttribute('aria-invalid')).not.toBe('true');
  });

  it('um valor que já existe não some ao tocar', () => {
    const { field, type, leave } = setup(next);
    type('labourReais', '120,50');
    field('labourReais').focus();
    expect(field('labourReais').value).toBe('120,50');
    leave('labourReais');
    expect(field('labourReais').value).toBe('120,50');
  });

  it('sem custo nada diz pronto, e o envio avisa antes de ir ao servidor', () => {
    const { host, create, type, fillTheRest, submit } = setup(next);
    fillTheRest();
    if (next) {
      const notes = [...host.querySelectorAll('[data-form-note] p')].map((p) => p.textContent!.trim());
      expect(notes).toEqual(['Falta para cadastrar', 'Custo']);
    } else {
      expect(host.querySelector('app-step-progress')!.getAttribute('aria-valuenow')).toBe('2');
      expect(host.querySelector('app-step-progress')!.textContent).not.toContain('100%');
    }
    submit();
    expect(create).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Informe ao menos um custo: peças, mão de obra ou acréscimos.');

    type('labourReais', '80');
    if (!next) expect(host.querySelector('app-step-progress')!.textContent).toContain('100% concluído');
    submit();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ labourCostCents: 8000 }), expect.anything());
  });

  it('desconto do tamanho do custo: diz que zera o total, sem ir ao servidor', () => {
    const { host, create, type, fillTheRest, submit } = setup(next);
    fillTheRest();
    type('labourReais', '80');
    type('discountReais', '80');
    submit();
    expect(create).not.toHaveBeenCalled();
    expect(host.textContent).toContain('O desconto zera o custo total');
  });
});

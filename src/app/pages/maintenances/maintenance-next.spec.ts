import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';
import { todayInBusinessTz } from '../../utils/business-clock';
import { MaintenanceDetail } from './maintenance-detail';
import { MaintenanceForm } from './maintenance-form';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const ITEM = {
  id: 'a', vehicleId: 'v1', type: 'OIL', description: 'Troca de óleo', serviceDate: '2026-11-21', costCents: 28000,
  items: [{ id: 'p', position: 1, name: 'Peça', quantity: 1, unitPriceCents: 14000, totalCents: 14000 }],
  labourCostCents: 14000, discountCents: 0, surchargeCents: 0, status: 'SCHEDULED', paidBy: 'COMPANY',
};

/** Manutenção no visual novo: as palavras do desenho. */
describe('Manutenção no visual novo', () => {
  function setup(id: string | null): HttpTestingController {
    const map = convertToParamMap(id ? { id } : {});
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(), provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: map, queryParamMap: convertToParamMap({}) }, paramMap: of(map) } },
      ],
    });
    return TestBed.inject(HttpTestingController);
  }

  it('o detalhe diz "Óleo e filtros", "Vence hoje" e "Falta anexar" sem alarme', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/maintenances/a')).flush({ ...ITEM, nextServiceDate: todayInBusinessTz() });
    f.detectChanges();
    http.match((r) => r.url.endsWith('/a/documents')).forEach((r) => r.flush([]));
    f.detectChanges();
    const text = (f.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Óleo e filtros');
    expect(text).toContain('Vence hoje');
    expect(text).toContain('Falta anexar');
    expect(text).not.toContain('Falta enviar');
  });

  it('a descrição comprida para em 3 linhas no título e fica inteira em Serviço', () => {
    const open = (description: string) => {
      const http = setup('a');
      const f = TestBed.createComponent(MaintenanceDetail);
      f.detectChanges();
      http.expectOne((r) => r.url.endsWith('/maintenances/a')).flush({ ...ITEM, description });
      f.detectChanges();
      const dom = f.nativeElement as HTMLElement;
      return {
        layout: dom.querySelector('app-default-page-layout')!.className,
        service: dom.querySelector('[data-card="service"]')!.textContent!,
      };
    };
    const long = 'Troca de óleo, filtros de ar, de combustível e de cabine, pastilhas dianteiras e revisão dos freios traseiros';
    const cut = open(long);
    expect(cut.layout).toContain('[&_h1]:line-clamp-3');
    expect(cut.service).toContain(long);
    TestBed.resetTestingModule();
    const short = open('Troca de óleo');
    expect(short.layout).not.toContain('line-clamp');
    expect(short.service).not.toContain('Troca de óleo');
  });

  it('nome de peça e acréscimo compridos, sem espaço, quebram em vez de empurrar o preço', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    const code = 'KITEMBREAGEMLUK620306100COMATUADORHIDRAULICO0123456';
    const items = [{ ...ITEM.items[0], name: code }];
    http
      .expectOne((r) => r.url.endsWith('/maintenances/a'))
      .flush({ ...ITEM, items, surchargeCents: 500, surchargeNote: code });
    f.detectChanges();
    const costs = (f.nativeElement as HTMLElement).querySelector('[data-card="costs"]')!;
    const typed = [...costs.querySelectorAll('dt')].filter((dt) => dt.textContent!.includes(code));
    expect(typed).toHaveLength(2);
    for (const dt of typed) {
      expect(dt.classList).toContain('min-w-0!');
      expect(dt.classList).toContain('wrap-anywhere');
      expect(dt.nextElementSibling!.classList).toContain('shrink-0');
    }
  });

  it('só agendada: ninguém pagou ainda, então pergunta quem vai pagar', () => {
    setup(null);
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const title = () => (f.nativeElement as HTMLElement).querySelector('[data-card="paid-by"]')!.textContent;
    expect(title()).toContain('Quem vai pagar?');
    (f.componentInstance as unknown as { form: { patchValue(v: object): void } }).form.patchValue({ status: 'DONE' });
    f.detectChanges();
    expect(title()).toContain('Quem pagou?');
  });

  it('o cadastro que só tem arquivo por enviar diz Salvar, e não Cadastrar', () => {
    const http = setup(null);
    const f = TestBed.createComponent(MaintenanceForm);
    const dom = f.nativeElement as HTMLElement;
    f.detectChanges();
    const page = f.componentInstance as unknown as {
      form: { patchValue(v: object): void };
      onDocFilePicked(picked: { kind: string; file: File }): void;
    };
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: 'Revisão', labourReais: '10,00' });
    page.onDocFilePicked({ kind: 'NOTA_FISCAL', file: new File(['x'], 'nota.pdf', { type: 'application/pdf' }) });
    f.detectChanges();
    const bar = () => dom.querySelector('app-sticky-action-bar')!.textContent;
    expect(bar()).toContain('Cadastrar');
    dom.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    http.expectOne((r) => r.url.endsWith('/novo/documents')).flush({ message: 'Arquivo recusado.' }, { status: 422, statusText: 'x' });
    f.detectChanges();
    expect(bar()).toContain('Salvar');
    expect(bar()).not.toContain('Cadastrar');
  });
});

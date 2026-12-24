import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { watchScroll } from '../../components/alert-banner/banner-in-view.testing';
import type { Maintenance } from '../../types/maintenance.types';
import { MaintenanceDetail } from './maintenance-detail';
import { MaintenanceForm } from './maintenance-form';
import { openSaved } from '../../components/core/result-sheet/saved-moment.testing';

const ITEM: Maintenance = {
  id: 'a', createdDate: '2026-12-01T09:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', type: 'OIL',
  description: 'Troca de óleo', serviceDate: '2026-11-21', hodometerReading: 48000, costCents: 28000,
  items: [{ id: 'p', position: 1, name: 'Óleo 5W30', quantity: 3.5, unitPriceCents: 4000, totalCents: 14000 }],
  labourCostCents: 14000, discountCents: 0, surchargeCents: 0, surchargeNote: null, provider: 'Oficina Exemplo',
  invoiceNumber: 'NF-0001', nextServiceDate: '2027-02-19', nextServiceHodometer: 58000, status: 'SCHEDULED',
  notes: 'Nota', paidBy: 'COMPANY',
};

interface FormPage {
  form: { patchValue(v: Record<string, unknown>): void; getRawValue(): Record<string, unknown> };
  items: { at(i: number): { patchValue(v: Record<string, unknown>): void } };
  addItem(): void;
  onDocFilePicked(picked: { kind: string; file: File }): void;
}
interface DetailPage {
  askDelete(): void;
  confirmDelete(): void;
  askConclude(): void;
  confirmConclude(km: number): void;
  confirmCancel(): void;
}

/** O que as telas de manutenção mandam ao servidor é igual nos dois visuais, e um toque a mais não repete. */
describe.each(LOOKS)('Manutenção, o que vai ao servidor ($look)', ({ next }) => {
  const params = new BehaviorSubject(convertToParamMap({}));

  function setup(id: string | null = null): HttpTestingController {
    params.next(convertToParamMap(id ? { id } : {}));
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next), provideRouter([]), provideNoopAnimations(), provideHttpClient(), provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { get snapshot() { return { paramMap: params.value, queryParamMap: convertToParamMap({}) }; }, paramMap: params },
        },
      ],
    });
    return TestBed.inject(HttpTestingController);
  }
  const dom = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const text = (f: ComponentFixture<unknown>) => dom(f).textContent ?? '';
  function save(f: ComponentFixture<unknown>): void {
    dom(f).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    f.detectChanges();
  }
  function writes(http: HttpTestingController) {
    return http.match((r) => r.method !== 'GET');
  }
  function answer(http: HttpTestingController, f: ComponentFixture<unknown>, id = 'a', body: Partial<Maintenance> = {}): void {
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith(`/maintenances/${id}`)).flush({ ...ITEM, id, ...body });
    f.detectChanges();
  }
  const wire = (t: { request: { method: string; url: string; body: unknown } }) => ({
    method: t.request.method, url: t.request.url.replace(/^.*\/v1/, ''), body: t.request.body,
  });

  it('cadastrar com peças, duas vezes o botão, um pedido só', () => {
    const http = setup();
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.addItem();
    page.items.at(0).patchValue({ name: ' Óleo ', quantity: '3,5', unitPriceReais: '1.500,50' });
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: ' Revisão ', labourReais: '90,00', status: 'DONE', hodometerReading: '150.000' });
    f.detectChanges();
    save(f);
    save(f);
    expect(writes(http).map(wire)).toEqual([{
      method: 'POST', url: '/maintenances',
      body: {
        vehicleId: 'v1', type: 'PREVENTIVE', description: 'Revisão', serviceDate: '2026-12-10', hodometerReading: 150000,
        items: [{ name: 'Óleo', quantity: 3.5, unitPriceCents: 150050 }], labourCostCents: 9000, discountCents: 0,
        surchargeCents: 0, surchargeNote: null, provider: null, invoiceNumber: null, nextServiceDate: null,
        nextServiceHodometer: null, status: 'DONE', notes: null, paidBy: 'COMPANY',
      },
    }]);
  });

  it('a nota escolhida no cadastro sobe depois de salvar', () => {
    const http = setup();
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: 'Revisão', labourReais: '10,00' });
    page.onDocFilePicked({ kind: 'NOTA_FISCAL', file: new File(['x'], 'nota.pdf', { type: 'application/pdf' }) });
    f.detectChanges();
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    const [upload] = writes(http);
    expect(upload.request.url).toMatch(/\/maintenances\/novo\/documents$/);
    expect((upload.request.body as FormData).get('kind')).toBe('NOTA_FISCAL');
  });

  it('quem sai da tela com o cadastro no caminho não é levado de volta, e a nota ainda sobe', () => {
    const http = setup();
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: 'Revisão', labourReais: '10,00' });
    page.onDocFilePicked({ kind: 'NOTA_FISCAL', file: new File(['x'], 'nota.pdf', { type: 'application/pdf' }) });
    f.detectChanges();
    save(f);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    f.destroy();
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    const uploads = writes(http);
    expect(uploads.map((one) => wire(one).url)).toEqual(['/maintenances/novo/documents']);
    uploads[0].flush({});
    expect(go).not.toHaveBeenCalled();
  });

  /** O cadastro pronto para salvar, com estes arquivos. */
  function filled(kinds: readonly string[] = []): { http: HttpTestingController; f: ComponentFixture<MaintenanceForm>; page: FormPage } {
    const http = setup();
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ vehicleId: 'v1', serviceDate: '2026-12-10', description: 'Revisão', labourReais: '10,00' });
    for (const kind of kinds) page.onDocFilePicked({ kind, file: new File(['x'], `${kind}.pdf`, { type: 'application/pdf' }) });
    f.detectChanges();
    return { http, f, page };
  }

  it('saiu no meio e a nota foi recusada: o aviso diz qual manutenção, que ela foi salva e a nota não', () => {
    const { http, f } = filled(['NOTA_FISCAL']);
    const told = vi.spyOn(TestBed.inject(NotificationService), 'error');
    save(f);
    f.destroy();
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo', description: 'Revisão' });
    writes(http)[0].flush({ fieldErrors: { file: 'Arquivo recusado.' } }, { status: 400, statusText: 'x' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toMatch(/Revisão.*foi salva.*Arquivo recusado\./);
  });

  it('saiu no meio e o cadastro foi recusado: o aviso diz de qual manutenção é', () => {
    const { http, f } = filled();
    const told = vi.spyOn(TestBed.inject(NotificationService), 'error');
    save(f);
    f.destroy();
    http.expectOne((r) => r.method === 'POST').flush({ message: 'Data inválida.' }, { status: 400, statusText: 'x' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toMatch(/Revisão.*Data inválida\./);
  });

  it('salvou e o detalhe ainda está abrindo: outro toque não manda nada', () => {
    const { http, f } = filled();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValue(new Promise(() => undefined));
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    f.detectChanges();
    save(f);
    expect(writes(http)).toHaveLength(0);
  });

  it('a sessão mudou: o arquivo que ainda esperava não sobe', () => {
    const { http, f } = filled(['NOTA_FISCAL', 'OTHER']);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    const [first, ...more] = writes(http);
    expect(more).toHaveLength(0);
    TestBed.inject(SessionService).clear();
    first.flush({});
    expect(writes(http)).toHaveLength(0);
    expect(go).not.toHaveBeenCalled();
  });

  it('a resposta da edição anterior não troca qual manutenção está sendo editada', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    answer(http, f);
    save(f);
    const late = http.expectOne((r) => r.method === 'PUT');
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b', { description: 'Pastilhas de freio' });
    late.flush(ITEM);
    f.detectChanges();
    save(f);
    expect(wire(http.expectOne((r) => r.method === 'PUT'))).toMatchObject({
      url: '/maintenances/b', body: { description: 'Pastilhas de freio' },
    });
  });

  it.each([
    ['não abre', () => Promise.resolve(false)],
    ['falha ao abrir', () => Promise.reject(new Error('sem conexão'))],
  ])('salvou e o detalhe %s: o formulário volta, e salvar de novo atualiza a mesma', async (_, go) => {
    const { http, f } = filled();
    vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(go);
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    openSaved(next);
    await f.whenStable();
    f.detectChanges();
    save(f);
    expect(writes(http).map((one) => [wire(one).method, wire(one).url])).toEqual([['PUT', '/maintenances/novo']]);
  });

  it('o detalhe não abriu porque a pessoa foi para outra edição: a anterior não volta', async () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    answer(http, f);
    let settle: (ok: boolean) => void = () => undefined;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValue(new Promise((done) => (settle = done)));
    save(f);
    http.expectOne((r) => r.method === 'PUT').flush(ITEM);
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b');
    settle(false);
    await f.whenStable();
    save(f);
    expect(wire(http.expectOne((r) => r.method === 'PUT')).url).toBe('/maintenances/b');
  });

  describe('a fila de arquivos e a troca de empresa', () => {
    afterEach(() => TestBed.inject(SessionService).clear());

    it('trocou no meio da fila: um aviso com quantos faltaram, sem nome nenhum', () => {
      const { http, f } = filled(['NOTA_FISCAL', 'OTHER']);
      const notes = TestBed.inject(NotificationService);
      const [warned, told] = [vi.spyOn(notes, 'warning'), vi.spyOn(notes, 'error')];
      save(f);
      http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
      const [first] = writes(http);
      TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
      f.destroy();
      first.flush({});
      expect(writes(http)).toHaveLength(0);
      expect(warned).toHaveBeenCalledExactlyOnceWith('Você trocou de empresa e 1 arquivo não terminou de subir.');
      expect(told).not.toHaveBeenCalled();
    });

    it('o que estava subindo falhou depois da troca: conta junto, no mesmo aviso', () => {
      const { http, f } = filled(['NOTA_FISCAL', 'OTHER']);
      const notes = TestBed.inject(NotificationService);
      const [warned, told] = [vi.spyOn(notes, 'warning'), vi.spyOn(notes, 'error')];
      save(f);
      http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
      const [first] = writes(http);
      TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
      f.destroy();
      first.flush(null, { status: 400, statusText: 'x' });
      expect(warned).toHaveBeenCalledExactlyOnceWith('Você trocou de empresa e 2 arquivos não terminaram de subir.');
      expect(told).not.toHaveBeenCalled();
    });

    it('saiu da conta: nenhum aviso', () => {
      const { http, f } = filled(['NOTA_FISCAL', 'OTHER']);
      const notes = TestBed.inject(NotificationService);
      const [warned, told] = [vi.spyOn(notes, 'warning'), vi.spyOn(notes, 'error')];
      save(f);
      http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
      const [first] = writes(http);
      TestBed.inject(SessionService).clear();
      f.destroy();
      first.flush({});
      expect(warned).not.toHaveBeenCalled();
      expect(told).not.toHaveBeenCalled();
    });
  });

  it('a resposta se perdeu: a tela não diz que não salvou, e leva à lista para conferir', () => {
    const { http, f } = filled();
    save(f);
    http.expectOne((r) => r.method === 'POST').error(new ProgressEvent('error'));
    f.detectChanges();
    const banner = dom(f).querySelector('app-alert-banner')!;
    expect(banner.textContent).toContain('A manutenção pode ter sido salva.');
    expect(banner.textContent).not.toContain('Não foi possível salvar');
    expect(banner.querySelector('a[href="/manutencoes"]')).not.toBeNull();
  });

  it('a resposta da nota se perdeu: a tela diz que ela pode ter subido', () => {
    const { http, f } = filled(['NOTA_FISCAL']);
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...ITEM, id: 'novo' });
    writes(http)[0].flush(null, { status: 503, statusText: 'x' });
    f.detectChanges();
    expect(dom(f).querySelector('app-alert-banner')!.textContent).toMatch(/foi salva.*arquivo pode ter sido enviado/);
  });

  it('cada escrita do formulário é dona do erro dela', () => {
    const { http, f } = filled(['NOTA_FISCAL']);
    save(f);
    const post = http.expectOne((r) => r.method === 'POST');
    expect(post.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    post.flush({ ...ITEM, id: 'novo' });
    const [upload] = writes(http);
    expect(upload.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    upload.flush(null, { status: 400, statusText: 'x' });
    f.detectChanges();
    save(f);
    expect(http.expectOne((r) => r.method === 'PUT').request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
  });

  it('a edição pede só o carro dela, não a frota inteira', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    answer(http, f);
    http.expectNone((r) => r.method === 'GET' && r.url.endsWith('/vehicles'));
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/vehicles/v1')).flush({ id: 'v1', plate: 'TST0A10', brand: 'Chevrolet', model: 'Onix' });
    f.detectChanges();
    expect(text(f)).toContain('Onix');
  });

  it('o endereço muda de uma edição para outra: salva a que está no endereço', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ notes: 'Da primeira' });
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b', { description: 'Pastilhas de freio', items: [], notes: null });
    save(f);
    const put = http.expectOne((r) => r.method === 'PUT');
    expect(wire(put)).toMatchObject({ url: '/maintenances/b', body: { description: 'Pastilhas de freio', items: [], notes: null } });
  });

  it('editar, e o que foi digitado fica quando o servidor recusa', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceForm);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ notes: 'Outra', paidBy: 'DRIVER' });
    f.detectChanges();
    save(f);
    const put = http.expectOne((r) => r.method === 'PUT');
    expect(wire(put)).toEqual({
      method: 'PUT', url: '/maintenances/a',
      body: {
        type: 'OIL', description: 'Troca de óleo', serviceDate: '2026-11-21', hodometerReading: 48000,
        items: [{ name: 'Óleo 5W30', quantity: 3.5, unitPriceCents: 4000 }], labourCostCents: 14000, discountCents: 0,
        surchargeCents: 0, surchargeNote: null, provider: 'Oficina Exemplo', invoiceNumber: 'NF-0001',
        nextServiceDate: '2027-02-19', nextServiceHodometer: 58000, status: 'SCHEDULED', notes: 'Outra', paidBy: 'DRIVER',
      },
    });
    const typed = page.form.getRawValue();
    const seen = watchScroll();
    put.flush({ message: 'Falhou' }, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(page.form.getRawValue()).toEqual(typed);
    expect(dom(f).querySelector('app-alert-banner')).not.toBeNull();
    expect(seen).toHaveBeenCalledWith('APP-ALERT-BANNER');
  });

  it('concluir, cancelar e excluir', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.confirmConclude(49000);
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/a/conclude')).flush(ITEM);
    page.confirmCancel();
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/a/cancel')).flush(ITEM);
    page.confirmDelete();
    expect(writes(http).map(wire)).toEqual([{ method: 'DELETE', url: '/maintenances/a', body: null }]);
  });

  it.each([
    ['concluir', (page: DetailPage) => page.confirmConclude(49000), 'pode ter sido concluída'],
    ['cancelar', (page: DetailPage) => page.confirmCancel(), 'pode ter sido cancelada'],
    ['excluir', (page: DetailPage) => page.confirmDelete(), 'pode ter sido excluída'],
  ] as const)('%s sem resposta: a tela diz que pode ter dado certo, uma vez só', (_, act, words) => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    act(f.componentInstance as unknown as DetailPage);
    const [write] = writes(http);
    expect(write.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    write.flush(null, { status: 502, statusText: 'x' });
    f.detectChanges();
    expect(text(f)).toContain(words);
  });

  it('saiu do detalhe e a exclusão foi recusada: o aviso diz de qual manutenção é', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    const told = vi.spyOn(TestBed.inject(NotificationService), 'error');
    (f.componentInstance as unknown as DetailPage).confirmDelete();
    f.destroy();
    writes(http)[0].flush({ message: 'Já está em uma nota.' }, { status: 409, statusText: 'x' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toMatch(/Troca de óleo.*Já está em uma nota\./);
  });

  it('dois toques em Excluir fazem um pedido só', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.askDelete();
    page.confirmDelete();
    page.confirmDelete();
    expect(writes(http)).toHaveLength(1);
  });

  it('o endereço muda de manutenção: abre a outra, e nada da primeira aparece nem age nela', () => {
    const http = setup('a');
    const f = TestBed.createComponent(MaintenanceDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.confirmConclude(49000);
    const late = http.expectOne((r) => r.url.endsWith('/a/conclude'));
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b', { description: 'Pastilhas de freio' });
    late.flush({ ...ITEM, description: 'Troca de óleo' });
    f.detectChanges();
    expect(text(f)).toContain('Pastilhas de freio');
    expect(text(f)).not.toContain('Troca de óleo');
  });
});

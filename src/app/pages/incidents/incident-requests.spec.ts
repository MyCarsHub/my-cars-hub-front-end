import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Router, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { watchScroll } from '../../components/alert-banner/banner-in-view.testing';
import type { VehicleIncident } from '../../types/vehicle-incident.types';
import { IncidentDetail } from './incident-detail';
import { IncidentForm } from './incident-form';
import { IncidentStatusCard } from './incident-status-card';
import { openSaved } from '../../components/core/result-sheet/saved-moment.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const INCIDENT: VehicleIncident = {
  id: 'a', createdDate: '2026-12-07T13:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', rentalId: null,
  driverId: 'd1', insuranceId: null, incidentType: 'COLLISION', incidentTypeLabel: 'Colisão',
  occurredAt: '2026-12-07T12:00:41', location: 'Rua Exemplo, 200', description: 'Batida leve', atFaultParty: 'THIRD_PARTY',
  estimatedCostCents: 380000, actualCostCents: null, deductibleCents: 350000, indemnifiedAmountCents: null, netCostCents: 350000,
  insuranceClaimNumber: 'SIN-0001', insuranceStatus: 'APPROVED', insuranceStatusLabel: 'Aprovado', resolutionStatus: 'IN_REPAIR',
  resolutionStatusLabel: 'Em reparo', resolvedAt: null, thirdPartyName: 'Terceiro Exemplo', thirdPartyDocument: null,
  thirdPartyPhone: null, thirdPartyPlate: 'TST9Z99', notes: 'Nota', vehicleTakenOutOfService: null, paidBy: 'COMPANY',
};

interface FormPage {
  form: { patchValue(v: Record<string, unknown>): void; getRawValue(): Record<string, unknown> };
  files: { pick(kind: string, file: File): void };
}
interface DetailPage {
  askDelete(): void;
  confirmDelete(): void;
}
interface Card {
  resolutionOptions(): { target: string }[];
  insuranceOptions(): { target: string }[];
  openTransition(option: unknown): void;
  confirm(): void;
}

/** O que as telas de sinistro mandam ao servidor é igual nos dois visuais, e um toque a mais não repete. */
describe.each(LOOKS)('Sinistro, o que vai ao servidor ($look)', ({ next }) => {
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
  const wire = (t: { request: { method: string; url: string; body: unknown } }) => ({
    method: t.request.method, url: t.request.url.replace(/^.*\/v1/, ''), body: t.request.body,
  });
  const writes = (http: HttpTestingController) => http.match((r) => r.method !== 'GET');
  function save(f: ComponentFixture<unknown>): void {
    dom(f).querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    f.detectChanges();
  }
  function answer(http: HttpTestingController, f: ComponentFixture<unknown>, id = 'a', body: Partial<VehicleIncident> = {}): void {
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith(`/vehicle-incidents/${id}`)).flush({ ...INCIDENT, id, ...body });
    f.detectChanges();
  }
  function type(selector: string, value: string): void {
    const el = document.querySelector<HTMLInputElement>(selector)!;
    expect(el, selector).not.toBeNull();
    el.value = value;
    el.dispatchEvent(new Event('input'));
  }

  it('registrar, duas vezes o botão, um pedido só', () => {
    const http = setup();
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    (f.componentInstance as unknown as FormPage).form.patchValue({
      vehicleId: 'v1', occurredAt: '2026-12-07T12:00', description: ' Batida ', thirdPartyPlate: 'tst9z99', takeVehicleOutOfService: true,
    });
    f.detectChanges();
    save(f);
    save(f);
    expect(writes(http).map(wire)).toEqual([{
      method: 'POST', url: '/vehicle-incidents',
      body: {
        driverId: null, incidentType: 'COLLISION', occurredAt: '2026-12-07T12:00:00', location: null, description: 'Batida',
        atFaultParty: 'UNKNOWN', estimatedCostCents: null, deductibleCents: null, thirdPartyName: null, thirdPartyDocument: null,
        thirdPartyPhone: null, thirdPartyPlate: 'TST9Z99', notes: null, paidBy: 'COMPANY', vehicleId: 'v1', takeVehicleOutOfService: true,
      },
    }]);
  });

  it('editar, e o que foi digitado fica quando o servidor recusa', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ notes: 'Outra', occurredAt: '2026-12-07T12:05' });
    f.detectChanges();
    save(f);
    const put = http.expectOne((r) => r.method === 'PUT');
    expect(wire(put)).toEqual({
      method: 'PUT', url: '/vehicle-incidents/a',
      body: {
        driverId: 'd1', incidentType: 'COLLISION', occurredAt: '2026-12-07T12:05:00', location: 'Rua Exemplo, 200',
        description: 'Batida leve', atFaultParty: 'THIRD_PARTY', estimatedCostCents: 380000, deductibleCents: 350000,
        thirdPartyName: 'Terceiro Exemplo', thirdPartyDocument: null, thirdPartyPhone: null, thirdPartyPlate: 'TST9Z99',
        notes: 'Outra', paidBy: 'COMPANY',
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

  it('encerrar pede o custo real, e o seguro indenizado pede o valor', () => {
    const http = setup();
    const f = TestBed.createComponent(IncidentStatusCard);
    f.componentRef.setInput('incident', INCIDENT);
    f.detectChanges();
    const card = f.componentInstance as unknown as Card;
    card.openTransition(card.resolutionOptions().find((o) => o.target === 'RESOLVED'));
    f.detectChanges();
    card.confirm();
    expect(writes(http)).toHaveLength(0);
    type('#incident-actual-cost', next ? '4.100,50' : '4100.5');
    type('#incident-notes', ' Pronto ');
    f.detectChanges();
    card.confirm();
    card.confirm();
    const [close, ...again] = writes(http);
    expect(again).toHaveLength(0);
    expect(wire(close)).toEqual({
      method: 'PATCH', url: '/vehicle-incidents/a/resolution-status',
      body: { status: 'RESOLVED', actualCostCents: 410050, notes: 'Pronto' },
    });
    close.flush(INCIDENT);
    f.detectChanges();
    card.openTransition(card.insuranceOptions().find((o) => o.target === 'PAID'));
    f.detectChanges();
    type('#incident-indemnified', next ? '3.000,00' : '3000');
    f.detectChanges();
    card.confirm();
    expect(writes(http).map(wire)).toEqual([{
      method: 'PATCH', url: '/vehicle-incidents/a/insurance-status',
      body: { status: 'PAID', insuranceClaimNumber: 'SIN-0001', indemnifiedAmountCents: 300000, deductibleCents: 350000 },
    }]);
  });

  it('quem sai da tela com o registro no caminho não é levado de volta', () => {
    const http = setup();
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    (f.componentInstance as unknown as FormPage).form.patchValue({ vehicleId: 'v1', occurredAt: '2026-12-07T12:00', description: 'Batida' });
    f.detectChanges();
    save(f);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const post = http.expectOne((r) => r.method === 'POST');
    f.destroy();
    expect(post.cancelled).toBe(false);
    post.flush(INCIDENT);
    expect(go).not.toHaveBeenCalled();
  });

  /** O registro pronto para salvar, com estes arquivos. */
  function filled(kinds: readonly string[] = []): { http: HttpTestingController; f: ComponentFixture<IncidentForm> } {
    const http = setup();
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    const page = f.componentInstance as unknown as FormPage;
    page.form.patchValue({ vehicleId: 'v1', occurredAt: '2026-12-07T12:00', description: 'Batida' });
    for (const kind of kinds) page.files.pick(kind, new File(['x'], `${kind}.pdf`, { type: 'application/pdf' }));
    f.detectChanges();
    return { http, f };
  }

  it('saiu no meio: o anexo ainda sobe, e se for recusado o aviso diz de qual sinistro é', () => {
    const { http, f } = filled(['POLICE_REPORT']);
    const told = vi.spyOn(TestBed.inject(NotificationService), 'error');
    save(f);
    f.destroy();
    http.expectOne((r) => r.method === 'POST').flush({ ...INCIDENT, id: 'novo' });
    const uploads = writes(http);
    expect(uploads.map((one) => wire(one).url)).toEqual(['/vehicle-incidents/novo/documents']);
    uploads[0].flush({ fieldErrors: { file: 'Arquivo recusado.' } }, { status: 400, statusText: 'x' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toMatch(/Sinistro de 07\/12.*foi registrado.*Arquivo recusado\./);
  });

  it('saiu no meio e o registro foi recusado: o aviso diz de qual sinistro é', () => {
    const { http, f } = filled();
    const told = vi.spyOn(TestBed.inject(NotificationService), 'error');
    save(f);
    f.destroy();
    http.expectOne((r) => r.method === 'POST').flush({ message: 'Dia inválido.' }, { status: 400, statusText: 'x' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toMatch(/Sinistro de 07\/12.*Dia inválido\./);
  });

  it('a sessão mudou: o anexo que ainda esperava não sobe', () => {
    const { http, f } = filled(['POLICE_REPORT', 'OTHER']);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...INCIDENT, id: 'novo' });
    const [first, ...more] = writes(http);
    expect(more).toHaveLength(0);
    TestBed.inject(SessionService).clear();
    first.flush({});
    expect(writes(http)).toHaveLength(0);
    expect(go).not.toHaveBeenCalled();
  });

  it.each([
    ['não abre', () => Promise.resolve(false)],
    ['falha ao abrir', () => Promise.reject(new Error('sem conexão'))],
  ])('registrou e o detalhe %s: o formulário volta, e salvar de novo atualiza o mesmo', async (_, go) => {
    const { http, f } = filled();
    vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(go);
    save(f);
    http.expectOne((r) => r.method === 'POST').flush({ ...INCIDENT, id: 'novo' });
    openSaved(next);
    await f.whenStable();
    f.detectChanges();
    save(f);
    expect(writes(http).map((one) => [wire(one).method, wire(one).url])).toEqual([['PUT', '/vehicle-incidents/novo']]);
  });

  describe('com a sessão mudada', () => {
    afterEach(() => TestBed.inject(SessionService).clear());

    it('trocou de empresa no meio da fila: um aviso com quantos faltaram, sem nome nenhum', () => {
      const { http, f } = filled(['POLICE_REPORT', 'OTHER']);
      const notes = TestBed.inject(NotificationService);
      const [warned, told] = [vi.spyOn(notes, 'warning'), vi.spyOn(notes, 'error')];
      save(f);
      const post = http.expectOne((r) => r.method === 'POST');
      TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
      f.destroy();
      post.flush({ ...INCIDENT, id: 'novo' });
      expect(writes(http)).toHaveLength(0);
      expect(warned).toHaveBeenCalledExactlyOnceWith('Você trocou de empresa e 2 arquivos não terminaram de subir.');
      expect(told).not.toHaveBeenCalled();
    });

    it('saiu da conta: nenhum aviso', () => {
      const { http, f } = filled(['POLICE_REPORT', 'OTHER']);
      const warned = vi.spyOn(TestBed.inject(NotificationService), 'warning');
      save(f);
      http.expectOne((r) => r.method === 'POST').flush({ ...INCIDENT, id: 'novo' });
      const [first] = writes(http);
      TestBed.inject(SessionService).clear();
      first.flush({});
      expect(warned).not.toHaveBeenCalled();
    });

    it.each([
      ['trocou de empresa', () => TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra')],
      ['saiu da conta', () => TestBed.inject(SessionService).clear()],
    ])('%s: ninguém ouve que o carro não foi parado', (_, change) => {
      const { http, f } = stopping();
      const warned = vi.spyOn(TestBed.inject(NotificationService), 'warning');
      change();
      f.destroy();
      http.expectOne((r) => r.method === 'POST').flush({ ...INCIDENT, id: 'novo', vehicleTakenOutOfService: false });
      expect(warned).not.toHaveBeenCalled();
    });
  });

  /** O registro que pede para parar o carro, já enviado. */
  function stopping(): { http: HttpTestingController; f: ComponentFixture<IncidentForm> } {
    const open = filled();
    (open.f.componentInstance as unknown as FormPage).form.patchValue({ takeVehicleOutOfService: true });
    save(open.f);
    return open;
  }

  it('o carro não foi parado e a pessoa já saiu: o aviso diz de qual sinistro é', () => {
    const { http, f } = stopping();
    const warned = vi.spyOn(TestBed.inject(NotificationService), 'warning');
    f.destroy();
    http.expectOne((r) => r.method === 'POST').flush({ ...INCIDENT, id: 'novo', vehicleTakenOutOfService: false });
    expect(warned).toHaveBeenCalledTimes(1);
    expect(warned.mock.calls[0][0]).toMatch(/Sinistro de 07\/12.*NÃO foi parado/);
  });

  it('a resposta se perdeu: a tela não diz que não registrou, e leva à lista para conferir', () => {
    const { http, f } = filled();
    save(f);
    http.expectOne((r) => r.method === 'POST').error(new ProgressEvent('error'));
    f.detectChanges();
    const banner = dom(f).querySelector('app-alert-banner')!;
    expect(banner.textContent).toContain('O sinistro pode ter sido salvo.');
    expect(banner.querySelector('a[href="/sinistros"]')).not.toBeNull();
  });

  it('cada escrita do formulário é dona do erro dela', () => {
    const { http, f } = filled(['OTHER']);
    save(f);
    const post = http.expectOne((r) => r.method === 'POST');
    expect(post.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    post.flush({ ...INCIDENT, id: 'novo' });
    const [upload] = writes(http);
    expect(upload.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    upload.flush(null, { status: 400, statusText: 'x' });
    f.detectChanges();
    save(f);
    expect(http.expectOne((r) => r.method === 'PUT').request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
  });

  it('a edição pede só o carro dela, não a frota inteira', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    answer(http, f);
    http.expectNone((r) => r.method === 'GET' && r.url.endsWith('/vehicles'));
    http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/vehicles/v1')).flush({ id: 'v1', plate: 'TST0A10', brand: 'Chevrolet', model: 'Onix' });
    f.detectChanges();
    expect(text(f)).toContain('Onix');
  });

  it('o endereço muda de uma edição para outra: salva a que está no endereço', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    answer(http, f);
    (f.componentInstance as unknown as FormPage).form.patchValue({ notes: 'Do primeiro' });
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b', { description: 'Outra batida', notes: null });
    save(f);
    expect(wire(http.expectOne((r) => r.method === 'PUT'))).toMatchObject({
      url: '/vehicle-incidents/b', body: { description: 'Outra batida', notes: null },
    });
  });

  it('o telefone e a placa que ninguém mexeu voltam como estavam gravados', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentForm);
    f.detectChanges();
    answer(http, f, 'a', { thirdPartyPhone: '11900000008', thirdPartyPlate: 'TST9Z99' });
    const { form } = f.componentInstance as unknown as FormPage;
    expect(form.getRawValue()).toMatchObject(
      next ? { thirdPartyPhone: '(11) 90000-0008', thirdPartyPlate: 'TST-9Z99' } : { thirdPartyPhone: '11900000008', thirdPartyPlate: 'TST9Z99' },
    );
    save(f);
    expect(wire(http.expectOne((r) => r.method === 'PUT')).body).toMatchObject({ thirdPartyPhone: '11900000008', thirdPartyPlate: 'TST9Z99' });
  });

  /** O card das situações com "Marcar resolvido" já confirmado. */
  function closing(): { http: HttpTestingController; f: ComponentFixture<IncidentStatusCard> } {
    const http = setup();
    const f = TestBed.createComponent(IncidentStatusCard);
    f.componentRef.setInput('incident', { ...INCIDENT, actualCostCents: 100 });
    f.detectChanges();
    const card = f.componentInstance as unknown as Card;
    card.openTransition(card.resolutionOptions().find((o) => o.target === 'RESOLVED'));
    f.detectChanges();
    card.confirm();
    return { http, f };
  }

  it('saiu do sinistro com a mudança no caminho: a resposta não age, e a recusa diz de qual é', () => {
    const { http, f } = closing();
    const notes = TestBed.inject(NotificationService);
    const [won, told] = [vi.spyOn(notes, 'success'), vi.spyOn(notes, 'error')];
    f.destroy();
    const [change] = writes(http);
    expect(change.cancelled).toBe(false);
    change.flush({ ...INCIDENT, resolutionStatus: 'RESOLVED' });
    expect(won).not.toHaveBeenCalled();
    expect(told).not.toHaveBeenCalled();
  });

  it('saiu do sinistro e a mudança foi recusada: o aviso diz de qual sinistro é', () => {
    const { http, f } = closing();
    const told = vi.spyOn(TestBed.inject(NotificationService), 'error');
    f.destroy();
    writes(http)[0].flush({ message: 'Sem permissão.' }, { status: 403, statusText: 'x' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0]).toMatch(/Sinistro de 07\/12/);
  });

  it('a mudança de situação sem resposta: a folha diz que pode ter dado certo, uma vez só', () => {
    const { http, f } = closing();
    const [change] = writes(http);
    expect(change.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    change.flush(null, { status: 504, statusText: 'x' });
    f.detectChanges();
    expect(document.body.textContent).toContain('A situação pode ter mudado.');
  });

  it('excluir sem resposta: a tela diz que pode ter dado certo, uma vez só', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentDetail);
    f.detectChanges();
    answer(http, f);
    (f.componentInstance as unknown as DetailPage).confirmDelete();
    const [write] = writes(http);
    expect(write.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    write.error(new ProgressEvent('error'));
    f.detectChanges();
    expect(text(f)).toContain('pode ter sido excluído');
  });

  it('dois toques em Excluir fazem um pedido só', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentDetail);
    f.detectChanges();
    answer(http, f);
    const page = f.componentInstance as unknown as DetailPage;
    page.askDelete();
    page.confirmDelete();
    page.confirmDelete();
    expect(writes(http).map(wire)).toEqual([{ method: 'DELETE', url: '/vehicle-incidents/a', body: null }]);
  });

  it('o endereço muda de sinistro: abre o outro, sem o motorista do primeiro', () => {
    const http = setup('a');
    const f = TestBed.createComponent(IncidentDetail);
    f.detectChanges();
    answer(http, f);
    const driver = http.expectOne((r) => r.url.endsWith('/drivers/d1'));
    params.next(convertToParamMap({ id: 'b' }));
    f.detectChanges();
    answer(http, f, 'b', { driverId: null, location: 'Avenida Modelo, 10' });
    if (!driver.cancelled) driver.flush({ id: 'd1', name: 'Anderson Exemplo' });
    f.detectChanges();
    expect(text(f)).toContain('Avenida Modelo, 10');
    expect(text(f)).not.toContain('Anderson Exemplo');
  });
});

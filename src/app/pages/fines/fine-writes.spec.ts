import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorInterceptor } from '../../services/error.interceptor';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { NotificationService } from '../../services/notification.service';
import { RecordWrites } from '../../services/record-write';
import { SessionService } from '../../services/session.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import type { Fine } from '../../types/fine.types';
import type { FineAppeal } from '../../types/fine-appeal.types';
import { FineAppealResultSheet } from './detail/fine-appeal-result-sheet';
import { FineAppealSheet } from './detail/fine-appeal-sheet';
import { FineAppealsCard } from './detail/fine-appeals-card';
import { FineDetail } from './fine-detail';
import { FineForm } from './fine-form';
import { FineResponsibilitySheet, LIVE_CHARGE_MESSAGE } from './responsibility/fine-responsibility-sheet';
import { openSaved } from '../../components/core/result-sheet/saved-moment.testing';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const APPEAL: FineAppeal = {
  id: 'ap', fineId: 'a', instance: 'JARI', agency: null, protocolNumber: null, filedDate: '2026-11-20', deadline: null,
  result: 'PENDING', resultDate: null, createdDate: '2026-11-20T10:00:00', documents: [],
};
const FINE: Fine = {
  id: 'a', createdDate: '2026-12-01T09:00:00', modifyDate: null, companyId: 'co', vehicleId: 'v1', driverId: 'd1',
  infractionCode: '745-50', description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30:00', location: null,
  amountCents: 13016, points: 4, severity: 'MEDIA', dueDate: '2099-12-17', status: 'PENDING', paidDate: null,
  notes: null, paidBy: 'COMPANY', rentalId: 'r1',
  rental: { id: 'r1', driverId: 'd1', status: 'ACTIVE', startDate: '2026-10-10', endDate: '2027-01-16' },
};
const CHARGE = { id: 'ch', amountCents: 13016, dueDate: '2099-12-20', status: 'PENDING', pixUrl: null } as unknown as Fine['driverCharge'];
const CHARGED: Fine = { ...FINE, paidBy: 'DRIVER', driverCharge: CHARGE };
const LATER: Fine = { ...FINE, id: 'b', description: 'Rodízio municipal' };
const DOWN = { status: 500, statusText: 'x' };

/** Toda escrita das telas de multa: a resposta tardia, a que se perdeu, a recusada e o toque duplo. */
describe.each(LOOKS)('Multas, a resposta de cada escrita ($look)', ({ next }) => {
  const toasts = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let http: HttpTestingController;

  beforeEach(() => {
    for (const toast of Object.values(toasts)) toast.mockClear();
    params = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next), provideRouter([{ path: 'login', children: [] }]), provideNoopAnimations(), provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(),
        { provide: NotificationService, useValue: toasts },
        {
          provide: ActivatedRoute,
          useValue: { get snapshot() { return { paramMap: params.value, queryParamMap: convertToParamMap({}) }; }, paramMap: params },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  const all = (f: ComponentFixture<unknown>) => `${(f.nativeElement as HTMLElement).textContent} ${document.body.textContent}`.replace(/\s+/g, ' ');
  function find(f: ComponentFixture<unknown>, selector: string): HTMLElement | null {
    return (f.nativeElement as HTMLElement).querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>(selector);
  }
  function click(f: ComponentFixture<unknown>, selector: string): void {
    const el = find(f, selector);
    expect(el, selector).not.toBeNull();
    el!.click();
    f.detectChanges();
  }
  const pick = (f: ComponentFixture<unknown>, attr: string, value: string) =>
    click(f, next ? `input[type=radio][value="${value}"]` : `[${attr}="${value}"]`);
  const write = (): TestRequest => http.expectOne((r) => r.method !== 'GET');
  const read = (id: string, body: Fine) => http.expectOne((r) => r.method === 'GET' && r.url.endsWith(`/fines/${id}`)).flush(body);

  function payer(fine: Fine = FINE, inputs: Record<string, unknown> = { driverName: 'Anderson Exemplo' }) {
    const f = TestBed.createComponent(FineResponsibilitySheet);
    f.componentRef.setInput('fine', fine);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    const decided = vi.fn();
    f.componentInstance.decided.subscribe(decided);
    f.detectChanges();
    return { f, decided };
  }
  function charge() {
    const open = payer(FINE, { driverName: 'Anderson Exemplo', start: 'charge' });
    click(open.f, '[data-action="confirm-charge"]');
    return open;
  }
  function form(id: string | null) {
    params.next(convertToParamMap(id ? { id } : {}));
    const f = TestBed.createComponent(FineForm);
    f.detectChanges();
    if (id) read(id, FINE);
    const page = f.componentInstance as unknown as { form: { patchValue(v: Record<string, unknown>): void }; submit(): void };
    if (!id) page.form.patchValue({ vehicleId: 'v1', description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30', amountReais: '130,16' });
    f.detectChanges();
    return { f, page };
  }
  interface Detail { openPay(): void; confirmPay(): void; askDelete(): void; confirmDelete(): void; responsibilitySheet: { set(v: string): void } }
  function detail(body: Fine = FINE) {
    params.next(convertToParamMap({ id: 'a' }));
    const f = TestBed.createComponent(FineDetail);
    f.detectChanges();
    read('a', body);
    f.detectChanges();
    return { f, page: f.componentInstance as unknown as Detail };
  }
  function goTo(f: ComponentFixture<unknown>, fine: Fine): void {
    params.next(convertToParamMap({ id: fine.id }));
    f.detectChanges();
    read(fine.id, fine);
    f.detectChanges();
  }

  const SHEETS: Record<string, () => ComponentFixture<unknown>> = {
    'quem paga': () => {
      const { f } = payer();
      pick(f, 'data-option', 'COMPANY');
      click(f, '[data-action="confirm-pick"]');
      return f;
    },
    'registrar recurso': () => {
      const f = TestBed.createComponent(FineAppealSheet);
      f.componentRef.setInput('fine', FINE);
      f.detectChanges();
      click(f, '[data-action="confirm-appeal"]');
      return f;
    },
    'resposta do órgão': () => {
      const f = TestBed.createComponent(FineAppealResultSheet);
      f.componentRef.setInput('fine', FINE);
      f.componentRef.setInput('appeal', APPEAL);
      f.detectChanges();
      pick(f, 'data-result', 'REJECTED');
      click(f, '[data-action="confirm-result"]');
      return f;
    },
    'excluir recurso': () => {
      const f = TestBed.createComponent(FineAppealsCard);
      f.componentRef.setInput('fine', { ...FINE, appeals: [APPEAL] });
      f.detectChanges();
      const card = f.componentInstance as unknown as { deleting: { set(a: FineAppeal): void }; confirmDelete(): void };
      card.deleting.set(APPEAL);
      card.confirmDelete();
      return f;
    },
    'marcar como paga': () => {
      const { f, page } = detail();
      page.openPay();
      page.confirmPay();
      return f;
    },
    'excluir multa': () => {
      const { f, page } = detail();
      page.askDelete();
      page.confirmDelete();
      return f;
    },
    'salvar multa': () => {
      const { f, page } = form(null);
      page.submit();
      return f;
    },
  };

  describe.each(Object.keys(SHEETS))('%s', (name) => {
    it('a resposta que chega depois de sair não faz nada', () => {
      const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const f = SHEETS[name]();
      const sent = write();
      f.destroy();
      expect(sent.cancelled).toBe(false);
      sent.flush(sent.request.responseType === 'text' ? '' : FINE);
      expect(toasts.success).not.toHaveBeenCalled();
      expect(toasts.error).not.toHaveBeenCalled();
      expect(go).not.toHaveBeenCalled();
    });

    it('a recusa que chega depois de sair é avisada, com o nome da multa', () => {
      const f = SHEETS[name]();
      const sent = write();
      f.destroy();
      sent.flush({ message: 'Motivo do servidor.' }, { status: 409, statusText: 'x' });
      expect(toasts.error).toHaveBeenCalledTimes(1);
      const said = String(toasts.error.mock.lastCall?.[0]);
      expect(said).toContain('Avançar o sinal');
      expect(said).toContain('Motivo do servidor.');
    });

    it('a recusa que chega em outra empresa não diz o nome de ninguém', () => {
      const f = SHEETS[name]();
      const sent = write();
      const session = TestBed.inject(SessionService);
      session.setItem('selectedCompanyId', 'outra');
      f.destroy();
      sent.flush({ message: 'Motivo do servidor.' }, { status: 409, statusText: 'x' });
      session.clear();
      expect(toasts.error).not.toHaveBeenCalled();
    });

    it('a resposta perdida depois de sair diz que pode ter sido feito', () => {
      const f = SHEETS[name]();
      const sent = write();
      f.destroy();
      sent.flush({ message: 'x' }, DOWN);
      expect(String(toasts.error.mock.lastCall?.[0])).toMatch(/Avançar o sinal.*pode ter sido/);
    });

    it('a falha com a tela aberta fala uma vez só, na própria tela', () => {
      const f = SHEETS[name]();
      const sent = write();
      expect(sent.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
      sent.flush({ message: 'x' }, DOWN);
      f.detectChanges();
      expect(toasts.error).not.toHaveBeenCalled();
      expect(all(f)).toContain('pode ter sido');
    });
  });

  describe('o anexo do recurso novo', () => {
    afterEach(() => TestBed.inject(SessionService).clear());

    interface Sheet { file: { set(f: File): void }; saving(): boolean; confirm(): void }
    /** "Registrar recurso" com um arquivo, já enviado; `answer` devolve o recurso criado. */
    function filing() {
      const f = TestBed.createComponent(FineAppealSheet);
      f.componentRef.setInput('fine', FINE);
      f.detectChanges();
      const page = f.componentInstance as unknown as Sheet;
      page.file.set(new File(['x'], 'recurso.pdf', { type: 'application/pdf' }));
      click(f, '[data-action="confirm-appeal"]');
      const sent = write();
      return { f, page, answer: () => sent.flush({ ...FINE, appeals: [APPEAL] }) };
    }

    it('trocou de empresa: não sobe, e a pessoa fica sabendo sem nome nenhum', () => {
      const { answer } = filing();
      TestBed.inject(SessionService).setItem('selectedCompanyId', 'outra');
      answer();
      http.expectNone((r) => r.method !== 'GET');
      expect(toasts.success).not.toHaveBeenCalled();
      expect(toasts.warning).toHaveBeenCalledExactlyOnceWith('Você trocou de empresa e 1 arquivo não terminou de subir.');
    });

    it('saiu da conta: não sobe e não diz nada', () => {
      const { answer } = filing();
      TestBed.inject(SessionService).clear();
      answer();
      http.expectNone((r) => r.method !== 'GET');
      for (const toast of Object.values(toasts)) expect(toast).not.toHaveBeenCalled();
    });

    it('a sessão venceu no anexo: só o aviso dela', () => {
      const { answer } = filing();
      answer();
      write().flush(null, { status: 401, statusText: 'x' });
      const said = Object.values(toasts).flatMap((toast) => toast.mock.calls.map((call) => String(call[0])));
      expect(said).toEqual([expect.stringMatching(/^Sessão inválida/)]);
    });

    it('recusado depois de sair: o aviso diz de qual multa é', () => {
      const { f, answer } = filing();
      f.destroy();
      answer();
      write().flush(null, { status: 400, statusText: 'x' });
      expect(toasts.warning).toHaveBeenCalledTimes(1);
      expect(String(toasts.warning.mock.lastCall?.[0])).toMatch(/Avançar o sinal.*anexo não foi enviado/);
    });

    it('registrado, e a folha ainda saindo: outro toque não registra de novo', () => {
      const { page, answer } = filing();
      answer();
      write().flush({ id: 'doc' });
      expect(toasts.success).toHaveBeenCalledTimes(1);
      expect(page.saving()).toBe(true);
      page.confirm();
      http.expectNone((r) => r.method !== 'GET');
    });

    it('cada tentativa solta a espera dela quando termina', () => {
      const stops: ReturnType<typeof vi.fn>[] = [];
      const original = RecordWrites.prototype.watch;
      const watch = vi.spyOn(RecordWrites.prototype, 'watch').mockImplementation(function (this: RecordWrites) {
        const one = original.call(this);
        const stop = vi.fn(one.stop);
        stops.push(stop);
        return { left: one.left, stop };
      });
      const { answer } = filing();
      answer();
      write().flush({ id: 'doc' });
      watch.mockRestore();
      expect(stops.length).toBeGreaterThan(0);
      for (const stop of stops) expect(stop).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    ['não abre', () => Promise.resolve(false)],
    ['falha ao abrir', () => Promise.reject(new Error('sem conexão'))],
  ])('a multa foi salva e a página dela %s: o formulário volta, e salvar de novo atualiza a mesma', async (_, go) => {
    vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(go);
    const { f, page } = form(null);
    page.submit();
    write().flush({ ...FINE, id: 'nova', infractionDate: '2026-11-11T14:30:22' });
    page.submit();
    http.expectNone((r) => r.method !== 'GET');
    openSaved(next);
    await f.whenStable();
    f.detectChanges();
    page.submit();
    const again = write();
    expect(again.request.method).toBe('PUT');
    expect(again.request.url).toMatch(/\/fines\/nova$/);
    // A data intocada volta como o servidor gravou, com os segundos: senão ele religaria o aluguel.
    expect(again.request.body).toMatchObject({ infractionDate: '2026-11-11T14:30:22' });
  });

  it('tocar de novo enquanto a folha sai não manda outra cobrança', () => {
    const { f } = charge();
    write().flush(CHARGED);
    f.detectChanges();
    find(f, '[data-action="confirm-charge"]')?.click();
    (f.componentInstance as unknown as { submitCharge(): void }).submitCharge();
    http.expectNone((r) => r.method !== 'GET');
  });

  it('tocar de novo enquanto a folha sai não marca como paga outra vez', () => {
    const { f, page } = detail();
    page.openPay();
    f.detectChanges();
    click(f, '[data-action="confirm-pay"]');
    write().flush({ ...FINE, status: 'PAID' });
    f.detectChanges();
    page.confirmPay();
    http.expectNone((r) => r.method !== 'GET');
  });

  it('dois envios seguidos do formulário salvam uma multa', () => {
    const { page } = form(null);
    page.submit();
    page.submit();
    write();
  });

  it('o pagamento da multa anterior não troca a que está aberta, nem fecha a folha dela', () => {
    const { f, page } = detail();
    page.openPay();
    page.confirmPay();
    const slow = write();
    goTo(f, LATER);
    page.openPay();
    f.detectChanges();
    slow.flush({ ...FINE, status: 'PAID' });
    f.detectChanges();
    expect(all(f)).toContain('Rodízio municipal');
    expect(all(f)).not.toContain('Avançar o sinal');
    expect(find(f, '[data-action="confirm-pay"]')).not.toBeNull();
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('a decisão da multa anterior não troca a que está aberta, com a folha dela aberta', () => {
    const { f, page } = detail();
    page.responsibilitySheet.set('pick');
    f.detectChanges();
    pick(f, 'data-option', 'COMPANY');
    click(f, '[data-action="confirm-pick"]');
    const slow = write();
    goTo(f, LATER);
    page.responsibilitySheet.set('pick');
    f.detectChanges();
    slow.flush(FINE);
    f.detectChanges();
    expect(all(f)).not.toContain('Avançar o sinal');
    expect(find(f, '[data-action="confirm-pick"]')).not.toBeNull();
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('o cadastro sem resposta manda conferir na lista; a edição, na multa', () => {
    const create = form(null);
    create.page.submit();
    write().error(new ProgressEvent('error'), { status: 0 });
    create.f.detectChanges();
    const banner = () => find(create.f, 'app-alert-banner');
    expect(banner()?.textContent).toContain('pode ter sido salva');
    expect(banner()?.querySelector('a')?.getAttribute('href')).toBe('/multas');
    create.f.destroy();
    const edit = form('a');
    edit.page.submit();
    write().flush(null, { status: 504, statusText: 'x' });
    edit.f.detectChanges();
    expect(find(edit.f, 'app-alert-banner a')?.getAttribute('href')).toBe('/multas/a');
  });

  it('a cobrança sem resposta: conferir acha a que foi salva e fecha a folha', () => {
    const { f, decided } = charge();
    write().flush(null, DOWN);
    f.detectChanges();
    click(f, '[data-action="check"]');
    read('a', CHARGED);
    expect(decided).toHaveBeenCalledWith(CHARGED);
    expect(toasts.success).toHaveBeenCalledTimes(1);
    http.expectNone((r) => r.method !== 'GET');
  });

  it('a cobrança sem resposta: conferir não acha, a folha fica e diz isso', () => {
    const { f, decided } = charge();
    write().flush(null, DOWN);
    f.detectChanges();
    click(f, '[data-action="check"]');
    read('a', FINE);
    f.detectChanges();
    expect(decided).not.toHaveBeenCalled();
    expect(all(f)).toContain('ainda não aparece');
  });

  it('multa cancelada: não gera cobrança, com o motivo, e quem paga ainda muda', () => {
    const { f } = payer({ ...FINE, status: 'CANCELED' });
    pick(f, 'data-option', 'DRIVER');
    expect(find(f, '#fine-charge-amount')).toBeNull();
    expect(all(f)).toContain('Multa cancelada não gera cobrança.');
    (f.componentInstance as unknown as { submitCharge(): void }).submitCharge();
    http.expectNone((r) => r.method !== 'GET');
    click(f, '[data-action="confirm-pick"]');
    expect(write().request.body).toEqual({ paidBy: 'DRIVER' });
  });

  const refusals: [string, Record<string, unknown>, string][] = [
    ['FINE_CANCELED', { message: 'Esta multa foi cancelada e não pode ser cobrada do motorista.', code: 'FINE_CANCELED', fieldErrors: { charge: 'Esta multa foi cancelada e não pode ser cobrada do motorista.' } }, 'Esta multa foi cancelada'],
    ['mudou enquanto isso', { message: 'A multa foi alterada por outra pessoa agora há pouco. Recarregue e tente de novo.', fieldErrors: { driverCharge: 'A multa foi alterada por outra pessoa agora há pouco. Recarregue e tente de novo.' } }, 'alterada por outra pessoa'],
    ['carro vendido', { message: 'Este carro foi vendido.' }, 'Este carro foi vendido.'],
  ];
  it.each(refusals)('409 que não é de cobrança viva diz o motivo do servidor (%s)', (_, body, said) => {
    const { f } = charge();
    write().flush(body, { status: 409, statusText: 'x' });
    f.detectChanges();
    expect(all(f)).toContain(said);
    expect(all(f)).not.toContain(LIVE_CHARGE_MESSAGE);
  });

  it.each([
    ['charge', 'Esta multa já tem uma cobrança ao motorista com outro valor ou vencimento. Cancele antes.'],
    ['driverCharge', 'Cancele a cobrança do motorista antes de mudar quem assume, o motorista ou o aluguel desta multa.'],
  ])('409 de cobrança viva manda cancelar em Ajustes (%s)', (field, message) => {
    const { f } = charge();
    write().flush({ message, fieldErrors: { [field]: message } }, { status: 409, statusText: 'x' });
    f.detectChanges();
    expect(all(f)).toContain(LIVE_CHARGE_MESSAGE);
  });

  it('a cobrança ainda sendo emitida não é dita como enviada', () => {
    const issuing: Fine = { ...CHARGED, driverCharge: { ...CHARGE!, status: 'ISSUING' } as Fine['driverCharge'] };
    const { f } = detail(issuing);
    expect(all(f)).toContain('sendo confirmada');
    expect(all(f)).not.toMatch(/foi enviada|enviada ao motorista/);
    const sheet = charge();
    write().flush(issuing);
    expect(sheet.decided).toHaveBeenCalled();
    expect(String(toasts.success.mock.lastCall?.[0])).toContain('sendo confirmada');
  });

  it.each([
    ['no detalhe', () => detail()],
    ['na folha de quem assume', () => payer(FINE, { start: 'charge' })],
  ])('o motorista não veio (%s): a tela já se vira, sem aviso vermelho por cima', (_, open) => {
    open();
    const asked = http.match((r) => r.url.endsWith('/drivers/d1'));
    expect(asked.length).toBeGreaterThan(0);
    for (const one of asked) one.flush({ message: 'Erro interno.' }, { status: 500, statusText: 'x' });
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it('sem o nome do motorista não cobra; tentar de novo traz o nome e libera', () => {
    const { f } = payer(FINE, { start: 'charge' });
    const name = () => http.expectOne((r) => r.url.endsWith('/drivers/d1'));
    name().flush(null, DOWN);
    f.detectChanges();
    click(f, '[data-action="confirm-charge"]');
    (f.componentInstance as unknown as { submitCharge(): void }).submitCharge();
    http.expectNone((r) => r.method !== 'GET');
    click(f, '[data-action="retry-driver"]');
    name().flush({ id: 'd1', name: 'Anderson Exemplo' });
    f.detectChanges();
    expect(all(f)).toContain('Anderson Exemplo');
    click(f, '[data-action="confirm-charge"]');
    write();
  });

  describe('"Multa paga"', () => {
    const PAID: Fine = { ...FINE, status: 'PAID', paidDate: '2026-12-21' };
    const scene = () => document.querySelector<HTMLElement>('app-saved-moment');
    function pay(phone: string | null) {
      const { f, page } = detail();
      http.match((r) => r.url.endsWith('/vehicles/v1')).forEach((r) => r.flush({ id: 'v1', plate: 'TST0A10', brand: 'FIAT', model: 'ARGO', type: 'CAR' }));
      http.match((r) => r.url.endsWith('/drivers/d1')).forEach((r) => r.flush({ id: 'd1', name: 'ANDERSON EXEMPLO', contact: { phone } }));
      page.openPay();
      f.detectChanges();
      page.confirmPay();
      page.confirmPay();
      return { f, page };
    }

    it('conta o que o servidor respondeu, e um pedido só', () => {
      const { page } = pay('11987654321');
      write().flush({ ...PAID, amountCents: 99900 });
      TestBed.tick();
      page.confirmPay();
      http.expectNone((r) => r.method !== 'GET');
      if (!next) {
        expect(scene()).toBeNull();
        expect(toasts.success).toHaveBeenCalledWith('Multa marcada como paga.');
        return;
      }
      expect(toasts.success).not.toHaveBeenCalled();
      expect(scene()!.textContent!.replace(/\u00a0/g, ' ')).toContain('R$ 999,00');
      expect(scene()!.textContent).toContain('Entrou nas despesas do Fiat Argo');
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      [...scene()!.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Avisar motorista')!.click();
      expect(open).toHaveBeenCalledWith('https://wa.me/5511987654321', '_blank', 'noopener');
      expect(scene()).not.toBeNull();
      open.mockRestore();
    });

    it('sem telefone não oferece avisar, e a cena sai com a tela', () => {
      pay(null);
      write().flush(PAID);
      TestBed.tick();
      if (next) expect(scene()!.textContent).not.toContain('Avisar motorista');
      TestBed.resetTestingModule();
      expect(scene()).toBeNull();
    });

    it('resposta perdida não comemora', () => {
      pay(null);
      write().flush(null, DOWN);
      TestBed.tick();
      expect(scene()).toBeNull();
      expect(toasts.success).not.toHaveBeenCalled();
    });
  });
});

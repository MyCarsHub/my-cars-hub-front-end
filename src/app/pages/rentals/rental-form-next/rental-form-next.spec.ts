import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../../services/notification.service';
import { UiNext } from '../../../services/ui-next.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { RentalFormPage } from '../rental-form-page';
import { KmNumber } from './km-number';
import { joinPickup, splitPickup } from './period-fields';
import { signInOwner } from '../../../services/staff-access.testing';

const RENTAL = {
  id: 'r-1', vehicleId: 'veh-1', driverId: 'drv-1', startDate: '2026-12-23', endDate: '2027-07-15',
  periodRate: 60_000, totalAmount: 1_800_000, caucaoAmount: 100_000, caucaoPaid: true, status: 'RESERVED',
  billingFrequency: 'WEEKLY', automaticCharge: true, notes: null, initialKm: 61_300, pickupDate: '2026-12-23T09:00:00',
  firstPaymentDate: '2026-12-23', dailyInterestAmount: null, lateInterestPercentPerMonth: 1, lateFineType: 'PERCENT',
  lateFineValue: 200, contractSource: 'AUTO', franchiseKm: 200, returnFuelPolicy: 'Tanque cheio', extraKmPrice: 50, charges: [] as unknown[],
};

describe('RentalFormNext', () => {
  let fixture: ComponentFixture<RentalFormPage>;
  let http: HttpTestingController;
  let route: BehaviorSubject<ParamMap>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const test = (id: string) => el().querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const field = <T extends HTMLElement = HTMLInputElement>(id: string) => el().querySelector<T>(`#${id}`)!;

  beforeEach(() => {
    route = new BehaviorSubject(convertToParamMap({ id: 'r-1' }));
    sessionStorage.clear();
    signInOwner();
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: /min-width/.test(media), media, addEventListener: () => undefined, removeEventListener: () => undefined,
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  async function settle(answers: Record<string, (req: TestRequest) => void> = {}): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      for (const req of http.match(() => true)) {
        if (req.cancelled) continue;
        const path = new URL(req.request.url, 'http://x.test').pathname.replace(/^\/v1/, '');
        const own = answers[`${req.request.method} ${path}`];
        if (own) own(req);
        else if (path === '/drivers') req.flush({ content: [{ id: 'drv-1', name: 'joana amostra pires', status: 'ACTIVE' }] });
        else if (path === '/vehicles') req.flush({ content: [{ id: 'veh-1', plate: 'TST0K20', brand: 'Renault', model: 'Logan' }] });
        else if (path === '/rentals/preflight') req.flush({ ok: true, issues: [], warnings: [], limits: null });
        else req.flush({});
      }
    }
    fixture.detectChanges();
  }
  async function open(rental: Partial<typeof RENTAL> = {}, answers: Record<string, (req: TestRequest) => void> = {}, look: unknown = provideUiNextOn()) {
    TestBed.configureTestingModule({
      imports: [RentalFormPage],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([{ path: '**', children: [] }]),
        { provide: ActivatedRoute, useValue: { paramMap: route, snapshot: { get paramMap() { return route.value; } } } },
        look as never,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RentalFormPage);
    await settle({ 'GET /rentals/r-1': (r) => r.flush({ ...RENTAL, ...rental }), ...answers });
  }
  async function type(id: string, value: string): Promise<void> {
    const input = field(id);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
    await settle();
  }

  /** O espaço da conferência entre uma mudança e o pedido. */
  async function checked(answers: Record<string, (req: TestRequest) => void> = {}): Promise<void> {
    await new Promise((done) => setTimeout(done, 450));
    await settle(answers);
  }
  function refusal(name: string, message: string) {
    const issues = [{ field: name, code: 'REFUSED', message, acceptedValue: null, severity: 'BLOCKING' }];
    return {
      'POST /rentals/preflight': (r: TestRequest) => r.flush({ ok: false, issues, warnings: [], missing: [], limits: null }),
    };
  }
  async function savedPickup(): Promise<string> {
    let body: { pickupDate?: string } = {};
    test('rental-save')!.click();
    await settle({ 'PUT /rentals/r-1': (r) => void (body = r.request.body) });
    return body.pickupDate ?? '';
  }

  it('abre com o nome, a placa, a situação e o total', async () => {
    await open();
    expect(el().textContent).toContain('Joana Amostra Pires, TST-0K20');
    expect(test('rental-status')!.textContent).toContain('Reservado');
    expect(test('rental-total')!.textContent).toContain('18.000,00');
    expect(el().textContent).toContain('204 dias, 30 semanas.');
    expect(el().textContent).toContain('Vence toda quarta, o dia da retirada.');
    expect(test('contract-locked')).not.toBeNull();
    expect(test('billing-locked')).not.toBeNull();
  });

  it.each([
    ['USED_DAYS', '[]', '17.485,71', '204 dias, 29 semanas e 1 dia.', 'cobra só os dias usados'],
    ['FULL_PERIOD', '["LAST_PERIOD_BY_DAYS"]', '18.000,00', '204 dias, 30 semanas.', 'Por semana conta semanas cheias.'],
    [undefined, '["LAST_PERIOD_BY_DAYS"]', '18.000,00', '204 dias, 30 semanas.', 'Por semana conta semanas cheias.'],
  ])('a edição segue a regra do aluguel (%s), nunca a chave da empresa', async (lastPeriodRule, features, total, length, tip) => {
    sessionStorage.setItem('features', features);
    await open({ lastPeriodRule } as never);
    expect(test('rental-total')!.textContent).toContain(total);
    expect(el().textContent).toContain(length);
    expect(el().textContent).toContain(tip);
  });

  it('ativo com parcelas: carro, motorista, datas, valor e frequência travados; retirada não', async () => {
    await open({ status: 'ACTIVE', charges: [{ id: 'c', kind: 'RENTAL_PERIOD', status: 'PENDING' }] });
    expect(test('driver-locked')).not.toBeNull();
    expect(test('vehicle-locked')).not.toBeNull();
    expect(test('schedule-frozen-note')).not.toBeNull();
    for (const id of ['rental-start', 'rental-end', 'rental-daily', 'rental-billing-frequency']) expect(field(id).disabled, id).toBe(true);
    for (const id of ['rental-pickup-time', 'rental-caucao', 'rental-notes']) expect(field(id).disabled, id).toBe(false);
  });

  it.each(['COMPLETED', 'CANCELED'])('%s: só leitura, nenhum campo aberto e nenhum salvar', async (status) => {
    await open({ status });
    expect(test('rental-read-only')).not.toBeNull();
    const enabled = [...el().querySelectorAll<HTMLInputElement>('form :is(input, select, textarea)')].filter((i) => !i.disabled);
    expect(enabled.map((i) => i.id)).toEqual([]);
    expect([...el().querySelectorAll<HTMLButtonElement>('form button[role="switch"]')].every((b) => b.disabled)).toBe(true);
    expect(test('rental-save')).toBeNull();
    expect(test('rental-bar')!.querySelector('[data-action]')).toBeNull();
  });

  it('as dicas do atraso são as do desenho, e o valor não se separa do R$', async () => {
    await open({ lateFineType: 'PERCENT', lateFineValue: 200, lateInterestPercent: 100 } as never);
    const hints = () => el().querySelector('app-rf-terms')!.textContent!;
    expect(hints()).toContain('Percentual sobre o valor de cada cobrança atrasada.');
    expect(hints()).toContain('Cerca de R$\u00a00,20 por dia de atraso.');
    expect(hints()).not.toMatch(/Equivale|Faixa aceita|R\$ \d/);
    // Sem juros não há conta a mostrar: fica quanto dá para digitar.
    await type('rental-late-interest', '');
    expect(hints()).toContain('Deixe vazio ou 0 para não cobrar.');
  });

  it('"Primeira cobrança vence em" explica a data no (i)', async () => {
    await open();
    const field = el().querySelector('app-form-date:has(#rental-first-payment), app-rf-terms app-form-date')!;
    const info = field.querySelector<HTMLButtonElement>('app-info-tip button')!;
    const tip = document.getElementById(info.getAttribute('aria-controls')!) ?? field.querySelector('[role="note"]')!;
    expect(info.getAttribute('aria-label')).toBe('Explicar Primeira cobrança vence em');
    expect((tip as HTMLElement).hidden).toBe(true);
    info.click();
    await settle();
    expect((tip as HTMLElement).hidden).toBe(false);
    expect(tip.textContent!.trim()).toBe('A primeira cobrança vence nessa data. As outras vêm a cada 7 dias a partir dela.');
  });

  it('a barra e a frase dizem o nome de tudo o que falta', async () => {
    await open();
    await type('rental-daily', '');
    await type('rental-pickup-time', '');
    await type('rental-initial-km', '');
    expect(test('rental-to-fix')!.textContent).toContain('Falta para salvar: Hora da retirada, valor de cada semana e km na retirada.');
    expect(test('rental-bar')!.textContent).toContain('Faltam 3 campos');
  });

  it('o que o servidor recusa sem campo aparece pelo nome na barra e no fim', async () => {
    const refuses = {
      'POST /rentals/preflight': (r: TestRequest) =>
        r.flush({
          ok: false, issues: [], warnings: [], limits: null,
          missing: [{ subject: 'VEHICLE', id: 'veh-1', field: 'RENAVAM', reason: 'MISSING', detail: null, usedFor: null }],
        }),
    };
    await open({}, refuses);
    // O espaço da conferência entre uma mudança e o pedido.
    await new Promise((done) => setTimeout(done, 450));
    await settle(refuses);
    expect(test('rental-bar')!.textContent).toContain('Falta o RENAVAM do TST-0K20');
    expect(test('rental-to-fix')!.textContent).toContain('Falta o RENAVAM do TST-0K20.');
    expect(test('rental-save')!.hasAttribute('disabled')).toBe(true);
  });

  it('o servidor recusa o limite de km escondido: o campo abre com o motivo', async () => {
    await open({ franchiseKm: null as never, extraKmPrice: null as never });
    expect(field('rental-franchise-km').closest('.hidden')).not.toBeNull();
    test('rental-save')!.click();
    await settle({
      'PUT /rentals/r-1': (r) =>
        r.flush(
          { message: 'Informe a franquia.', fieldErrors: { franchiseKm: 'Informe a franquia.' } },
          { status: 400, statusText: 'x' },
        ),
    });
    expect(field('rental-franchise-km').closest('.hidden')).toBeNull();
    expect(el().textContent).toContain('Informe a franquia.');
    expect(test('rental-bar')!.textContent).toContain('Limite por dia');
  });

  it('a retirada acompanha o primeiro dia até ele escolher outro', async () => {
    await open();
    await type('rental-start', '2026-12-28');
    expect(field('rental-pickup-day')).toBeNull();
    [...el().querySelectorAll<HTMLButtonElement>('button[role="switch"]')].find((b) => b.textContent!.includes('outro dia'))!.click();
    await settle();
    expect(field('rental-pickup-day').value).toBe('2026-12-28');
    await type('rental-pickup-day', '2026-12-20');
    expect(el().textContent).toContain('A retirada deve estar entre 28/12/2026 e 15/07/2027.');
  });

  it('o primeiro dia muda: a retirada gravada vai junto, na mesma hora', async () => {
    await open();
    await type('rental-start', '2026-12-28');
    expect(await savedPickup()).toMatch(/^2026-12-28T09:00/);
  });

  it('apagar o primeiro dia e digitar outro não apaga a hora da retirada', async () => {
    await open();
    await type('rental-start', '');
    expect(field('rental-pickup-time').value).toBe('09:00');
    await type('rental-start', '2026-12-28');
    expect(field('rental-pickup-time').value).toBe('09:00');
    expect(await savedPickup()).toMatch(/^2026-12-28T09:00/);
  });

  it('o servidor recusa a retirada: aparece o motivo dele', async () => {
    await open({}, refusal('pickupDate', 'O carro volta de outro aluguel nesse dia, às 14:00.'));
    await checked(refusal('pickupDate', 'O carro volta de outro aluguel nesse dia, às 14:00.'));
    expect(el().textContent).toContain('O carro volta de outro aluguel nesse dia, às 14:00.');
    expect(el().textContent).not.toContain('Informe a data e hora da retirada.');
  });

  it('ativo: o que o servidor recusa no carro travado aparece na linha dele, e some quando sara', async () => {
    const busy = refusal('vehicleId', 'Este carro já está reservado de 10/01 a 07/02.');
    await open({ status: 'ACTIVE' }, busy);
    await checked(busy);
    expect(test('vehicle-locked-error')!.textContent).toContain('Este carro já está reservado de 10/01 a 07/02.');
    expect(test('driver-locked-error')).toBeNull();
    expect(test('rental-bar')!.textContent).toContain('Veículo');
    await type('rental-end', '2027-01-06');
    await checked();
    expect(test('vehicle-locked-error')).toBeNull();
  });

  it('ativo: o 409 do salvar aparece na linha do carro travado, e a próxima conferência limpa', async () => {
    await open({ status: 'ACTIVE' });
    test('rental-save')!.click();
    // O corpo do período ocupado: o motivo vem no campo, sem `code` (o carro travado não muda).
    const message =
      'Este veículo já possui um aluguel reservado ou ativo nesse período. Escolha outro veículo ou ajuste as datas.';
    const body = { message, fieldErrors: { vehicleId: message } };
    await settle({ 'PUT /rentals/r-1': (r) => r.flush(body, { status: 409, statusText: 'x' }) });
    expect(test('vehicle-locked-error')!.textContent).toContain(message);
    expect(test('rental-bar')!.textContent).toContain('Veículo');
    expect(test('rental-save')!.getAttribute('aria-busy')).toBeNull();
    await type('rental-end', '2027-01-06');
    await checked();
    expect(test('vehicle-locked-error')).toBeNull();
    expect(test('rental-bar')!.textContent).not.toContain('Veículo');
  });

  it('outro aluguel no endereço é outra tela: nada do primeiro fica', async () => {
    await open();
    await type('rental-notes', 'Só do primeiro');
    route.next(convertToParamMap({ id: 'r-2' }));
    await settle({ 'GET /rentals/r-2': (r) => r.flush({ ...RENTAL, id: 'r-2', notes: 'Do segundo' }) });
    expect(field('rental-notes').value).toBe('Do segundo');
  });

  it('salvando e depois de salvar, um segundo toque não envia de novo', async () => {
    await open();
    const puts: TestRequest[] = [];
    const hold = { 'PUT /rentals/r-1': (r: TestRequest) => void puts.push(r) };
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValue(new Promise(() => undefined));
    const save = () => test('rental-save')!.click();
    save();
    await settle(hold);
    save();
    test('rental-bar')!.querySelector<HTMLButtonElement>('[data-action]')!.click();
    await settle(hold);
    puts[0].flush({ ...RENTAL });
    await settle(hold);
    save();
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(hold);
    expect(puts).toHaveLength(1);
  });

  it('a resposta que se perdeu não vira "não salvou", e nada do que foi digitado some', async () => {
    await open();
    await type('rental-notes', 'Vidro trincado');
    test('rental-save')!.click();
    await settle({ 'PUT /rentals/r-1': (r) => r.error(new ProgressEvent('error')) });
    expect(el().textContent).toContain('As alterações podem ter sido salvas.');
    expect(field('rental-notes').value).toBe('Vidro trincado');
    expect(test('rental-save')!.getAttribute('aria-busy')).toBeNull();
  });

  it('quem saiu antes da falha é avisado uma vez, com o nome do aluguel', async () => {
    await open();
    const toast = vi.spyOn(TestBed.inject(NotificationService), 'error');
    let put!: TestRequest;
    test('rental-save')!.click();
    await settle({ 'PUT /rentals/r-1': (r) => void (put = r) });
    fixture.destroy();
    put.flush({ message: 'x' }, { status: 503, statusText: 'x' });
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toMatch(/^Aluguel de Joana Amostra Pires, TST-0K20: .*As alterações podem ter sido salvas\./);
  });

  it('as listas que falharam avisam e deixam tentar de novo', async () => {
    const fail = (r: TestRequest) => r.flush({}, { status: 500, statusText: 'x' });
    await open({}, { 'GET /drivers': fail, 'GET /vehicles': fail });
    expect(test('pickers-failed')).not.toBeNull();
    test('pickers-failed')!.querySelector('button')!.click();
    await settle();
    expect(test('pickers-failed')).toBeNull();
    expect(test('driver')!.textContent).toContain('Joana Amostra Pires');
  });

  it('a chave que chega depois troca o visual só de quem ainda não tocou', async () => {
    const on = signal(false);
    await open({}, {}, { provide: UiNext, useValue: { on } });
    el().querySelector('form')!.dispatchEvent(new Event('input', { bubbles: true }));
    on.set(true);
    await settle();
    expect(el().querySelector('app-rental-form')).not.toBeNull();
    expect(el().querySelector('app-rental-form-next')).toBeNull();
  });
});

@Component({ imports: [KmNumber, ReactiveFormsModule], template: `<input appKmNumber [formControl]="km" />` })
class KmHost {
  readonly km = new FormControl<number | null>(61_300);
}

describe('peças do formulário', () => {
  it('km: ponto no campo, número no controle', () => {
    const f = TestBed.createComponent(KmHost);
    f.detectChanges();
    const input = (f.nativeElement as HTMLElement).querySelector('input')!;
    expect(input.value).toBe('61.300');
    input.value = '1234567';
    input.dispatchEvent(new Event('input'));
    expect([input.value, f.componentInstance.km.value]).toEqual(['1.234.567', 1_234_567]);
    input.value = '';
    input.dispatchEvent(new Event('input'));
    expect(f.componentInstance.km.value).toBeNull();
  });

  it('retirada: separa e junta o mesmo texto', () => {
    const parts = splitPickup('2026-12-24T09:00', '2026-12-23');
    expect(parts).toEqual({ time: '09:00', otherDay: true, day: '2026-12-24' });
    expect(joinPickup(parts, '2026-12-23')).toBe('2026-12-24T09:00');
    expect(joinPickup({ ...parts, time: '' }, '2026-12-23')).toBe('');
  });
});

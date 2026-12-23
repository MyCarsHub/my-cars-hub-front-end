import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverRentalChargesService } from '../../../services/driver-rental-charges.service';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import { NotificationService } from '../../../services/notification.service';
import { DriverCharge, DriverChargePix } from '../../../types/driver-charges.types';
import { LOOKS, lookProviders } from '../../../services/ui-next.testing';
import { DriverPaySheet } from './driver-pay-sheet';
import {
  PIX_COPIED,
  PIX_COPY_FALLBACK,
  PIX_RETRY_WAIT_S,
  PIX_UNDATED_MAX_MS,
  validUntil,
} from './driver-pix';
import { DRIVER_RENTAL_TODAY } from './driver-rental-view';

const flat = (el: Element | null | undefined): string =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const TODAY = '2026-10-10';
const PAYLOAD = '00020126580014BR.GOV.BCB.PIX0136a1b2c3d4-e5f6-7890-abcd-ef1234567890';

const charge = (over: Partial<DriverCharge> = {}): DriverCharge => ({
  id: 'c10',
  kind: 'RENTAL_PERIOD',
  amount: 65000,
  status: 'PENDING',
  dueDate: '2026-10-13',
  periodIndex: 10,
  paidAt: null,
  checkoutUrl: 'https://pay.example/i/10',
  ...over,
});

describe.each(LOOKS)('DriverPaySheet, $look', ({ next }) => {
  let fixture: ComponentFixture<DriverPaySheet>;
  let pixCall: ReturnType<typeof vi.fn>;
  let openExternal: ReturnType<typeof vi.fn>;
  let success: ReturnType<typeof vi.fn>;
  let closed: number;

  const root = () => document.body;
  const q = (sel: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(sel);

  function build(pix: () => Observable<DriverChargePix>, c: DriverCharge | null = charge()): void {
    pixCall = vi.fn(pix);
    openExternal = vi.fn(() => true);
    success = vi.fn();
    closed = 0;
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: DRIVER_RENTAL_TODAY, useValue: () => TODAY },
        { provide: DriverRentalChargesService, useValue: { pix: pixCall } },
        { provide: ExternalNavigationService, useValue: { openExternal } },
        { provide: NotificationService, useValue: { success, error: vi.fn(), warning: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(DriverPaySheet);
    fixture.componentRef.setInput('rentalId', 'r1');
    fixture.componentRef.setInput('chargeTitle', 'Semana 11 · Aluguel semanal');
    fixture.componentRef.setInput('charge', c);
    fixture.componentInstance.closed.subscribe(() => closed++);
    fixture.detectChanges();
    fixture.detectChanges();
  }

  const ready = () => of({ payload: PAYLOAD, qrCodeBase64: null, expiresAt: null });

  /** jsdom has no clipboard: define one (or none) on the REAL navigator the page reads. */
  function setClipboard(value: unknown): void {
    Object.defineProperty(window.navigator, 'clipboard', { value, configurable: true });
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.style.overflow = '';
    setClipboard(undefined);
  });

  it('fechado (sem cobrança) não renderiza nada e não pede Pix', () => {
    build(ready, null);
    expect(q('[role="dialog"]')).toBeNull();
    expect(pixCall).not.toHaveBeenCalled();
  });

  it('abre como diálogo "Pagar cobrança" com valor, vencimento e o Pix pedido ao endpoint', () => {
    build(ready);

    const dialog = q('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(flat(dialog)).toContain('Pagar cobrança');
    expect(flat(dialog)).toContain(
      `Semana 11 · Aluguel semanal${next ? ',' : ' ·'} vence 13/10/2026`,
    );
    expect(flat(q('[data-pay-value]'))).toBe('R$ 650,00');
    expect(pixCall).toHaveBeenCalledWith('r1', 'c10');
    expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);
    expect(q('[data-pay-late]')).toBeNull();
    expect(flat(dialog)).toContain('O pagamento é confirmado em até 1 minuto');
  });

  it('a MESMA cobrança chegando como objeto novo (refetch ao voltar à aba) não pede o Pix de novo', () => {
    build(ready);
    expect(pixCall).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('charge', { ...charge() });
    fixture.detectChanges();
    fixture.detectChanges();

    expect(pixCall).toHaveBeenCalledTimes(1);
    expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);

    fixture.componentRef.setInput('charge', charge({ id: 'c11' }));
    fixture.detectChanges();
    expect(pixCall).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['link novo', { checkoutUrl: 'https://pay.example/i/novo' }],
    ['valor novo', { amount: 70000 }],
    ['vencimento novo', { dueDate: '2026-10-20' }],
  ])('MESMO id reemitido (%s): o código antigo some na hora e o Pix é pedido de novo', (_, over) => {
    const second = new Subject<DriverChargePix>();
    let calls = 0;
    build(() => (++calls === 1 ? ready() : second));
    expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);

    fixture.componentRef.setInput('charge', charge(over));
    fixture.detectChanges();
    fixture.detectChanges();

    expect(pixCall).toHaveBeenCalledTimes(2);
    expect(q('[data-pix-code]')).toBeNull();
    expect((q('[data-copy]') as HTMLButtonElement).disabled).toBe(true);

    second.next({ payload: 'NOVO', qrCodeBase64: null, expiresAt: null });
    fixture.detectChanges();
    expect(flat(q('[data-pix-code]'))).toBe('NOVO');
  });

  const tab = (state: DocumentVisibilityState) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
  };

  describe('código vencido', () => {
    const NOW = new Date('2026-10-10T12:00:00-03:00');
    const expiring = (payload: string, expiresAt: string) => () =>
      of({
        payload,
        qrCodeBase64: null,
        expiresAt,
        lifetimeMs: Date.parse(expiresAt) - Date.now(),
      });
    const inOneMinute = expiring(PAYLOAD, '2026-10-10T12:01:00-03:00');
    const later = expiring('NOVO', '2026-10-10T13:00:00-03:00');

    it('na aba aberta: ao vencer, o código some e outro é pedido', () => {
      vi.useFakeTimers({ now: NOW });
      let calls = 0;
      build(() => (++calls === 1 ? inOneMinute() : later()));

      vi.advanceTimersByTime(59_000);
      fixture.detectChanges();
      expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);

      vi.advanceTimersByTime(1_000);
      fixture.detectChanges();
      expect(pixCall).toHaveBeenCalledTimes(2);
      expect(flat(q('[data-pix-code]'))).toBe('NOVO');
    });

    it('na aba escondida: o código some, e só na volta outro é pedido', () => {
      vi.useFakeTimers({ now: NOW });
      let calls = 0;
      build(() => (++calls === 1 ? inOneMinute() : later()));

      tab('hidden');
      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();
      expect(pixCall).toHaveBeenCalledTimes(1);
      expect(q('[data-pix-code]')).toBeNull();

      tab('visible');
      expect(pixCall).toHaveBeenCalledTimes(2);
      expect(flat(q('[data-pix-code]'))).toBe('NOVO');
    });

    it('volta com o relógio adiantado e o timer parado: pede outro, e o antigo não é copiado', async () => {
      const writeText = vi.fn(() => Promise.resolve());
      setClipboard({ writeText });
      vi.useFakeTimers({ now: NOW });
      const second = new Subject<DriverChargePix>();
      let calls = 0;
      build(() => (++calls === 1 ? inOneMinute() : second));

      vi.setSystemTime(new Date('2026-10-10T18:00:00-03:00'));
      q('[data-copy]')!.click();
      await Promise.resolve();
      fixture.detectChanges();

      expect(writeText).not.toHaveBeenCalled();
      expect(closed).toBe(0);
      expect(pixCall).toHaveBeenCalledTimes(2);
      expect(q('[data-pix-code]')).toBeNull();
    });

    it('volta à aba com o código ainda bom: não pede de novo', () => {
      vi.useFakeTimers({ now: NOW });
      build(later);
      tab('hidden');
      tab('visible');
      expect(pixCall).toHaveBeenCalledTimes(1);
    });

    it('o servidor manda um código já vencido: avisa e não entra em laço', () => {
      vi.useFakeTimers({ now: NOW });
      build(expiring(PAYLOAD, '2026-10-10T11:00:00-03:00'));
      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();

      expect(pixCall).toHaveBeenCalledTimes(1);
      expect(q('[data-pix-code]')).toBeNull();
      expect(flat(q('[data-pix-error]'))).toContain('O código Pix desta cobrança venceu.');
      expect(q('[data-open-checkout]')).not.toBeNull();
    });
  });

  /** Through the real HTTP: the server says it is 12:00 and the code lives for one hour. */
  describe.each([
    ['2 h adiantado', 2],
    ['2 h atrasado', -2],
    ['certo', 0],
  ])('relógio do celular %s', (_, hours) => {
    const SERVER = Date.parse('2026-10-10T12:00:00-03:00');
    const HOUR = 3_600_000;
    let http: HttpTestingController;

    function open(): void {
      vi.useFakeTimers({ now: SERVER + hours * HOUR });
      pixCall = vi.fn();
      TestBed.configureTestingModule({
        providers: [
          ...lookProviders(next),
          provideNoopAnimations(),
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: DRIVER_RENTAL_TODAY, useValue: () => TODAY },
          { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } },
        ],
      });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(DriverPaySheet);
      fixture.componentRef.setInput('rentalId', 'r1');
      fixture.componentRef.setInput('chargeTitle', 'Semana 11');
      fixture.componentRef.setInput('charge', charge());
      fixture.detectChanges();
    }
    const answer = (payload: string, serverNow: number, expiresAt: number, dated = true) => {
      http
        .expectOne((r) => r.url.endsWith('/pix'))
        .flush(
          { payload, qrCodeBase64: null, expiresAt: new Date(expiresAt).toISOString() },
          { headers: dated ? { Date: new Date(serverNow).toUTCString() } : {} },
        );
      fixture.detectChanges();
    };

    it('o código que acabou de chegar aparece, dura a hora dele, sai e outro é pedido', () => {
      open();
      answer(PAYLOAD, SERVER, SERVER + HOUR);
      expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);

      vi.advanceTimersByTime(HOUR - 1_000);
      fixture.detectChanges();
      http.expectNone((r) => r.url.endsWith('/pix'));
      expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);

      vi.advanceTimersByTime(1_000);
      fixture.detectChanges();
      expect(q('[data-pix-code]')).toBeNull();
      answer('NOVO', SERVER + HOUR, SERVER + 2 * HOUR);
      expect(flat(q('[data-pix-code]'))).toBe('NOVO');
    });

    it('vencido pelo relógio do servidor: avisa, sem laço', () => {
      open();
      answer(PAYLOAD, SERVER, SERVER - HOUR);
      vi.advanceTimersByTime(HOUR);
      fixture.detectChanges();
      http.expectNone((r) => r.url.endsWith('/pix'));
      expect(flat(q('[data-pix-error]'))).toContain('O código Pix desta cobrança venceu.');
    });

    it('resposta sem a hora do servidor: mostra o código e, passado o máximo, pede outro na volta', () => {
      open();
      answer(PAYLOAD, SERVER, SERVER + HOUR, false);
      expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);

      vi.advanceTimersByTime(PIX_UNDATED_MAX_MS - 1_000);
      tab('hidden');
      tab('visible');
      http.expectNone((r) => r.url.endsWith('/pix'));
      vi.advanceTimersByTime(1_000);
      fixture.detectChanges();
      // Still on the screen: only a return or a copy asks again.
      expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);
      http.expectNone((r) => r.url.endsWith('/pix'));

      tab('hidden');
      tab('visible');
      answer('NOVO', SERVER, SERVER + HOUR, false);
      expect(flat(q('[data-pix-code]'))).toBe('NOVO');
      tab('hidden');
      tab('visible');
      http.expectNone((r) => r.url.endsWith('/pix'));
    });

    it('resposta sem a hora do servidor: passado o máximo, copiar pede outro em vez do antigo', async () => {
      const writeText = vi.fn(() => Promise.resolve());
      setClipboard({ writeText });
      open();
      answer(PAYLOAD, SERVER, SERVER + HOUR, false);
      vi.advanceTimersByTime(PIX_UNDATED_MAX_MS);
      q('[data-copy]')!.click();
      await Promise.resolve();
      expect(writeText).not.toHaveBeenCalled();
      answer('NOVO', SERVER, SERVER + HOUR, false);
      q('[data-copy]')!.click();
      await Promise.resolve();
      expect(writeText).toHaveBeenCalledExactlyOnceWith('NOVO');
    });

    it('resposta sem a hora do servidor e vida curta: vale a vida, quando o celular não a desmente', () => {
      open();
      answer(PAYLOAD, SERVER, SERVER + 60_000, false);
      vi.advanceTimersByTime(60_000);
      tab('hidden');
      tab('visible');
      if (hours === 0) answer('NOVO', SERVER, SERVER + HOUR, false);
      else http.expectNone((r) => r.url.endsWith('/pix'));
      expect(flat(q('[data-pix-code]'))).toBe(hours === 0 ? 'NOVO' : PAYLOAD);
    });
  });

  it('enquanto o Pix não chega: esqueleto e "Copiar" desabilitado', () => {
    const pending = new Subject<DriverChargePix>();
    build(() => pending);

    expect(q('[data-pix-loading]')).not.toBeNull();
    expect((q('[data-copy]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('atrasada: avisa que pode incluir multa e juros, sem inventar o valor deles', () => {
    build(ready, charge({ dueDate: '2026-10-06' }));

    expect(flat(q('[data-pay-late]'))).toBe('Pode incluir multa e juros por atraso.');
    expect(flat(q('[data-pay-value]'))).toBe('R$ 650,00');
    expect(flat(q('[role="dialog"]'))).toContain('venceu em 06/10/2026');
  });

  describe('Copiar código Pix', () => {
    it('copia pelo clipboard, avisa com o toast do protótipo e fecha', async () => {
      const writeText = vi.fn(() => Promise.resolve());
      setClipboard({ writeText });
      build(ready);

      q('[data-copy]')!.click();
      await fixture.whenStable();

      expect(writeText).toHaveBeenCalledWith(PAYLOAD);
      expect(success).toHaveBeenCalledWith(PIX_COPIED);
      expect(PIX_COPIED).toBe('Código Pix copiado. Cole no app do seu banco.');
      expect(closed).toBe(1);
    });

    it('sem clipboard: seleciona o código, explica, e NÃO diz que copiou', async () => {
      setClipboard(undefined);
      build(ready);

      q('[data-copy]')!.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(success).not.toHaveBeenCalled();
      expect(closed).toBe(0);
      expect(flat(q('[data-copy-hint]'))).toBe(PIX_COPY_FALLBACK);
      expect(window.getSelection()?.toString()).toBe(PAYLOAD);
    });

    it('clipboard recusado (permissão): mesmo caminho da seleção', async () => {
      const writeText = vi.fn(() => Promise.reject(new Error('NotAllowedError')));
      setClipboard({ writeText });
      build(ready);

      q('[data-copy]')!.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(writeText).toHaveBeenCalled();
      expect(success).not.toHaveBeenCalled();
      expect(q('[data-copy-hint]')).not.toBeNull();
    });
  });

  describe('QR e validade', () => {
    it('mostra o QR (PNG base64 sem prefixo) e até quando o código vale', () => {
      vi.useFakeTimers({ now: new Date('2026-10-10T12:00:00-03:00') });
      build(() => of({ payload: PAYLOAD, qrCodeBase64: 'iVBORw0KGgo=', expiresAt: '2026-10-22T23:59:00-03:00' }));

      const img = q('[data-pix-qr]') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=');
      expect(img.getAttribute('alt')).toBe('QR code do Pix');
      expect(flat(q('[data-pix-valid]'))).toBe(
        next ? 'Vale até 22/10, às 23:59.' : 'Válido até 22/10, 23:59',
      );
    });

    it('sem QR nem validade: só o copia e cola', () => {
      build(ready);
      expect(q('[data-pix-qr]')).toBeNull();
      expect(q('[data-pix-valid]')).toBeNull();
    });

    it('QR que não é base64 não vira src', () => {
      build(() => of({ payload: PAYLOAD, qrCodeBase64: '"><script>', expiresAt: null }));
      expect(q('[data-pix-qr]')).toBeNull();
    });

    it('validade lida no fuso de negócio, de qualquer offset', () => {
      expect(validUntil('2026-10-23T02:59:00Z')).toBe('Válido até 22/10, 23:59');
      expect(validUntil(null)).toBe('');
      expect(validUntil('amanhã')).toBe('');
    });
  });

  describe('Ver fatura', () => {
    it('abre a fatura (checkoutUrl) como link externo', () => {
      build(ready);

      const invoice = q('[data-invoice]')!;
      expect(flat(invoice)).toBe('Ver fatura');
      invoice.click();

      expect(openExternal).toHaveBeenCalledTimes(1);
      expect(openExternal).toHaveBeenCalledWith('https://pay.example/i/10');
    });

    it('não existe "Ver boleto": a cobrança é emitida como Pix', () => {
      build(ready);
      expect(flat(q('[role="dialog"]'))).not.toContain('boleto');
    });

    it('toque duplo abre UMA aba', () => {
      vi.useFakeTimers();
      build(ready);

      q('[data-invoice]')!.click();
      fixture.detectChanges();
      q('[data-invoice]')!.click();

      expect(openExternal).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      fixture.detectChanges();
      q('[data-invoice]')!.click();
      expect(openExternal).toHaveBeenCalledTimes(2);
    });

    it('sem fatura: o botão não existe', () => {
      build(ready, charge({ checkoutUrl: null }));
      expect(q('[data-invoice]')).toBeNull();
    });
  });

  describe('Pix falhou', () => {
    const unavailable = () =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 503,
            error: { message: 'Não foi possível gerar o Pix agora. Tente de novo em instantes.' },
          }),
      );

    it('mostra a mensagem do servidor e oferece a página de pagamento no lugar de "Copiar"', () => {
      build(unavailable);

      expect(flat(q('[data-pix-error]'))).toContain(
        'Não foi possível gerar o Pix agora. Tente de novo em instantes.',
      );
      expect(q('[data-copy]')).toBeNull();
      expect(q('[data-invoice]')).toBeNull();
      expect(q('[data-pix-code]')).toBeNull();

      const open = q('[data-open-checkout]')!;
      expect(flat(open)).toBe('Abrir página de pagamento');
      open.click();
      expect(openExternal).toHaveBeenCalledWith('https://pay.example/i/10');
    });

    it('503: "Tentar de novo" só destrava depois da espera, e então pede o Pix de novo', () => {
      vi.useFakeTimers();
      let calls = 0;
      build(() => (++calls === 1 ? unavailable() : ready()));

      const retry = () => q('[data-pix-retry]') as HTMLButtonElement;
      expect(PIX_RETRY_WAIT_S).toBe(5);
      expect(retry().disabled).toBe(true);
      expect(flat(retry())).toBe('Tentar de novo em 5 s');

      retry().click();
      expect(pixCall).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(PIX_RETRY_WAIT_S * 1000);
      fixture.detectChanges();
      expect(retry().disabled).toBe(false);
      expect(flat(retry())).toBe('Tentar de novo');

      retry().click();
      fixture.detectChanges();
      expect(pixCall).toHaveBeenCalledTimes(2);
      expect(flat(q('[data-pix-code]'))).toBe(PAYLOAD);
    });

    it('409 de sessão somente leitura: mensagem como veio, sem "Tentar de novo"', () => {
      build(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { message: 'Pix não disponível em sessão somente leitura.' },
            }),
        ),
      );

      expect(flat(q('[data-pix-error]'))).toContain('Pix não disponível em sessão somente leitura.');
      expect(q('[data-pix-retry]')).toBeNull();
    });

    it('409 do backend: a mensagem como veio, e a saída pela página de pagamento', () => {
      build(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { message: 'Esta cobrança não tem Pix disponível.' },
            }),
        ),
      );

      expect(flat(q('[data-pix-error]'))).toContain('Esta cobrança não tem Pix disponível.');
      expect(q('[data-open-checkout]')).not.toBeNull();
    });

    it('resposta sem código também é falha, com a mensagem padrão', () => {
      build(() => throwError(() => new Error('Pix sem código')));

      expect(flat(q('[data-pix-error]'))).toContain('Não foi possível gerar o código Pix agora.');
    });
  });

  it('fechar (X) emite closed', async () => {
    build(ready);

    root().querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Fechar"]')!.click();

    await vi.waitFor(() => expect(closed).toBe(1));
  });
});

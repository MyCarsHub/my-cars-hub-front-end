import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chargeDue } from '../../../services/charges-due.testing';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { ChargeDue } from '../../../types/charges-due.types';
import type { RentalChargeDto, RentalResponseDto } from '../../../types/rental.types';
import { RentalService } from '../rental.service';
import { CHECK_IS_OLD_MS, WhatsappChargeSheet } from './whatsapp-charge-sheet';

const charge = (over: Partial<RentalChargeDto> = {}): RentalChargeDto => ({
  id: 'c1',
  kind: 'RENTAL_PERIOD',
  amount: 65000,
  status: 'PENDING',
  provider: 'ASAAS',
  externalId: 'x',
  checkoutUrl: 'https://exemplo.com.br/pagar/2A10',
  paidAt: null,
  dueDate: '2026-12-31',
  periodIndex: 3,
  ...over,
});

describe('WhatsappChargeSheet: the payment is checked before WhatsApp opens', () => {
  let fixture: ComponentFixture<WhatsappChargeSheet>;
  let answer: Subject<RentalResponseDto>;
  let getById: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (words: string) =>
    [...el().querySelectorAll('button')].find((b) => b.textContent!.trim() === words);
  const link = () =>
    [...el().querySelectorAll('a')].find((a) => a.textContent!.trim() === 'Abrir WhatsApp');
  /** `true` when the click goes on to WhatsApp. */
  const press = (): boolean => {
    let went = false;
    const last = (e: Event): void => {
      went = !e.defaultPrevented && !!link()?.getAttribute('href');
      e.preventDefault();
    };
    document.addEventListener('click', last, { once: true });
    document.body.append(el());
    link()!.click();
    document.removeEventListener('click', last);
    fixture.detectChanges();
    return went;
  };
  const field = () => el().querySelector('textarea');
  const answerWith = (...charges: RentalChargeDto[]) => {
    answer.next({ charges } as RentalResponseDto);
    answer.complete();
    fixture.detectChanges();
  };
  const show = (due: Partial<ChargeDue> = {}, automatic = true) => {
    fixture = TestBed.createComponent(WhatsappChargeSheet);
    fixture.componentRef.setInput('charge', chargeDue(due));
    fixture.componentRef.setInput('automatic', automatic);
    fixture.componentRef.setInput('phone', '+55 (11) 90000-0000');
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-31T15:00:00Z') });
    sessionStorage.setItem('selectedCompanyName', 'Rota Sul Locadora');
    getById = vi.fn(() => (answer = new Subject()));
    TestBed.configureTestingModule({
      providers: [provideUiNextOn(), { provide: RentalService, useValue: { getById } }],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.removeItem('selectedCompanyName');
  });

  it('checking: who, how much, the message, and no way to WhatsApp yet', () => {
    show();
    expect(getById.mock.calls[0][0]).toBe('r1');
    expect(text()).toContain('Marina Duarte, (11) 90000-0000');
    expect(text()).toContain('Vence hoje, 31/12');
    expect(text()).toContain('Conferindo o pagamento');
    expect(field()!.value).toContain('oi, Marina');
    expect(link()!.getAttribute('aria-disabled')).toBe('true');
    expect(press()).toBe(false);
  });

  it('still not paid: opens the conversation of the driver with the text as the person left it', () => {
    show();
    answerWith(charge());
    expect(text()).toContain('Conferimos agora: ainda sem pagamento.');
    field()!.value = 'Oi, pode pagar hoje?';
    field()!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const url = new URL(link()!.href);
    expect(press()).toBe(true);
    expect(url.pathname).toBe('/5511900000000');
    expect(url.searchParams.get('text')).toBe('Oi, pode pagar hoje?');
  });

  it('the whole ready message shows, also the longer one of a late charge', () => {
    show();
    expect(field()!.rows).toBe(10);
    show({ dueDate: '2026-12-28', status: 'PAST_DUE' });
    expect(field()!.rows).toBe(11);
    show({ checkoutUrl: null });
    expect(field()!.rows).toBe(9);
  });

  it('the message takes the link and the lower amount that the check brought', () => {
    show({ checkoutUrl: null });
    answerWith(charge({ amount: 60000 }));
    expect(field()!.value).toContain('https://exemplo.com.br/pagar/2A10');
    expect(field()!.value.replace(/\u00a0/g, ' ')).toContain('R$ 600,00');
  });

  it('the day that the check brought is the one said, above and in the message', () => {
    show();
    answerWith(charge({ dueDate: '2026-12-29', status: 'PAST_DUE' }));
    expect(text()).toContain('Venceu em 29/12, há 2 dias');
    expect(text()).not.toContain('Vence hoje');
    expect(field()!.value).toContain('venceu em 29/12 e ainda aparece em aberto');
  });

  describe('the other open charges of the rental', () => {
    const second = chargeDue({ chargeId: 'c2', owedCents: 65000 });
    const third = chargeDue({ chargeId: 'c3', owedCents: 65000, dueDate: '2026-12-24' });
    const line = () => el().querySelector('[data-other-charges]')?.textContent?.replace(/\u00a0/g, ' ').trim();
    const withOthers = (...others: ChargeDue[]) => {
      show();
      fixture.componentRef.setInput('others', others);
      fixture.componentRef.setInput('until', '2027-01-07');
      fixture.detectChanges();
    };

    it('are said from the start, and the message keeps to one', () => {
      withOthers(second, third);
      expect(line()).toBe('Há mais 2 cobranças deste aluguel em aberto, R$ 1.300,00.');
      expect(field()!.value.replace(/\u00a0/g, ' ')).toContain('O valor é R$ 650,00.');
    });

    it('follow the check: one paid leaves, one that came enters, the far ones and the closed do not', () => {
      withOthers(second, third);
      answerWith(
        charge(),
        charge({ id: 'c2', status: 'PAID' }),
        charge({ id: 'c3', dueDate: '2026-12-24', amount: 60000 }),
        charge({ id: 'new', dueDate: '2027-01-05', amount: 10000 }),
        charge({ id: 'far', dueDate: '2027-02-05' }),
        charge({ id: 'failed', dueDate: '2026-12-20', status: 'FAILED' }),
      );
      expect(line()).toBe('Há mais 2 cobranças deste aluguel em aberto, R$ 700,00.');
    });

    it('one alone is singular; none is no line', () => {
      withOthers(second);
      expect(line()).toBe('Há mais 1 cobrança deste aluguel em aberto, R$ 650,00.');
      answerWith(charge(), charge({ id: 'c2', status: 'PAID' }));
      expect(line()).toBeUndefined();
    });
  });

  it('paid while the person was in the message: the focus goes to Fechar, not to nowhere', async () => {
    show();
    document.body.append(el());
    field()!.focus();
    expect(document.activeElement).toBe(field());
    answerWith(charge({ status: 'PAID', paidAt: '2026-12-31T08:40:00' }));
    TestBed.tick();
    expect(document.activeElement).toBe(button('Fechar'));
    el().remove();
  });

  it('opens with the focus on Cancelar: in the field the phone would raise the keyboard over the message', () => {
    fixture = TestBed.createComponent(WhatsappChargeSheet);
    fixture.componentRef.setInput('charge', chargeDue());
    fixture.componentRef.setInput('phone', '11900000000');
    document.body.append(el());
    fixture.detectChanges();
    TestBed.tick();
    expect(document.activeElement).toBe(button('Cancelar'));
    el().remove();
  });

  it('Conferir de novo keeps the focus through the new check, whatever it says', () => {
    show();
    document.body.append(el());
    answer.error(new Error('500'));
    fixture.detectChanges();
    const again = button('Conferir de novo')!;
    again.focus();
    again.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(again);
    answerWith(charge({ status: 'PAID' }));
    TestBed.tick();
    expect(document.activeElement).toBe(button('Fechar'));
    el().remove();
  });

  it('a double tap on Conferir de novo neither closes the sheet nor loses what was written', () => {
    show();
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    answer.error(new Error('500'));
    fixture.detectChanges();
    field()!.value = 'Oi, do meu jeito. R$ 650,00, 31/12, https://exemplo.com.br/pagar/2A10';
    field()!.dispatchEvent(new Event('input'));
    const again = button('Conferir de novo')!;
    again.click();
    fixture.detectChanges();
    again.click(); // While it checks.
    expect(getById).toHaveBeenCalledTimes(2);
    answerWith(charge());
    expect(again.textContent!.trim()).toBe('Cancelar');
    again.click(); // The answer came between the two taps.
    vi.advanceTimersByTime(600);
    expect(closed).not.toHaveBeenCalled();
    expect(field()!.value).toContain('do meu jeito');
    vi.advanceTimersByTime(1000);
    again.click();
    vi.advanceTimersByTime(1000);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  describe('the person already changed the text, and the check brings something else', () => {
    const warning = () => el().querySelector('[data-old-message]');
    const write = (words: string) => {
      field()!.value = words;
      field()!.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const mine = (old: string) => `${old}\n\nAbraço, Ana`;

    it.each([
      ['o valor', { amount: 60000 }],
      ['o vencimento', { dueDate: '2026-12-29' }],
      ['o link', { checkoutUrl: 'https://exemplo.com.br/pagar/novo' }],
      ['o valor e o link', { amount: 60000, checkoutUrl: null }],
      ['o valor, o vencimento e o link', { amount: 1, dueDate: '2026-12-29', checkoutUrl: 'https://x.test/1' }],
    ])('%s changed: says which, keeps the text, and puts the new message back on a tap', (what, now) => {
      show();
      write(mine(field()!.value));
      expect(warning()).toBeNull();
      answerWith(charge(now));
      expect(warning()!.textContent).toContain(`Mudou ${what} desde que você escreveu.`);
      expect(field()!.value).toContain('Abraço, Ana');
      warning()!.querySelector('button')!.click();
      fixture.detectChanges();
      expect(warning()).toBeNull();
      expect(field()!.value).not.toContain('Abraço, Ana');
      if ('amount' in now && now.amount === 60000) expect(field()!.value).toContain('600,00');
    });

    it('nothing changed, or the text was not touched: no warning', () => {
      show();
      write(mine(field()!.value));
      answerWith(charge());
      expect(warning()).toBeNull();
      show();
      answerWith(charge({ amount: 60000 }));
      expect(warning()).toBeNull();
    });

    it('goes away when the person writes the new value', () => {
      show();
      write(mine(field()!.value));
      answerWith(charge({ amount: 60000 }));
      write('Oi, são R$ 600,00. Abraço, Ana');
      expect(warning()).toBeNull();
      write('Oi, são R$ 650,00. Abraço, Ana');
      expect(warning()).not.toBeNull();
    });
  });

  it('the focus stays on the same button from Cancelar to Fechar, and on the X when it is there', () => {
    show();
    document.body.append(el());
    const first = button('Cancelar')!;
    first.focus();
    answerWith(charge({ status: 'PAID' }));
    TestBed.tick();
    expect(document.activeElement).toBe(first);
    expect(first.textContent!.trim()).toBe('Fechar');
    el().remove();
    show();
    document.body.append(el());
    const close = el().querySelector<HTMLElement>('[data-testid="bottom-sheet-close"]')!;
    close.focus();
    answerWith(charge({ status: 'PAID' }));
    TestBed.tick();
    expect(document.activeElement).toBe(close);
    el().remove();
  });

  it('paid meanwhile: no message and no WhatsApp, and the list is told to read again', () => {
    show();
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    answerWith(charge({ status: 'PAID', paidAt: '2026-12-31T08:40:00' }));
    expect(text()).toContain('Vencia hoje, 31/12');
    expect(text()).toContain('Pago hoje, às 08:40. Não precisa cobrar.');
    expect(field()).toBeNull();
    expect(link()).toBeUndefined();
    expect(button('Fechar')).toBeDefined();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it.each([['CANCELED'], ['LOSS'], ['RENEGOTIATED'], ['gone']])(
    '%s: no longer open, so nothing to charge',
    (status) => {
      show();
      answerWith(
        charge(status === 'gone' ? { id: 'other' } : { status: status as RentalChargeDto['status'] }),
      );
      expect(text()).toContain('Esta cobrança não está mais em aberto. Não precisa cobrar.');
      expect(link()).toBeUndefined();
    },
  );

  it('it failed to be generated meanwhile: sends to the rental, and does not charge', () => {
    show();
    answerWith(charge({ status: 'FAILED' }));
    expect(text()).toContain('Esta cobrança não foi gerada. Gere de novo no aluguel antes de cobrar.');
    expect(link()).toBeUndefined();
  });

  it('could not check: says so, and the person decides or checks again', () => {
    show();
    answer.error(new Error('500'));
    fixture.detectChanges();
    expect(el().querySelector('[role=alert]')!.textContent).toContain(
      'Não conseguimos confirmar se já foi pago. Confira antes de enviar.',
    );
    expect(link()!.getAttribute('href')).toContain('wa.me/5511900000000');
    button('Conferir de novo')!.click();
    fixture.detectChanges();
    expect(getById).toHaveBeenCalledTimes(2);
    answerWith(charge());
    expect(el().querySelector('[role=alert]')).toBeNull();
  });

  it('a check with no answer is not a yes: after a while it could not be checked', () => {
    show();
    vi.advanceTimersByTime(20_000);
    fixture.detectChanges();
    expect(text()).toContain('Não conseguimos confirmar');
  });

  it('an answer without charges (no access to them) is not "no longer open"', () => {
    show();
    answerWith();
    expect(text()).toContain('Não conseguimos confirmar');
  });

  it('charged by hand: no link, and the reminder to register the payment', () => {
    show({ checkoutUrl: null }, false);
    answerWith(charge({ checkoutUrl: null }));
    expect(text()).toContain('Cobrança por fora: sem link. Dê baixa quando receber.');
    expect(field()!.value).toContain('me mande o comprovante');
  });

  it('a charge of the payment company left without link is not called "por fora"', () => {
    show({ checkoutUrl: null });
    answerWith(charge({ checkoutUrl: null }));
    expect(text()).not.toContain('por fora');
    expect(text()).toContain('sem link de pagamento');
  });

  it('the check got old while the person was writing: it is done again before opening', () => {
    show();
    answerWith(charge());
    vi.setSystemTime(Date.now() + CHECK_IS_OLD_MS + 1);
    expect(press()).toBe(false);
    expect(getById).toHaveBeenCalledTimes(2);
    answerWith(charge());
    expect(press()).toBe(true);
  });
});

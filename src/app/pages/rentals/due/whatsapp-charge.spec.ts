import { describe, expect, it } from 'vitest';

import { chargeDue } from '../../../services/charges-due.testing';
import { carName, chargeMessage, dueLine, paidLine, whatsAppLink } from './whatsapp-charge';

const TODAY = '2026-12-31';
const COMPANY = 'Rota Sul Locadora';
const plain = (text: string) => text.replace(/\u00a0/g, ' ');
const message = (over: Parameters<typeof chargeDue>[0] = {}, company: string | null = COMPANY) =>
  plain(chargeMessage(chargeDue(over), { company, today: TODAY }));

describe('the ready WhatsApp message', () => {
  it('due today', () => {
    expect(message()).toBe(
      [
        'Rota Sul Locadora: oi, Marina, tudo bem?',
        'O aluguel do Onix RTS-2A10 vence hoje, 31/12. O valor é R$ 650,00.',
        'Para pagar: https://exemplo.com.br/pagar/2A10',
        'Se já pagou, pode desconsiderar. Qualquer dúvida, é só responder aqui.',
      ].join('\n\n'),
    );
  });

  it('late', () => {
    expect(message({ dueDate: '2026-12-28', status: 'PAST_DUE' })).toBe(
      [
        'Rota Sul Locadora: oi, Marina, tudo bem?',
        'O aluguel do Onix RTS-2A10 venceu em 28/12 e ainda aparece em aberto aqui. O valor é R$ 650,00.',
        'Para pagar: https://exemplo.com.br/pagar/2A10',
        'Se já pagou, me avise por aqui. Se precisar combinar, é só responder.',
      ].join('\n\n'),
    );
  });

  it('with no link, asks for the receipt', () => {
    expect(message({ checkoutUrl: null })).toBe(
      [
        'Rota Sul Locadora: oi, Marina, tudo bem?',
        'O aluguel do Onix RTS-2A10 vence hoje, 31/12. O valor é R$ 650,00.',
        'Quando pagar, me mande o comprovante por aqui, por favor. Qualquer dúvida, é só responder.',
      ].join('\n\n'),
    );
  });

  it('coming days', () => {
    expect(message({ dueDate: '2027-01-02' })).toContain('vence em 02/01. O valor');
    expect(message({ dueDate: '2027-01-01' })).toContain('vence amanhã, 01/01. O valor');
  });

  it('no due date, no company and no name leave no hole', () => {
    expect(message({ dueDate: null, driverName: '' }, null)).toContain(
      'Oi, tudo bem?\n\nO aluguel do Onix RTS-2A10 ainda aparece em aberto aqui. O valor',
    );
  });

  it.each([
    ['CAUCAO', 'A caução do aluguel do Onix'],
    ['OVERDUE_FEE', 'A multa por atraso na devolução do Onix'],
    ['ADJUSTMENT', 'O ajuste do aluguel do Onix'],
    ['AGREEMENT', 'A parcela do acordo do aluguel do Onix'],
    ['RENTAL_TOTAL', 'O aluguel do Onix'],
  ] as const)('%s is called by its name', (kind, words) => {
    expect(message({ kind })).toContain(words);
  });

  it('the car by the name people use', () => {
    expect(carName('HB20 1.0')).toBe('HB20');
    expect(carName('ONIX PLUS')).toBe('Onix');
    expect(carName('Grand Siena 1.4')).toBe('Grand Siena');
    expect(carName('')).toBe('carro');
  });

  it('the link carries the whole text, line breaks and the payment address', () => {
    const url = new URL(whatsAppLink('11900000000', 'oi & tchau\n\nhttps://x.test/?a=1&b=2'));
    expect(url.origin + url.pathname).toBe('https://wa.me/5511900000000');
    expect(url.searchParams.get('text')).toBe('oi & tchau\n\nhttps://x.test/?a=1&b=2');
  });
});

describe('the lines of the sheet', () => {
  it.each([
    ['2026-12-31', false, 'Vence hoje, 31/12'],
    ['2026-12-31', true, 'Vencia hoje, 31/12'],
    ['2026-12-28', false, 'Venceu em 28/12, há 3 dias'],
    ['2026-12-30', false, 'Venceu em 30/12, há 1 dia'],
    ['2026-12-28', true, 'Venceu em 28/12'],
    ['2027-01-02', false, 'Vence em 02/01'],
    ['2027-01-02', true, 'Vencia em 02/01'],
    [null, false, 'Sem data de vencimento'],
  ])('%s, settled %s: %s', (dueDate, settled, words) => {
    expect(dueLine(dueDate, TODAY, settled)).toBe(words);
  });

  it.each([
    [{ paidAt: '2026-12-31T08:40:12' }, 'Pago hoje, às 08:40. Não precisa cobrar.'],
    [{ paidAt: '2026-12-30T21:05:00' }, 'Pago em 30/12, às 21:05. Não precisa cobrar.'],
    // Noon sharp is the hour nobody informed (`formatPaidAt`).
    [{ paidAt: '2026-12-31T12:00:00' }, 'Pago hoje. Não precisa cobrar.'],
    [{ paidAt: null }, 'Já foi pago. Não precisa cobrar.'],
    [
      { paidAt: '2026-12-31T12:00:00', receivedOutside: true, receivedOutsideOn: '2026-12-29' },
      'Recebido por fora em 29/12. Não precisa cobrar.',
    ],
  ])('%j', (charge, words) => {
    expect(paidLine(charge, TODAY)).toBe(words);
  });
});

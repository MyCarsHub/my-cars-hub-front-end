import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { saveOutcome } from './payout-save-outcome';

const answer = (status: number, field?: string) =>
  new HttpErrorResponse({ status, error: { message: 'x', fieldErrors: field ? { [field]: 'x' } : {} } });

describe('saveOutcome', () => {
  it('o repasse ou o carro mudou: só atualizar a tela resolve', () => {
    for (const err of [answer(404), answer(409, 'period'), answer(409, 'vehicleId'), answer(400, 'period')]) {
      expect(saveOutcome(err)).toBe('stale');
    }
  });

  it('a escolha foi recusada: só outra escolha resolve', () => {
    for (const err of [answer(400, 'end'), answer(400), answer(409, 'start')]) {
      expect(saveOutcome(err)).toBe('refused');
    }
  });

  it('rede ou servidor: tentar de novo', () => {
    for (const err of [answer(0), answer(503), new Error('x')]) expect(saveOutcome(err)).toBe('retry');
  });
});

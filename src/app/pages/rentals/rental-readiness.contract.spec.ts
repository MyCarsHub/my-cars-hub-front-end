import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { cardWarningText, missingFromError, missingSentence, readMissing } from './rental-readiness';

/**
 * Contract pin with the back-end (`RentalMissingItemDto`, review 08/12 H1). These are the bodies
 * the back-end sends, verbatim JSON, not front-end objects: if either side changes the format of
 * `detail` (the expired-CNH date is ISO `yyyy-MM-dd`, like the `start` param), this spec fails
 * instead of the date silently disappearing from the screen.
 */
const READINESS_BODY = `{
  "missing": [
    { "subject": "DRIVER", "id": "6f1c2b9e-1c1a-4f7e-9d43-3c7a1f0f2a11", "field": "CNH_EXPIRED",
      "reason": "EXPIRED", "usedBy": "ALWAYS", "detail": "2026-11-10" },
    { "subject": "DRIVER", "id": "6f1c2b9e-1c1a-4f7e-9d43-3c7a1f0f2a11", "field": "ADDRESS",
      "reason": "MISSING", "usedBy": "CONTRACT", "detail": null },
    { "subject": "VEHICLE", "id": "0b7d5c1e-8e2f-4a4b-9a0c-5d2e3f4a5b6c", "field": "STATUS",
      "reason": "UNAVAILABLE", "usedBy": "ALWAYS", "detail": "MAINTENANCE" }
  ]
}`;

const names = { driverName: () => 'João Pedro Alves', plate: () => 'RDC-4A21' };

describe('rental readiness — shared contract with the back-end', () => {
  const missing = readMissing((JSON.parse(READINESS_BODY) as { missing: unknown }).missing);

  it('reads every item of the back-end body', () => {
    expect(missing).toHaveLength(3);
  });

  it('expired CNH: the ISO date renders as "CNH vencida em dd/MM/yyyy" (card) and in the sheet', () => {
    expect(cardWarningText(missing, 'DRIVER')).toBe(
      'Faltam dados do motorista: CNH vencida em 10/11/2026, endereço (usado no contrato)',
    );
    const sentence = missingSentence(missing[0], names);
    expect(sentence.bold + sentence.text).toBe('CNH de João Pedro Alves vencida em 10/11/2026.');
  });

  it('a date in any other format never renders a wrong date (the sentence drops it)', () => {
    const other = { ...missing[0], detail: '10/11/2026' };
    expect(cardWarningText([other], 'DRIVER')).toBe('Faltam dados do motorista: CNH vencida');
  });

  it('unavailable vehicle: MAINTENANCE detail gives the real reason', () => {
    expect(missingSentence(missing[2], names).text).toBe('O veículo escolhido está em manutenção. Escolha outro.');
  });

  it('unavailable vehicle: SINISTRO detail (09/12) gives the real reason', () => {
    const sinistro = { ...missing[2], detail: 'SINISTRO' };
    expect(missingSentence(sinistro, names).text).toBe('O veículo escolhido está em sinistro. Escolha outro.');
  });

  it('the create 409 (RENTAL_DATA_MISSING) carries the same items', () => {
    const body = JSON.parse(`{"message":"Faltam dados","code":"RENTAL_DATA_MISSING","issues":[],"missing":${JSON.stringify(JSON.parse(READINESS_BODY).missing)}}`);
    expect(missingFromError(new HttpErrorResponse({ status: 409, error: body }))).toEqual(missing);
  });
});

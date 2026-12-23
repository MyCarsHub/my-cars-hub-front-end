import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import type { RentalMissing } from '../../types/rental.types';
import {
  cardWarningText,
  completeLink,
  lostText,
  missingFromError,
  missingSentence,
  readMissing,
  safeReturnUrl,
  uniqueMissing,
} from './rental-readiness';

const m = (over: Partial<RentalMissing>): RentalMissing => ({
  subject: 'DRIVER',
  id: 'drv-1',
  field: 'ADDRESS',
  reason: 'MISSING',
  usedBy: 'CONTRACT',
  detail: null,
  ...over,
});

const names = { driverName: () => 'João Pedro Alves', plate: () => 'RDC-4A21' };

describe('rental-readiness', () => {
  describe('safeReturnUrl (no open redirect)', () => {
    it.each([
      ['/alugueis/novo', '/alugueis/novo'],
      ['/alugueis/novo?vehicleId=veh-1', '/alugueis/novo?vehicleId=veh-1'],
      ['/alugueis/novo#x', '/alugueis/novo#x'],
    ])('accepts %s', (raw, expected) => expect(safeReturnUrl(raw)).toBe(expected));

    it.each([
      null,
      '',
      'https://evil.example/alugueis/novo',
      '//evil.example/alugueis/novo',
      '/alugueis/novo//evil.example',
      '/alugueis/novos',
      '/alugueis/123',
      '/alugueis/novo/../../admin',
      '/alugueis/novo\\@evil.example',
      'javascript:alert(1)',
      '/dashboard?next=/alugueis/novo',
      '/alugueis/novo\nx',
    ])('rejects %s', (raw) => expect(safeReturnUrl(raw)).toBeNull());
  });

  it('card warning: the canvas sentence, contract-only items marked, status blocks left out', () => {
    const list = [
      m({ field: 'CNH_EXPIRED', reason: 'EXPIRED', usedBy: 'ALWAYS', detail: '2026-11-10' }),
      m({ field: 'ADDRESS' }),
      m({ field: 'STATUS', reason: 'SUSPENDED', usedBy: 'ALWAYS' }),
      m({ subject: 'VEHICLE', id: 'veh-1', field: 'RENAVAM' }),
    ];
    expect(cardWarningText(list, 'DRIVER')).toBe(
      'Faltam dados do motorista: CNH vencida em 10/11/2026, endereço (usado no contrato)',
    );
    expect(cardWarningText(list, 'VEHICLE')).toBe('Faltam dados do veículo: RENAVAM (usado no contrato)');
    expect(cardWarningText([m({ reason: 'SUSPENDED' })], 'DRIVER')).toBeNull();
    expect(cardWarningText([m({ field: 'COLOR', subject: 'VEHICLE' })], 'VEHICLE')).toBe(
      'Faltam dados do veículo: cor (usada no contrato)',
    );
    expect(cardWarningText([m({ field: 'WHATEVER', usedBy: 'ALWAYS' })], 'DRIVER')).toBe(
      'Faltam dados do motorista: outro dado do cadastro',
    );
  });

  it('EMAIL, PHONE, MILEAGE and FUEL have their own words (never the generic label)', () => {
    const list = [
      m({ field: 'EMAIL' }),
      m({ field: 'PHONE' }),
      m({ subject: 'VEHICLE', id: 'veh-1', field: 'MILEAGE' }),
      m({ subject: 'VEHICLE', id: 'veh-1', field: 'FUEL' }),
    ];
    expect(cardWarningText(list, 'DRIVER')).toBe(
      'Faltam dados do motorista: e-mail (usado no contrato), telefone (usado no contrato)',
    );
    expect(cardWarningText(list, 'VEHICLE')).toBe(
      'Faltam dados do veículo: quilometragem (usada no contrato), combustível (usado no contrato)',
    );
    expect(missingSentence(list[0], names).bold).toBe('Falta o e-mail de João Pedro Alves');
    expect(missingSentence(list[1], names).bold).toBe('Falta o telefone de João Pedro Alves');
    expect(missingSentence(list[2], names)).toEqual({
      bold: 'Falta a quilometragem do RDC-4A21',
      text: ', usada no contrato.',
      ariaLabel: 'Completar a quilometragem do RDC-4A21',
    });
    expect(missingSentence(list[3], names).bold).toBe('Falta o combustível do RDC-4A21');
    expect(completeLink(list[2], '/alugueis/novo')!.queryParams).toEqual({ abrir: 'quilometragem', voltar: '/alugueis/novo' });
    expect(completeLink(list[3], '/alugueis/novo')!.queryParams).toEqual({ abrir: 'combustivel', voltar: '/alugueis/novo' });
  });

  it('sheet sentences match the canvas (AlugFaltaCriar)', () => {
    expect(missingSentence(m({ field: 'CNH_EXPIRED', reason: 'EXPIRED', usedBy: 'ALWAYS', detail: '2026-11-10' }), names)).toEqual({
      bold: 'CNH de João Pedro Alves vencida',
      text: ' em 10/11/2026.',
      ariaLabel: 'Completar a CNH de João Pedro Alves',
    });
    expect(missingSentence(m({ field: 'ADDRESS' }), names)).toEqual({
      bold: 'Falta o endereço de João Pedro Alves',
      text: ', usado no contrato.',
      ariaLabel: 'Completar o endereço de João Pedro Alves',
    });
    expect(missingSentence(m({ subject: 'VEHICLE', id: 'veh-1', field: 'RENAVAM' }), names).bold).toBe(
      'Falta o RENAVAM do RDC-4A21',
    );
    expect(missingSentence(m({ field: 'CPF', usedBy: 'ALWAYS' }), names).text).toBe('.');
    expect(missingSentence(m({ field: 'NEW_FIELD' }), { driverName: () => '', plate: () => '' }).bold).toBe(
      'Falta um dado do cadastro do motorista',
    );
    expect(missingSentence(m({ reason: 'SUSPENDED' }), names).text).toBe('O motorista escolhido está suspenso. Escolha outro.');
    expect(missingSentence(m({ subject: 'VEHICLE', reason: 'UNAVAILABLE', detail: 'MAINTENANCE' }), names).text).toBe(
      'O veículo escolhido está em manutenção. Escolha outro.',
    );
  });

  it('CPF/CNPJ with reason INVALID: "CPF inválido" in the card and the sheet, "Completar" opens the driver form', () => {
    const invalid = m({ field: 'CPF', reason: 'INVALID', usedBy: 'ALWAYS' });
    expect(cardWarningText([invalid], 'DRIVER')).toBe('Faltam dados do motorista: CPF inválido');
    expect(missingSentence(invalid, names)).toEqual({
      bold: 'CPF de João Pedro Alves inválido',
      text: '.',
      ariaLabel: 'Completar o CPF de João Pedro Alves',
    });
    // The API masks the document, so only this link tells the form that it may be corrected.
    expect(completeLink(invalid, '/alugueis/novo')).toEqual({
      commands: ['/motoristas', 'drv-1', 'editar'],
      queryParams: { abrir: 'documento', voltar: '/alugueis/novo' },
    });
    // The older form (reason MISSING + detail INVALID) reads the same.
    expect(cardWarningText([m({ field: 'CPF', detail: 'INVALID', usedBy: 'ALWAYS' })], 'DRIVER')).toBe(
      'Faltam dados do motorista: CPF inválido',
    );
    expect(cardWarningText([m({ field: 'CNPJ', reason: 'INVALID', usedBy: 'ALWAYS' })], 'DRIVER')).toBe(
      'Faltam dados do motorista: CNPJ inválido',
    );
  });

  it('completeLink: driver form on the block, vehicle form with the existing param, voltar only when safe', () => {
    expect(completeLink(m({ field: 'CNH_NUMBER' }), '/alugueis/novo')).toEqual({
      commands: ['/motoristas', 'drv-1', 'editar'],
      queryParams: { abrir: 'cnh', voltar: '/alugueis/novo' },
    });
    expect(completeLink(m({ field: 'ADDRESS' }), 'https://evil.example')).toEqual({
      commands: ['/motoristas', 'drv-1', 'editar'],
      queryParams: { abrir: 'endereco' },
    });
    expect(completeLink(m({ field: 'RG' }), '/alugueis/novo')!.queryParams).toEqual({ voltar: '/alugueis/novo' });
    expect(completeLink(m({ subject: 'VEHICLE', id: 'veh-1', field: 'RENAVAM' }), '/alugueis/novo')).toEqual({
      commands: ['/veiculos', 'veh-1', 'editar'],
      queryParams: { abrir: 'renavam', voltar: '/alugueis/novo' },
    });
    expect(completeLink(m({ reason: 'SUSPENDED' }), '/alugueis/novo')).toBeNull();
  });

  it('readMissing / missingFromError keep only well-formed items', () => {
    expect(readMissing(null)).toEqual([]);
    expect(readMissing([{ subject: 'X', id: '1', field: 'A' }, m({}), 'x'])).toEqual([m({})]);
    const err = new HttpErrorResponse({ status: 409, error: { missing: [m({})] } });
    expect(missingFromError(err)).toEqual([m({})]);
    expect(missingFromError(new HttpErrorResponse({ status: 409, error: { message: 'x' } }))).toBeNull();
    expect(missingFromError(new Error('x'))).toBeNull();
  });

  it('uniqueMissing folds CNH_EXPIRY+EXPIRED of the same driver', () => {
    const list = [m({ field: 'CNH_EXPIRY', reason: 'EXPIRED' }), m({ field: 'CNH_EXPIRED', reason: 'EXPIRED' })];
    expect(uniqueMissing(list)).toHaveLength(1);
  });

  it('lostText defaults to "não está livre nessas datas"', () => {
    expect(lostText('VEHICLE', null)).toBe('O veículo escolhido não está livre nessas datas. Escolha outro.');
  });
});

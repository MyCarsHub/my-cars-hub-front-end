import { describe, expect, it } from 'vitest';

import { FIELD_LABELS, fieldLabel } from './ai/contract-ai.messages';
import { FIELD_KEYS, fieldExample, isKnownField } from './contract-fields';
import { PARTY_FIELD_LABELS, PARTY_KEYS, PARTY_STRUCTURAL_KEYS, usesPartyFields } from './contract-party-fields';
import { parseInline } from './contract-paper.model';

/** `ContractPartyKeys.ALL` do backend (PR #746), na mesma ordem. */
const BACKEND_PARTY_KEYS = [
  'partyMode', 'operatorLabel', 'lessorRef', 'lessorRefStart', 'onBehalfOfLessor',
  'vehicleProprietaryClause', 'representingLessor', 'ownerContacts',
  'ownerName', 'ownerDocument', 'ownerAddress', 'ownerQualification', 'ownerSignature',
  'ownerSignatureRule',
  'administratorName', 'administratorCnpj', 'administratorAddress',
];

describe('campos do contrato de três partes', () => {
  it('as 17 chaves do backend, na mesma ordem, com rótulo em português', () => {
    expect([...PARTY_KEYS]).toEqual(BACKEND_PARTY_KEYS);
    for (const k of BACKEND_PARTY_KEYS) {
      expect(FIELD_LABELS[k], k).toBe(PARTY_FIELD_LABELS[k]);
      expect(fieldLabel(k), k).not.toMatch(/^[a-z]+[A-Z]/);
      expect(isKnownField(k), k).toBe(true);
    }
    expect(fieldLabel('ownerName')).toBe('Nome do proprietário');
    expect(fieldLabel('administratorName')).toBe('Nome da administradora');
    expect(fieldLabel('ownerAddress')).toBe('Endereço do proprietário');
  });

  it('a folha «Com exemplo» mostra um proprietário de verdade, nunca a chave crua', () => {
    expect(fieldExample('ownerName')).toBe('Paulo Souza');
    expect(fieldExample('operatorLabel')).toBe('ADMINISTRADORA');
    for (const k of BACKEND_PARTY_KEYS) expect(fieldExample(k), k).not.toContain('{{');
  });

  it('cláusula do texto-base com {{ownerName}} vira campo conhecido', () => {
    const segs = parseInline('LOCADOR: {{ownerName}}, {{ownerDocument}}');
    const fields = segs.filter((s) => s.kind === 'field').map((s) => (s.kind === 'field' ? s.field : ''));
    expect(fields).toEqual(['ownerName', 'ownerDocument']);
    expect(fields.every(isKnownField)).toBe(true);
  });

  it('o seletor de correção oferece só os 6 campos de partes do AI_SUGGESTIBLE do backend', () => {
    const party = FIELD_KEYS.filter((k) => BACKEND_PARTY_KEYS.includes(k));
    expect(party).toEqual([
      'ownerName', 'ownerDocument', 'ownerAddress', 'administratorName', 'administratorCnpj', 'administratorAddress',
    ]);
    for (const k of [...PARTY_STRUCTURAL_KEYS, 'ownerQualification', 'ownerSignature', 'ownerSignatureRule']) {
      expect(FIELD_KEYS, k).not.toContain(k);
    }
    expect(FIELD_KEYS).toContain('driverName');
  });

  it('usesPartyFields reconhece o texto de três partes', () => {
    expect(usesPartyFields('{{lessorRefStart}} entrega o carro')).toBe(true);
    expect(usesPartyFields('A LOCADORA {{companyName}} entrega o carro')).toBe(false);
  });
});

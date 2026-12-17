import { describe, expect, it } from 'vitest';

import { DRAFT_NOTICE, THREE_PARTY_DRAFT_NOTICE, draftNoticeOf } from './contract-base-notice';
import { ContractBase } from './contract-base.types';

const clause = (text: string) => ({ id: 'partes', title: 'Partes', description: '', fixed: true, defaultOn: true, text });

describe('draftNoticeOf', () => {
  it('texto revisado (draft false) ou sem base: sem selo', () => {
    expect(draftNoticeOf(null)).toBeNull();
    const base: ContractBase = { version: 'v2', draft: false, clauses: [clause('{{ownerName}}')] };
    expect(draftNoticeOf(base)).toBeNull();
  });

  it('minuta de três partes: «Minuta em revisão jurídica» com a explicação das partes', () => {
    const base: ContractBase = {
      version: 'v3',
      draft: true,
      clauses: [clause('{{lessorRefStart}}{{onBehalfOfLessor}} entrega o carro'), clause('Foro')],
    };
    const notice = draftNoticeOf(base);
    expect(notice).toBe(THREE_PARTY_DRAFT_NOTICE);
    expect(notice?.label).toBe('Minuta em revisão jurídica');
    expect(notice?.detail).toContain('três partes');
    expect(notice?.detail).toContain('ADMINISTRADORA');
  });

  it('rascunho sem campo de partes: o selo comum, sem explicação', () => {
    const base: ContractBase = { version: 'v9', draft: true, clauses: [clause('{{companyName}}')] };
    expect(draftNoticeOf(base)).toBe(DRAFT_NOTICE);
    expect(DRAFT_NOTICE.detail).toBeNull();
  });
});

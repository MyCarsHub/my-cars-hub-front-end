import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SessionService } from '../../../services/session.service';
import { CreateDraft, CreateDraftStore } from './create-draft';

const DRAFT: CreateDraft = { v: 1, form: { notes: 'oi' }, parts: [], selected: [], selectedFreq: 'WEEKLY' };
const KEY_A = 'rentalCreateDraft:user:empresa-a';

describe('CreateDraftStore: o rascunho é de quem abriu a tela', () => {
  let store: CreateDraftStore;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem('id', 'user');
    sessionStorage.setItem('selectedCompanyId', 'empresa-a');
    store = new CreateDraftStore(TestBed.inject(SessionService));
  });
  afterEach(() => sessionStorage.clear());

  it('grava e lê na mesma sessão', () => {
    store.write(DRAFT);
    expect(store.read()).toEqual(DRAFT);
  });

  it('valor do tipo errado não entra: o campo fica com o padrão e o resto volta', () => {
    const bad = {
      ...DRAFT,
      form: { notes: 5, caucaoReais: null, startDate: 20261224, automaticCharge: 'sim', billingFrequency: 'YEARLY', sumiu: 'x', periodRateReais: '600,00' },
      parts: [{ amount: null, due: 20261224 }, { amount: '50,00', due: '2026-12-24' }],
      periodParts: [{ amount: {}, offset: 'x' }],
      selected: [1, '2', null],
      selectedFreq: 7,
    };
    sessionStorage.setItem(KEY_A, JSON.stringify(bad));
    expect(store.read()).toEqual({
      v: 1,
      form: { periodRateReais: '600,00' },
      parts: [{ amount: '', due: '' }, { amount: '50,00', due: '2026-12-24' }],
      periodParts: [{ amount: '', offset: 0 }],
      selected: [1],
      selectedFreq: 'WEEKLY',
    });
  });

  it.each([{ parts: 'x' }, { parts: [null] }, { periodParts: 3 }, { selected: {} }])('lista estragada: o rascunho inteiro não vale (%j)', (broken) => {
    sessionStorage.setItem(KEY_A, JSON.stringify({ ...DRAFT, ...broken }));
    expect(store.read()).toBeNull();
  });

  it('depois da troca de empresa não grava nem para uma nem para a outra', () => {
    sessionStorage.setItem('selectedCompanyId', 'empresa-b');
    store.write(DRAFT);
    expect(sessionStorage.getItem(KEY_A)).toBeNull();
    expect(sessionStorage.getItem('rentalCreateDraft:user:empresa-b')).toBeNull();
  });

  it('depois de sair da conta o rascunho apagado não volta', () => {
    sessionStorage.clear();
    store.write(DRAFT);
    expect(sessionStorage.getItem(KEY_A)).toBeNull();
  });
});

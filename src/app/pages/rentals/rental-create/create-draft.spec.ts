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

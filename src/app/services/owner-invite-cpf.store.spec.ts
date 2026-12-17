import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { OwnerInviteCpfStore } from './owner-invite-cpf.store';

describe('OwnerInviteCpfStore', () => {
  it('entrega o CPF uma vez só e não grava em storage', () => {
    sessionStorage.clear();
    const store = TestBed.inject(OwnerInviteCpfStore);
    store.set('52998224725');
    expect(sessionStorage.length).toBe(0);
    expect(store.take()).toBe('52998224725');
    expect(store.take()).toBe('');
  });

  it('sem CPF guardado, take() é vazio', () => {
    expect(TestBed.inject(OwnerInviteCpfStore).take()).toBe('');
  });
});

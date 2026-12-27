import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { renderNext } from '../../../services/ui-next.testing';
import { SessionService } from '../../../services/session.service';
import { DockStore } from '../../core/dock/dock.store';
import { PageTop } from './page-top';

/** Quem entrou, como a sessão o conhece. */
const signedIn = (name: string | null, identity: { name?: string; email?: string } | null = null) => ({
  provide: SessionService,
  useValue: {
    getItem: (key: string) => (key === 'name' ? name : null),
    getToken: () => null,
    getIdentityFromToken: () => identity,
    getCompanyRoleFromToken: () => 'DRIVER',
  },
});

describe('PageTop: a inicial da conta', () => {
  it.each([
    ['Marina Exemplo', null, 'M'],
    [null, { name: 'bruno', email: 'x@example.com' }, 'B'],
    [null, { email: 'x@example.com' }, 'X'],
  ])('é a da pessoa: %s e %o dão %s', (name, identity, letter) => {
    const fixture = renderNext(PageTop, { title: 'Veículos' }, [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      signedIn(name, identity),
    ]);
    TestBed.inject(DockStore).head.set('place');
    fixture.detectChanges();
    const account = (fixture.nativeElement as HTMLElement).querySelector('[data-page-account]');
    expect(account?.textContent?.trim()).toBe(letter);
  });
});

describe('PageTop numa tela de preencher', () => {
  it('a seta do topo some quando o rodapé já cuida do voltar, e volta quando ele sai', () => {
    const fixture = renderNext(PageTop, { title: 'Novo veículo' }, [
      provideRouter([]),
      signedIn('Marina Exemplo'),
    ]);
    const store = TestBed.inject(DockStore);
    const arrow = () => (fixture.nativeElement as HTMLElement).querySelector('[data-page-back]');
    store.head.set('form');
    store.up.set('/veiculos');
    fixture.detectChanges();
    expect(arrow()).not.toBeNull();
    store.footerBack.set(true);
    fixture.detectChanges();
    expect(arrow()).toBeNull();
    store.footerBack.set(false);
    fixture.detectChanges();
    expect(arrow()).not.toBeNull();
  });
});

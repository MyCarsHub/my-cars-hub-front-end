import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { renderNext } from '../../../services/ui-next.testing';
import { SessionService } from '../../../services/session.service';
import { DockStore } from '../../core/dock/dock.store';
import { LayoutStore } from '../../core/layouts/layout.store';
import { PageTop } from './page-top';

describe('PageTop numa tela de preencher', () => {
  it('a seta do topo some quando o rodapé já cuida do voltar, e volta quando ele sai', () => {
    const fixture = renderNext(PageTop, { title: 'Novo veículo' }, [
      provideRouter([]),
      {
        provide: LayoutStore,
        useValue: {
          isMobileOpen: signal(false),
          selectedTenant: signal({ id: 'c1', initial: 'L' }),
        },
      },
      { provide: SessionService, useValue: { getCompanyRoleFromToken: () => 'OWNER' } },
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

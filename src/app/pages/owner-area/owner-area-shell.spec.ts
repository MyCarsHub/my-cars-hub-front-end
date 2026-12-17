import { Component, OnInit } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LayoutStore } from '../../components/core/layouts/layout.store';
import { OwnerAreaShell } from './owner-area-shell';

let loads = 0;

/** Stand-in for a tab: counts how many times it fetched (one `ngOnInit` = one fetch). */
@Component({ template: 'tab' })
class FakeTab implements OnInit {
  ngOnInit(): void {
    loads++;
  }
}

describe('OwnerAreaShell — troca entre duas empresas de proprietário', () => {
  beforeEach(() => {
    loads = 0;
    sessionStorage.clear();
    sessionStorage.setItem('selectedCompanyId', 'company-a');
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'proprietario', component: OwnerAreaShell, children: [{ path: '', component: FakeTab }] },
        ]),
      ],
    });
  });

  afterEach(() => sessionStorage.clear());

  it('mudou a empresa da sessão: a aba é recriada e busca de novo, na mesma URL', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    expect(loads).toBe(1);

    // O que `LayoutStore.commitTenant` faz ao trocar de A para B (ambas VEHICLE_OWNER).
    TestBed.inject(LayoutStore).currentCompanyId.set('company-b');
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(loads).toBe(2);
    expect(harness.routeNativeElement?.textContent).toContain('tab');
  });

  it('a mesma empresa não recria nada', async () => {
    const harness = await RouterTestingHarness.create('/proprietario');
    TestBed.inject(LayoutStore).currentCompanyId.set('company-a');
    harness.detectChanges();
    expect(loads).toBe(1);
  });
});

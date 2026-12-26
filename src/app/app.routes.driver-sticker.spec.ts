import { readFileSync } from 'node:fs';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { routes } from './app.routes';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

const TARGET = '/?utm_source=adesivo-driver';

/** O endereço está impresso no QR code dos adesivos: sem ele, quem lê cai em "não encontrada". */
describe('/driver, o endereço dos adesivos', () => {
  it('dentro do app leva para a página inicial com a origem do adesivo', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    const router = TestBed.inject(Router);
    const ends: string[] = [];
    router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) ends.push(e.urlAfterRedirects);
    });
    await router.navigateByUrl('/driver');
    expect(ends[0]).toBe(TARGET);
  });

  it('na Vercel o redirecionamento é temporário: o navegador não pode guardar o destino', () => {
    const { redirects } = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      redirects: { source: string; destination: string; permanent: boolean }[];
    };
    expect(redirects).toContainEqual({ source: '/driver', destination: TARGET, permanent: false });
  });

  it('o service worker deixa o endereço ir à rede', () => {
    const { navigationUrls } = JSON.parse(readFileSync('ngsw-config.json', 'utf8')) as {
      navigationUrls: string[];
    };
    expect(navigationUrls).toContain('!/driver');
  });
});

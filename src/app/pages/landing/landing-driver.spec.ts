import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { formatBrl } from '../../pipes/brl.pipe';
import { LP_CTA_KEY } from '../../utils/landing-click';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { DRIVER_OWNER_LANDING as content } from './content/driver-owner';
import { DRIVER_LANDING_OPEN } from './driver-landing-open';
import { LandingDriver } from './landing-driver';
import { DRIVER_PLAN, FINE_LOOKUP_PRICE_CENTS, FIRST_SUBSCRIPTION_COUPON } from './landing-plans';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

describe('página pública /motorista-dono', () => {
  let fixture: ComponentFixture<LandingDriver>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [LandingDriver], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(LandingDriver);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    fixture.destroy();
    sessionStorage.clear();
  });

  const text = () => squash(host.textContent);
  const all = <T extends Element>(selector: string) =>
    Array.from(host.querySelectorAll<T>(selector));
  const jsonLd = () =>
    Array.from(document.head.querySelectorAll('script[type="application/ld+json"]')).map(
      (script) => JSON.parse(script.textContent ?? '{}') as Record<string, unknown>,
    );

  it('segue a ordem do desenho, com um h1 só e sem a semana da locadora', () => {
    expect(all('h1, h2').map((h) => squash(h.textContent))).toEqual([
      'Saiba quanto sobrou antes de voltar pra casa.',
      'Ganhou 320, gastou 105, sobrou 215.',
      'Veja quanto falta para a meta.',
      'Uma busca de multa grátis por mês.',
      'Um preço só.',
      'Dúvidas',
      'Comece pelo dia de hoje.',
    ]);
    expect(host.querySelector('app-landing-week')).toBeNull();
    for (const { title, answer } of content.questions) {
      expect(text()).toContain(title);
      expect(text()).toContain(answer);
    }
  });

  it('o preço sai da fonte do plano, sem cupom e sem os planos da locadora', () => {
    const price = squash(host.querySelector('#planos .price')?.textContent);
    expect(price).toBe(`R$${formatPtBrMoney(DRIVER_PLAN.monthlyCents)}`);
    expect(text()).not.toContain(FIRST_SUBSCRIPTION_COUPON.code);
    expect(text()).not.toMatch(/cupom|Starter|Enterprise|14 dias/);
  });

  it('ao lado do preço, diz quanto custa a busca além da grátis', () => {
    expect(squash(host.querySelector('#planos')?.textContent)).toContain(
      squash(`Cada busca a mais custa até ${formatBrl(FINE_LOOKUP_PRICE_CENTS)}.`),
    );
  });

  it('a busca grátis vem do plano, e a página não promete a data de vencimento', () => {
    expect(text()).toContain('Vem no plano, com o valor e a data da multa.');
    expect(text()).not.toMatch(/vencimento/i);
    expect(text().toLowerCase()).not.toMatch(/direct ?data|infosimples/);
  });

  it('os três botões dizem "Criar conta", levam ao cadastro e contam de onde veio o clique', () => {
    const starts = all<HTMLAnchorElement>('app-landing-start a');
    expect(starts.map((a) => [a.dataset['cta'], squash(a.textContent)])).toEqual([
      ['hero', 'Criar conta'],
      ['planos', 'Criar conta'],
      ['final', 'Criar conta'],
    ]);
    for (const a of starts)
      expect(a.getAttribute('href')).toBe('/login?modo=cadastro&perfil=motorista');

    starts[1].addEventListener('click', (event) => event.preventDefault());
    starts[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(sessionStorage.getItem(LP_CTA_KEY)).toBe('lp-motorista-dono-planos');
  });

  it('os atalhos do topo apontam para seções que existem', () => {
    const links = all<HTMLAnchorElement>('header nav a[href*="#"]');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/motorista-dono#planos',
      '/motorista-dono#duvidas',
    ]);
    for (const link of links) expect(host.querySelector(link.hash)).not.toBeNull();
  });

  it('toda imagem tem texto e arquivo; só a foto e o primeiro celular carregam na frente', () => {
    const images = all<HTMLImageElement>('app-landing-image img');
    expect(images).toHaveLength(7);
    for (const image of images) {
      expect(image.alt).not.toBe('');
      const files = [
        image.getAttribute('src'),
        ...(image.getAttribute('srcset') ?? '').split(', '),
      ];
      for (const file of files) {
        const path = (file ?? '').split(' ')[0].slice(1);
        expect(existsSync(resolve(process.cwd(), 'public', path)), path).toBe(true);
      }
    }
    expect(images.map((image) => image.getAttribute('loading'))).toEqual([
      'eager',
      'eager',
      ...Array<string>(5).fill('lazy'),
    ]);
  });

  it('os dados para o Google só têm oferta com o plano à venda, e nunca a da locadora', () => {
    const app = jsonLd().find((block) => block['@type'] === 'SoftwareApplication');
    expect(app?.['url']).toMatch(/\/motorista-dono$/);
    const offers = app?.['offers'] as { price: string }[] | undefined;
    expect(offers?.map((offer) => offer.price)).toEqual(
      DRIVER_LANDING_OPEN ? [(DRIVER_PLAN.monthlyCents / 100).toFixed(2)] : undefined,
    );
    const faq = jsonLd().find((block) => block['@type'] === 'FAQPage');
    expect(faq?.['mainEntity']).toHaveLength(content.questions.length);

    fixture.destroy();
    expect(jsonLd()).toEqual([]);
  });

  it('o rodapé só cita a página quando a chave está ligada', () => {
    const link = host.querySelector('footer a[href="/motorista-dono"]');
    expect(link !== null).toBe(DRIVER_LANDING_OPEN);
  });
});

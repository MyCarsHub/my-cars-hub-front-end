import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { formatBrl } from '../../pipes/brl.pipe';
import { LP_CTA_KEY } from '../../utils/landing-click';
import { PLAN_CAPACITY } from '../../utils/plan-limits';
import { formatPtBrMoney } from '../../utils/ptbr-number';
import { MANAGEMENT_COMPANY_LANDING } from './content/management-company';
import { RENTAL_COMPANY_LANDING } from './content/rental-company';
import type { LandingContent } from './landing-content';
import { LandingPage } from './landing-page';
import { FINE_LOOKUP_PRICE_CENTS, FIRST_SUBSCRIPTION_COUPON, PLAN_PRICES } from './landing-plans';
import { faqPageJsonLd } from './landing-structured-data';

const PAGES: readonly LandingContent[] = [RENTAL_COMPANY_LANDING, MANAGEMENT_COMPANY_LANDING];

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

describe.each(PAGES)('página pública $path', (content) => {
  let fixture: ComponentFixture<LandingPage>;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [LandingPage], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(LandingPage);
    fixture.componentRef.setInput('content', content);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    fixture.destroy();
    sessionStorage.clear();
    localStorage.clear();
  });

  const text = () => squash(host.textContent);
  const all = <T extends Element>(selector: string) =>
    Array.from(host.querySelectorAll<T>(selector));
  const linkOf = (label: string) =>
    all<HTMLAnchorElement>('a').find((a) => squash(a.textContent).startsWith(label));

  it('tem um h1 só, e os títulos descem sem pular nível', () => {
    expect(all('h1').map((h) => squash(h.textContent))).toEqual([content.banner.title]);
    const levels = all('h1, h2, h3, h4').map((h) => Number(h.tagName[1]));
    levels.reduce((before, level) => {
      expect(level - before).toBeLessThanOrEqual(1);
      return level;
    });
  });

  it('mostra cada texto do conteúdo', () => {
    const shown = text();
    const texts = [
      content.banner.text,
      ...(content.week ?? []).flatMap((card) => [card.name, card.text]),
      ...content.blocks.flatMap((block) => [block.title, block.text]),
      ...content.questions.flatMap((question) => [question.title, question.answer]),
      content.closing,
    ];
    for (const expected of texts) expect(shown).toContain(squash(expected));
  });

  it('a semana tem um cartão por dia, na ordem', () => {
    expect(all('app-landing-week li > span').map((day) => squash(day.textContent))).toEqual([
      'Segunda',
      'Terça',
      'Quarta',
      'Quinta',
      'Sexta',
      'Domingo',
    ]);
  });

  it('cada plano mostra o preço e o limite da fonte, e a metade com o cupom', () => {
    const plans = [
      ['Starter', PLAN_CAPACITY.STARTER.vehicles, PLAN_PRICES.starterMonthly],
      ['Pro', PLAN_CAPACITY.PRO.vehicles, PLAN_PRICES.proMonthly],
      ['Scale', PLAN_CAPACITY.SCALE.vehicles, PLAN_PRICES.scaleMonthly],
    ] as const;
    const cards = all('#planos li').map((li) => squash(li.textContent));
    expect(cards).toHaveLength(plans.length + 1);
    plans.forEach(([name, vehicles, price], i) => {
      const cents = Math.round(price * 100);
      expect(cards[i]).toContain(`${name} até ${vehicles} carros`);
      expect(cards[i]).toContain(`R$${formatPtBrMoney(cents)}`);
      expect(cards[i]).toContain(`Com o cupom, ${squash(formatBrl(cents / 2))} no primeiro.`);
    });
    expect(cards[3]).toContain(`mais de ${PLAN_CAPACITY.SCALE.vehicles} carros`);
    expect(cards[3]).toContain('Sob consulta');
    expect(text()).toContain(
      `${PLAN_PRICES.trialDays} dias grátis, sem cartão, com até ${PLAN_CAPACITY.TRIAL.vehicles} carros.`,
    );
  });

  it('mostra o cupom com o código, o desconto e onde ele vale', () => {
    const coupon = squash(host.querySelector('.coupon')?.textContent);
    expect(coupon).toContain(FIRST_SUBSCRIPTION_COUPON.code);
    expect(coupon).toMatch(new RegExp(`^${FIRST_SUBSCRIPTION_COUPON.percentOff}% ?de desconto`));
    expect(coupon).toContain('No primeiro mês da sua primeira assinatura, nos planos mensais.');
  });

  it('os botões levam ao cadastro, ao login, ao WhatsApp e às páginas do rodapé', () => {
    const start = all<HTMLAnchorElement>('app-landing-start a');
    expect(start.map((a) => [a.getAttribute('data-cta'), a.getAttribute('href')])).toEqual([
      ['hero', '/login?modo=cadastro'],
      ['final', '/login?modo=cadastro'],
    ]);
    expect(squash(start[0].textContent)).toBe(`Testar ${PLAN_PRICES.trialDays} dias grátis`);
    expect(linkOf('Entrar')?.getAttribute('href')).toBe('/login');

    const sales = linkOf('Falar com a gente');
    expect(sales?.href).toContain(`https://wa.me/${environment.supportWhatsapp}?text=`);
    expect(sales?.rel).toContain('noopener');

    const footer = all<HTMLAnchorElement>('footer a').map((a) => a.getAttribute('href'));
    expect(footer).toEqual([
      '/termos-de-uso',
      '/politica-de-privacidade',
      '/blog',
      'mailto:mycarshubcompany@gmail.com',
    ]);
    expect(squash(host.querySelector('footer')?.textContent)).toContain('CNPJ 68.737.997/0001-09');
  });

  it('os atalhos do topo apontam para seções que existem', () => {
    const links = all<HTMLAnchorElement>('header nav a[href*="#"]');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      `${content.path}#planos`,
      `${content.path}#duvidas`,
    ]);
    for (const link of links) expect(host.querySelector(link.hash)).not.toBeNull();
  });

  it('toda imagem tem texto (ou é enfeite), tamanho e arquivo no projeto', () => {
    const images = all<HTMLImageElement>('app-landing-image img');
    expect(images.length).toBeGreaterThan(8);
    for (const image of images) {
      const hidden = image.closest('[aria-hidden="true"]') !== null;
      expect(image.getAttribute('alt') !== '' || hidden).toBe(true);
      expect(Number(image.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(image.getAttribute('height'))).toBeGreaterThan(0);
      const candidates = [
        image.getAttribute('src') ?? '',
        ...(image.getAttribute('srcset') ?? '').split(', '),
      ];
      for (const candidate of candidates) {
        const file = candidate.split(' ')[0];
        expect(file).toMatch(/\.webp$/);
        expect(existsSync(resolve(process.cwd(), 'public', file.slice(1))), file).toBe(true);
      }
    }
  });

  it('só as imagens do banner carregam na frente; o resto espera a rolagem', () => {
    for (const image of all<HTMLImageElement>('app-landing-image img')) {
      const inBanner = image.closest('app-landing-banner') !== null;
      expect(image.getAttribute('loading')).toBe(inBanner ? 'eager' : 'lazy');
    }
  });

  it('escreve no head as perguntas que a página mostra, e tira tudo ao sair', () => {
    const blocks = () =>
      Array.from(document.head.querySelectorAll('script[type="application/ld+json"]')).map(
        (script) => JSON.parse(script.textContent ?? '{}') as Record<string, unknown>,
      );
    const types = blocks().map((block) => block['@type']);
    expect(types).toContain('Organization');
    expect(types).toContain('SoftwareApplication');
    expect(types.includes('WebSite')).toBe(content.path === '/');
    const faq = blocks().find((block) => block['@type'] === 'FAQPage');
    const names = (faq?.['mainEntity'] as { name: string }[]).map((question) => question.name);
    expect(names).toEqual(all('#duvidas h3').map((h) => squash(h.textContent)));

    fixture.destroy();
    expect(blocks()).toEqual([]);
  });

  it('guarda de qual botão veio a visita ao login', () => {
    const start = host.querySelector<HTMLAnchorElement>('app-landing-start a');
    start?.addEventListener('click', (event) => event.preventDefault());
    start
      ?.querySelector('svg')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(sessionStorage.getItem(LP_CTA_KEY)).toBe(`lp-${content.slug}-hero`);
  });

  it('não tem script inline (a CSP de produção o recusa) nem o nome de quem fornece as multas', () => {
    expect(host.innerHTML).not.toMatch(/<script|\son[a-z]+=/);
    expect(text().toLowerCase()).not.toMatch(/direct ?data|infosimples/);
  });
});

it('a busca de multas é "até" o preço da fonte, na página e nos dados para o Google', () => {
  const answer = RENTAL_COMPANY_LANDING.questions.find((q) => q.title.includes('multas'))?.answer;
  const price = `Até ${formatBrl(FINE_LOOKUP_PRICE_CENTS)} por veículo`;
  expect(answer?.startsWith(price)).toBe(true);
  expect(JSON.stringify(faqPageJsonLd(RENTAL_COMPANY_LANDING.questions, '/'))).toContain(price);
});

it('promete 18 fotos por carro (moto tem menos), em todo lugar que fala do número', () => {
  for (const page of PAGES) {
    const promises = JSON.stringify(page).match(/18 fotos[^"]*/g) ?? [];
    expect(promises.length, page.path).toBeGreaterThan(0);
    for (const promise of promises) expect(promise).toMatch(/^18 fotos por carro/);
  }
});

it('a taxa é de cada dono, como no cadastro do proprietário', () => {
  const titles = MANAGEMENT_COMPANY_LANDING.blocks.map((block) => block.title);
  expect(titles).toContain('Cada dono com a sua taxa.');
});

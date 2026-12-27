import { describe, expect, it } from 'vitest';

import { RENTAL_COMPANY_LANDING } from './content/rental-company';
import { DRIVER_PLAN, PLAN_PRICES } from './landing-plans';
import {
  driverApplicationJsonLd,
  faqPageJsonLd,
  organizationJsonLd,
  organizationRef,
  softwareApplicationJsonLd,
  webSiteJsonLd,
} from './landing-structured-data';

type Node = Record<string, unknown>;

interface Offer {
  readonly name: string;
  readonly '@type': string;
  readonly price: string;
  readonly priceCurrency: string;
}

/** The single place prices are published: `SoftwareApplication.offers`. */
function offers(): readonly Offer[] {
  return (softwareApplicationJsonLd() as { offers: readonly Offer[] }).offers;
}

/** What the page really shows is compared in `landing-page.spec.ts`. */
describe('landing structured data', () => {
  it('emits Organization with an absolute url and logo', () => {
    const org = organizationJsonLd() as Node;

    expect(org['@type']).toBe('Organization');
    expect(org['url']).toBe('https://www.mycarshub.app.br/');
    expect(String(org['logo'])).toMatch(/^https:\/\/www\.mycarshub\.app\.br\//);
  });

  it('emits SoftwareApplication that points back at the Organization node', () => {
    const app = softwareApplicationJsonLd() as Node;

    expect(app['@type']).toBe('SoftwareApplication');
    expect(app['publisher']).toEqual({ '@id': 'https://www.mycarshub.app.br/#organization' });
  });

  /**
   * A sitelinks searchbox is earned by HAVING search. `/blog` filters by category in
   * component state and there is no `?q=` route anywhere, so a `SearchAction` would
   * publish a URL template that resolves to the 404 page.
   */
  it('names the site, points back at the Organization, and claims no search', () => {
    const site = webSiteJsonLd() as Node;

    expect(site['@type']).toBe('WebSite');
    expect(site['@id']).toBe('https://www.mycarshub.app.br/#website');
    expect(site['name']).toBe('MyCarsHub');
    expect(site['publisher']).toEqual({ '@id': 'https://www.mycarshub.app.br/#organization' });
    expect(site['potentialAction']).toBeUndefined();
  });

  /** Pages that do not emit the full Organization still need a resolvable publisher. */
  it('exposes an Organization reference that reuses the canonical @id', () => {
    const ref = organizationRef() as Node;
    const org = organizationJsonLd() as Node;

    expect(ref['@type']).toBe('Organization');
    expect(ref['@id']).toBe(org['@id']);
    expect(ref['name']).toBe(org['name']);
    // Um nó de referência não pode declarar `@context`: ele é sempre embutido em outro.
    expect(ref['@context']).toBeUndefined();
  });

  it('omits what no page can back: ratings, reviews and a support phone', () => {
    for (const node of [softwareApplicationJsonLd() as Node, organizationJsonLd() as Node]) {
      for (const field of ['aggregateRating', 'review', 'contactPoint', 'telephone']) {
        expect(node[field]).toBeUndefined();
      }
    }
  });

  it('describes only what both pages show', () => {
    const description = String((softwareApplicationJsonLd() as Node)['description']);
    expect(description).toMatch(/cobranças, contratos, multas e vistorias/);
    expect(description).not.toMatch(/manutenç|relatório|cadastro/);
  });

  /** The pages only show monthly prices, so a yearly offer would advertise what is not there. */
  it('offers the trial and the monthly price of each plan on sale, in BRL', () => {
    expect(offers().map((offer) => offer.price)).toEqual(
      [
        PLAN_PRICES.trialMonthly,
        PLAN_PRICES.starterMonthly,
        PLAN_PRICES.proMonthly,
        PLAN_PRICES.scaleMonthly,
      ].map((price) => price.toFixed(2)),
    );
    expect(offers().map((offer) => offer.name)).toEqual([
      'Teste de 14 dias, até 3 carros',
      'Starter, até 15 carros',
      'Pro, até 25 carros',
      'Scale, até 90 carros',
    ]);
    for (const offer of offers()) {
      expect(offer['@type']).toBe('Offer');
      expect(offer.priceCurrency).toBe('BRL');
    }
  });

  it('only offers the driver plan once it is on sale', () => {
    expect((driverApplicationJsonLd(false) as Node)['offers']).toBeUndefined();
    const [offer] = (driverApplicationJsonLd(true) as { offers: Offer[] }).offers;
    expect(offer.price).toBe((DRIVER_PLAN.monthlyCents / 100).toFixed(2));
  });

  /**
   * Standalone `Product` nodes used to repeat the same plans. Two schema.org nodes describing one
   * product is a duplicate entity — this asserts nothing brings the duplicates back.
   */
  it('publishes prices ONLY through SoftwareApplication.offers', async () => {
    const module = (await import('./landing-structured-data')) as Record<string, unknown>;

    expect(module['pricingJsonLd']).toBeUndefined();
  });

  it('emits one Question per entry, with an id of its own for each page', () => {
    const questions = RENTAL_COMPANY_LANDING.questions;
    const node = faqPageJsonLd(questions, '/outra') as Node;

    expect(node['@type']).toBe('FAQPage');
    expect(node['@id']).toBe('https://www.mycarshub.app.br/outra#faq');
    expect(node['mainEntity']).toEqual(
      questions.map((question) => ({
        '@type': 'Question',
        name: question.title,
        acceptedAnswer: { '@type': 'Answer', text: question.answer },
      })),
    );
  });
});

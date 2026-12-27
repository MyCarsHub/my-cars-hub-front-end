import { SITE_ORIGIN } from '../../services/seo.service';
import { PLAN_CAPACITY, type PlanCapacity } from '../../utils/plan-limits';
import { DRIVER_LANDING_PATH } from './driver-landing-open';
import type { LandingQuestion } from './landing-content';
import { DRIVER_PLAN, PLAN_PRICES } from './landing-plans';

/**
 * schema.org blocks for the public pages (`/`, `/administradora` and `/motorista-dono`).
 *
 * RULE: every field here must be verifiable against something the page really shows.
 * Fields with no trustworthy source are OMITTED, never guessed — notably
 * `aggregateRating`/`review` (no page carries a customer testimonial), `sku`/`gtin` (plans
 * have no such identifiers), the yearly prices (the pages only show the monthly ones) and
 * `contactPoint`.
 */

export const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;
const SOFTWARE_ID = `${SITE_ORIGIN}/#software`;
const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
const PRICING_URL = `${SITE_ORIGIN}/#planos`;

const SOFTWARE_DESCRIPTION =
  'Sistema para locadora de veículos que aluga carros para motoristas de aplicativo: ' +
  'cobranças, contratos, multas e vistorias com fotos.';

export function organizationJsonLd(): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'MyCarsHub',
    url: `${SITE_ORIGIN}/`,
    logo: `${SITE_ORIGIN}/icons/icon-512.png`,
    image: `${SITE_ORIGIN}/png/og-image.png?v=3`,
    description: SOFTWARE_DESCRIPTION,
  };
}

/**
 * `WebSite` — the node that names the site as a whole, so Google can attach the brand to
 * the domain instead of inferring it per page. Emitted from the home page, the only URL
 * whose `@id` the rest of the graph points at.
 *
 * NO `potentialAction`/`SearchAction`: the site has no search URL to declare. `/blog`
 * filters by category through component state, not a query parameter, and there is no
 * `?q=` endpoint anywhere. Declaring one would advertise a URL template that 404s — the
 * sitelinks searchbox is earned by having search, not by claiming it.
 */
export function webSiteJsonLd(): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'MyCarsHub',
    url: `${SITE_ORIGIN}/`,
    inLanguage: 'pt-BR',
    description: SOFTWARE_DESCRIPTION,
    publisher: { '@id': ORGANIZATION_ID },
  };
}

/**
 * The Organization as a REFERENCEABLE node for pages that do not emit the full block.
 *
 * `/blog/:slug` needs a `publisher` (and an `author`, see `blog-structured-data.ts`), but
 * the full `organizationJsonLd()` lives only on the landing. Repeating the id plus the
 * two fields Google actually reads keeps the blog block self-contained without creating a
 * second, contradictory Organization entity.
 */
export function organizationRef(): unknown {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: 'MyCarsHub',
    url: `${SITE_ORIGIN}/`,
    logo: `${SITE_ORIGIN}/icons/icon-512.png`,
  };
}

export function softwareApplicationJsonLd(): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': SOFTWARE_ID,
    name: 'MyCarsHub',
    url: `${SITE_ORIGIN}/`,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Sistema para locadora de veículos',
    operatingSystem: 'Web',
    inLanguage: 'pt-BR',
    description: SOFTWARE_DESCRIPTION,
    publisher: { '@id': ORGANIZATION_ID },
    offers: planOffers(),
  };
}

/**
 * O mesmo sistema visto pela página do motorista com carro próprio: outro público e um preço só, o
 * que aquela página mostra. Tem `@id` próprio para não misturar com as ofertas da locadora.
 * Fechada, sai sem oferta: `InStock` diria ao Google que o plano está à venda.
 */
export function driverApplicationJsonLd(open: boolean): unknown {
  const page = `${SITE_ORIGIN}${DRIVER_LANDING_PATH}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${page}#software`,
    name: 'MyCarsHub',
    url: page,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    inLanguage: 'pt-BR',
    description:
      'Para o motorista de aplicativo com carro próprio anotar ganhos e custos e ver quanto sobrou.',
    publisher: { '@id': ORGANIZATION_ID },
    ...(open && {
      offers: [offer('Motorista', DRIVER_PLAN.monthlyCents / 100, true, `${page}#planos`)],
    }),
  };
}

/**
 * `FAQPage` para a seção de dúvidas de uma página pública.
 *
 * Recebe a MESMA lista que a página renderiza (`LandingContent.questions`) — a política do
 * Google exige que todo par pergunta/resposta marcado esteja visível na página.
 */
export function faqPageJsonLd(questions: readonly LandingQuestion[], path: string): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${SITE_ORIGIN}${path}#faq`,
    inLanguage: 'pt-BR',
    isPartOf: { '@id': SOFTWARE_ID },
    mainEntity: questions.map((question) => ({
      '@type': 'Question',
      name: question.title,
      acceptedAnswer: { '@type': 'Answer', text: question.answer },
    })),
  };
}

/** All offers share currency, seller and availability; the trial has no billing period. */
function offer(name: string, price: number, monthly = false, url = PRICING_URL): unknown {
  return {
    '@type': 'Offer',
    name,
    price: price.toFixed(2),
    priceCurrency: 'BRL',
    availability: 'https://schema.org/InStock',
    url,
    seller: { '@id': ORGANIZATION_ID },
    ...(monthly
      ? {
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            price: price.toFixed(2),
            priceCurrency: 'BRL',
            billingDuration: 1,
            billingIncrement: 1,
            unitCode: 'MON',
          },
        }
      : {}),
  };
}

/**
 * Every price the pricing section (`/#planos`) advertises, as the `offers` of the single
 * `SoftwareApplication` node.
 *
 * This is the ONLY place prices are emitted. Standalone `Product` nodes used to duplicate
 * the same offers with no `image` and a bare `@id` brand — for software the canonical
 * shape is `SoftwareApplication.offers`, and two nodes describing the same thing is a
 * duplicate-entity problem, not extra coverage.
 */
function planOffers(): unknown[] {
  return [
    offer(
      `Teste de ${PLAN_PRICES.trialDays} dias, ${upTo(PLAN_CAPACITY.TRIAL)}`,
      PLAN_PRICES.trialMonthly,
    ),
    offer(`Starter, ${upTo(PLAN_CAPACITY.STARTER)}`, PLAN_PRICES.starterMonthly, true),
    offer(`Pro, ${upTo(PLAN_CAPACITY.PRO)}`, PLAN_PRICES.proMonthly, true),
    offer(`Scale, ${upTo(PLAN_CAPACITY.SCALE)}`, PLAN_PRICES.scaleMonthly, true),
  ];
}

/** Without the plan name and its size, a reader of the block sees four loose prices. */
function upTo({ vehicles }: PlanCapacity): string {
  return `até ${vehicles} carros`;
}

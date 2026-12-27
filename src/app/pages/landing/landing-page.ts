import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
} from '@angular/core';

import { SeoService } from '../../services/seo.service';
import { ctaLabel, recordCta } from '../../utils/landing-click';
import { RENTAL_START } from './content/shared';
import { DRIVER_LANDING_OPEN, DRIVER_LANDING_PATH } from './driver-landing-open';
import type { LandingContent } from './landing-content';
import {
  driverApplicationJsonLd,
  faqPageJsonLd,
  organizationJsonLd,
  softwareApplicationJsonLd,
  webSiteJsonLd,
} from './landing-structured-data';
import { LandingBanner } from './sections/landing-banner';
import { LandingBlocks } from './sections/landing-blocks';
import { LandingClosing } from './sections/landing-closing';
import { LandingEnd } from './sections/landing-end';
import { LandingHeader } from './sections/landing-header';
import { LandingPricing } from './sections/landing-pricing';
import { LandingQuestions } from './sections/landing-questions';
import { LandingSinglePrice } from './sections/landing-single-price';
import { LandingWeek } from './sections/landing-week';

const JSON_LD_IDS = ['organization', 'website', 'software-application', 'faq'] as const;

/** Uma página pública de venda: as mesmas seções, com o conteúdo de `content/*.ts`. */
@Component({
  selector: 'app-landing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LandingBanner,
    LandingBlocks,
    LandingClosing,
    LandingEnd,
    LandingHeader,
    LandingPricing,
    LandingQuestions,
    LandingSinglePrice,
    LandingWeek,
  ],
  host: { '(click)': 'rememberClick($event)' },
  template: `
    <div class="lp">
      <app-landing-header [path]="content().path" />
      <main>
        <app-landing-banner [banner]="content().banner" [start]="start()" />
        @if (content().week; as week) {
          <app-landing-week [week]="week" />
        }
        <app-landing-blocks [blocks]="content().blocks" />
        @if (content().singlePrice; as price) {
          <app-landing-single-price [price]="price" [start]="start()" />
        } @else {
          <app-landing-pricing />
        }
        <app-landing-questions [questions]="content().questions" />
        <app-landing-closing [title]="content().closing" [start]="start()" />
      </main>
      <app-landing-end />
    </div>
  `,
  styleUrl: './landing-page.css',
})
export class LandingPage implements OnInit, OnDestroy {
  private readonly seo = inject(SeoService);
  private readonly document = inject(DOCUMENT);

  readonly content = input.required<LandingContent>();

  protected readonly start = computed(() => this.content().start ?? RENTAL_START);

  /** Antes do primeiro desenho, para o prerender já escrever os blocos no `<head>`. */
  ngOnInit(): void {
    const { path, questions } = this.content();
    this.seo.setJsonLd('organization', organizationJsonLd());
    if (path === '/') this.seo.setJsonLd('website', webSiteJsonLd());
    this.seo.setJsonLd(
      'software-application',
      path === DRIVER_LANDING_PATH
        ? driverApplicationJsonLd(DRIVER_LANDING_OPEN)
        : softwareApplicationJsonLd(),
    );
    this.seo.setJsonLd('faq', faqPageJsonLd(questions, path));
  }

  ngOnDestroy(): void {
    for (const id of JSON_LD_IDS) this.seo.removeJsonLd(id);
  }

  /** De qual botão veio a visita ao login. Ver `utils/landing-click.ts`. */
  protected rememberClick(event: Event): void {
    recordCta(this.content().slug, ctaLabel(event.target), this.session());
  }

  private session(): Storage | null {
    try {
      return this.document.defaultView?.sessionStorage ?? null;
    } catch {
      return null;
    }
  }
}

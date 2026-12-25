import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  afterNextRender,
  inject,
  input,
} from '@angular/core';

import { SeoService } from '../../services/seo.service';
import { ctaLabel, forgetRetiredVariant, recordCta } from '../../utils/landing-click';
import type { LandingContent } from './landing-content';
import {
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
    LandingWeek,
  ],
  host: { '(click)': 'rememberClick($event)' },
  template: `
    <div class="lp">
      <app-landing-header [path]="content().path" />
      <main>
        <app-landing-banner [banner]="content().banner" />
        <app-landing-week [week]="content().week" />
        <app-landing-blocks [blocks]="content().blocks" />
        <app-landing-pricing />
        <app-landing-questions [questions]="content().questions" />
        <app-landing-closing [title]="content().closing" />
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

  constructor() {
    afterNextRender(() => forgetRetiredVariant(this.storage('localStorage')));
  }

  /** Antes do primeiro desenho, para o prerender já escrever os blocos no `<head>`. */
  ngOnInit(): void {
    const { path, questions } = this.content();
    this.seo.setJsonLd('organization', organizationJsonLd());
    if (path === '/') this.seo.setJsonLd('website', webSiteJsonLd());
    this.seo.setJsonLd('software-application', softwareApplicationJsonLd());
    this.seo.setJsonLd('faq', faqPageJsonLd(questions, path));
  }

  ngOnDestroy(): void {
    for (const id of JSON_LD_IDS) this.seo.removeJsonLd(id);
  }

  /** De qual botão veio a visita ao login. Ver `utils/landing-click.ts`. */
  protected rememberClick(event: Event): void {
    recordCta(this.content().slug, ctaLabel(event.target), this.storage('sessionStorage'));
  }

  private storage(kind: 'localStorage' | 'sessionStorage'): Storage | null {
    try {
      return this.document.defaultView?.[kind] ?? null;
    } catch {
      return null;
    }
  }
}

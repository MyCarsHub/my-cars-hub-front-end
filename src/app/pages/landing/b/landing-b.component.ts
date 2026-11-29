import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { DOCUMENT, NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LandingFaqComponent } from '../components/landing-faq/landing-faq.component';
import { LandingFooterComponent } from '../components/landing-footer/landing-footer.component';
import { COMMUNITY_WHATSAPP_URL } from '../landing-community';
import { readVariant } from '../ab/lp-variant';
import { DOTS_COLS, DOTS_DATA, DOTS_ROWS } from './dots-data';
import { startDotsHero } from './dots-hero';
import { LandingPainsComponent } from './landing-pains.component';
import { LandingWeekComponent } from './landing-week.component';
import { LandingInspectionComponent } from './landing-inspection.component';
import { LandingPlansBComponent } from './landing-plans-b.component';

/**
 * Versão B da landing, no teste A/B de 27/11 (ver `pages/landing/ab/lp-variant.ts`).
 *
 * Fica no HTML de todo visitante, escondida por CSS para quem caiu na A. Por isso a
 * animação da abertura só começa quando a versão sorteada é a B e o canvas está visível,
 * e as imagens são preguiçosas (imagem em `display: none` não baixa).
 */
@Component({
  selector: 'app-landing-b',
  imports: [
    NgOptimizedImage,
    RouterLink,
    LandingFaqComponent,
    LandingFooterComponent,
    LandingPainsComponent,
    LandingWeekComponent,
    LandingInspectionComponent,
    LandingPlansBComponent,
  ],
  templateUrl: './landing-b.component.html',
  styleUrl: './landing-b.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingBComponent {
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('dotsCanvas');

  protected readonly communityUrl = COMMUNITY_WHATSAPP_URL;

  constructor() {
    let stop: (() => void) | null = null;
    inject(DestroyRef).onDestroy(() => stop?.());

    afterNextRender(() => {
      const win = this.document.defaultView;
      const el = this.canvas()?.nativeElement;
      if (!win || !el || readVariant(this.document) !== 'b') return;
      if (el.getClientRects().length === 0) return;
      stop = startDotsHero(el, DOTS_DATA, DOTS_COLS, DOTS_ROWS, win);
    });
  }
}

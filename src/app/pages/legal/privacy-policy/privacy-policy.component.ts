import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  Renderer2,
  effect,
  inject,
} from '@angular/core';
import { LegalNavComponent } from '../legal-nav/legal-nav.component';
import { PublicFooter } from '../../../components/public-footer/public-footer';
import { HTML_LANG, LegalLang, legalLangSync } from '../legal-lang';
import { CompanyAccessPrivacy } from './company-access-privacy';
import { DriverCarPrivacy } from './driver-car-privacy';
import { SeoService } from '../../../services/seo.service';
import { BREADCRUMB_JSONLD_ID, breadcrumbListJsonLd } from '../../../services/structured-data';
import { ConsentService } from '../../../services/consent.service';

@Component({
  selector: 'app-privacy-policy',
  imports: [LegalNavComponent, PublicFooter, CompanyAccessPrivacy, DriverCarPrivacy],
  templateUrl: './privacy-policy.component.html',
  styleUrls: ['../legal.styles.css', './privacy-policy.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Esta rota é PRERENDERIZADA e o prerender roda sem query string, então o HTML estático
  // contém só o ramo português do `@if (lang() === 'pt')` — que é o corpo INTEIRO da
  // página. Em `/politica-de-privacidade?lang=en` a hidratação teria de trocar esse bloco
  // e falharia (erro no Sentry + flash de PT antes do EN). `ngSkipHydration` faz o Angular
  // descartar e re-renderizar a subárvore no cliente: o crawler continua recebendo o HTML
  // PT completo (o valor do prerender) e o visitante EN recebe o conteúdo certo sem erro.
  host: { ngSkipHydration: 'true' },
})
export class PrivacyPolicyComponent implements OnDestroy {
  private readonly consent = inject(ConsentService);

  /**
   * Torna verdadeira a frase "voce pode mudar de ideia" que esta secao publica.
   * Sem um caminho real de revogacao, o documento voltaria a prometer algo que o
   * produto nao faz — que e exatamente o defeito que esta revisao veio corrigir.
   */
  protected revokeAnalyticsConsent(): void {
    this.consent.revoke();
  }

  private readonly renderer = inject(Renderer2);
  private readonly document = inject(DOCUMENT);
  private readonly langSync = legalLangSync();
  private readonly seo = inject(SeoService);

  /** Driven by `?lang` — `pt` when the param is absent. */
  protected readonly lang = this.langSync.lang;
  protected readonly lastUpdated = '2026-12-26';

  constructor() {
    effect(() => this.applyHtmlLang(this.lang()));
    // No construtor para o bloco já estar no <head> quando o prerender serializa o
    // documento. A trilha usa o canonical PT — `?lang=en` não cria uma URL nova.
    this.seo.setJsonLd(
      BREADCRUMB_JSONLD_ID,
      breadcrumbListJsonLd([
        { name: 'Início', path: '/' },
        { name: 'Política de Privacidade', path: '/politica-de-privacidade' },
      ]),
    );
  }

  ngOnDestroy(): void {
    // Restaura o padrão do site (`pt-BR`, ver `src/index.html`) ao sair da página.
    this.applyHtmlLang('pt');
    this.seo.removeJsonLd(BREADCRUMB_JSONLD_ID);
  }

  protected setLang(next: LegalLang): void {
    this.langSync.setLang(next);
  }

  private applyHtmlLang(lang: LegalLang): void {
    this.renderer.setAttribute(this.document.documentElement, 'lang', HTML_LANG[lang]);
  }
}

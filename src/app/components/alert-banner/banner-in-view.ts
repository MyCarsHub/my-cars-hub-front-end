import { Directive, ElementRef, afterRenderEffect, booleanAttribute, inject, input } from '@angular/core';

/**
 * O aviso de falha que é a única mensagem do erro (pedido com `ownedErrors()`) rola até ficar à
 * vista: numa folha comprida ele nasce embaixo do rodapé, e a pessoa repetiria o envio sem ler.
 *
 *   <app-alert-banner appInView variant="error" [message]="message" />
 */
@Directive({ selector: 'app-alert-banner[appInView]' })
export class BannerInView {
  /** `[appInView]="lost()"`: só rola quando for verdadeiro. */
  readonly appInView = input(true, { transform: booleanAttribute });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect(() => {
      // O jsdom não tem `scrollIntoView`.
      if (this.appInView()) host.scrollIntoView?.({ block: 'center' });
    });
  }
}

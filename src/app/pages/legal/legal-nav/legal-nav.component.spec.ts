import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { LegalNavComponent } from './legal-nav.component';

/** A política de segurança do site barra script no HTML: um `onmouseover` ali vira erro no console. */
describe('LegalNavComponent', () => {
  const render = (): HTMLElement => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(LegalNavComponent);
    fixture.componentRef.setInput('pageTitlePt', 'Termos de Uso');
    fixture.componentRef.setInput('pageTitleEn', 'Terms of Use');
    fixture.componentRef.setInput('lang', 'pt');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('nenhum elemento traz script no próprio HTML', () => {
    const inline = [...render().querySelectorAll('*')].flatMap((el) =>
      el.getAttributeNames().filter((name) => name.startsWith('on')),
    );
    expect(inline).toEqual([]);
  });

  it('o degradê de "Entrar" anda no hover pelo CSS', () => {
    const link = render().querySelector('a[href="/login"]');
    expect(link?.classList.contains('hover:bg-[position:100%_50%]!')).toBe(true);
  });
});

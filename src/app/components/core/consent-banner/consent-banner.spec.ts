import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConsentBanner } from './consent-banner';
import { ConsentService } from '../../../services/consent.service';
import { LayoutStore } from '../layouts/layout.store';

describe('ConsentBanner', () => {
  let fixture: ComponentFixture<ConsentBanner>;
  let tell: ReturnType<typeof vi.fn>;

  function render(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ConsentBanner],
      providers: [provideRouter([]), { provide: PLATFORM_ID, useValue: 'browser' }, ConsentService],
    });
    fixture = TestBed.createComponent(ConsentBanner);
    fixture.detectChanges();
  }

  function el(selector: string): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(selector);
  }

  function text(): string {
    return ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  beforeEach(() => {
    localStorage.clear();
    document.body.classList.remove('has-consent-banner');
    tell = vi.fn();
    (window as unknown as { setAnalyticsConsent: unknown }).setAnalyticsConsent = tell;
  });

  afterEach(() => {
    fixture?.destroy();
    document.documentElement.style.removeProperty('--consent-banner-h');
    localStorage.clear();
    document.body.classList.remove('has-consent-banner');
    delete (window as unknown as { setAnalyticsConsent?: unknown }).setAnalyticsConsent;
  });

  it('aparece enquanto ninguem decidiu', () => {
    render();

    expect(el('[data-consent-banner]')).not.toBeNull();
  });

  /** O minimo honesto: ferramenta, finalidade, cookie, e o caminho para o detalhe. */
  it('diz o que coleta, para que, e aponta para a politica', () => {
    render();

    expect(text()).toContain('Google Analytics');
    expect(text()).toContain('cookie');
    expect(text()).toContain('Só liga se você aceitar');
    expect(el('a[href="/politica-de-privacidade"]')?.textContent?.trim()).toBe('Política de privacidade');
  });

  it('aceitar fecha o banner e concede', () => {
    render();

    (el('[data-consent-accept]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el('[data-consent-banner]')).toBeNull();
    expect(tell).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('recusar fecha o banner e mantem negado', () => {
    render();

    (el('[data-consent-reject]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el('[data-consent-banner]')).toBeNull();
    expect(tell).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('quem ja decidiu nao ve o banner de novo', () => {
    localStorage.setItem('analyticsConsent', 'denied');

    render();

    expect(el('[data-consent-banner]')).toBeNull();
  });

  /**
   * Ele e `fixed` no rodape: sem reservar altura, cobriria o fim do documento no
   * telefone — inclusive o rodape, onde mora o link da politica que o proprio
   * banner manda ler. Ja perdemos um node para um `fixed` cobrindo preco (FIX-0295).
   */
  it('reserva espaco no body enquanto esta na tela, e devolve ao sair', () => {
    render();
    expect(document.body.classList.contains('has-consent-banner')).toBe(true);

    (el('[data-consent-accept]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(document.body.classList.contains('has-consent-banner')).toBe(false);
  });

  /**
   * O banner ficava acima do drawer do celular (z-50) e cobria o rodape dele —
   * Suporte e Perfil ficavam sem toque ate a pessoa decidir os cookies. Com o drawer
   * aberto ele sai da tela SEM registrar decisao nenhuma, e volta quando o drawer fecha.
   */
  it('some enquanto o drawer do celular esta aberto, sem decidir nada, e volta ao fechar', () => {
    render();
    const layout = TestBed.inject(LayoutStore);
    layout.setMobile(true);
    layout.openMobile();
    fixture.detectChanges();

    expect(el('[data-consent-banner]')).toBeNull();
    expect(localStorage.getItem('analyticsConsent')).toBeNull();
    expect(tell).not.toHaveBeenCalled();

    layout.closeMobile();
    fixture.detectChanges();
    expect(el('[data-consent-banner]')).not.toBeNull();
  });

  /**
   * Dentro do shell autenticado o body não rola: o respiro do body não protege nada. O
   * banner publica a própria altura em `--consent-banner-h` (o shell e a sidebar a
   * descontam) e fica ABAIXO de diálogos e sheets (z-40/z-50) — com z-[90] ele cobria o
   * "Copiar código Pix" do sheet de pagamento no celular.
   */
  it('publica a altura em --consent-banner-h enquanto aparece, e limpa ao sair', () => {
    render();
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--consent-banner-h')).toMatch(/^\d+(\.\d+)?px$/);

    (el('[data-consent-reject]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.style.getPropertyValue('--consent-banner-h')).toBe('');
  });

  /** O cartão flutua: o que se reserva é a caixa de fora, que tem as margens dele. */
  it('reserva a altura da caixa inteira, com as margens do cartao', () => {
    const measure = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return { height: this.hasAttribute('data-consent-banner') ? 247.4 : 223.4 } as DOMRect;
      });
    render();
    measure.mockRestore();

    const box = el('[data-consent-banner]')!;
    expect(document.documentElement.style.getPropertyValue('--consent-banner-h')).toBe('248px');
    expect(box.classList).toContain('p-3');
    expect(box.querySelector('[data-consent-card]')).not.toBeNull();
    // As margens são transparentes ao toque: só o cartão recebe.
    expect(box.classList).toContain('pointer-events-none');
    expect(el('[data-consent-card]')!.classList).toContain('pointer-events-auto');
  });

  it('fica acima da barra de baixo do app e ao lado do menu do computador', () => {
    render();
    const box = el('[data-consent-banner]')!;
    expect(box.className).toContain('bottom-[calc(var(--dock-h,');
    expect(box.className).toContain('lg:in-[.app-shell-active]:left-(--sidebar-w)');
    const layout = TestBed.inject(LayoutStore);
    expect(box.style.getPropertyValue('--sidebar-w')).toBe(layout.sidebarWidth());
    layout.isCollapsed.set(true);
    fixture.detectChanges();
    expect(box.style.getPropertyValue('--sidebar-w')).toBe(layout.sidebarWidth());
  });

  it('e escuro em toda pagina e nao rouba o foco', () => {
    const before = document.activeElement;
    render();
    expect(el('[data-consent-banner]')!.classList).toContain('dark');
    expect(document.activeElement).toBe(before);
  });

  describe('com movimento', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(prefers-reduced-motion: no-preference)',
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
    });
    afterEach(() => {
      // Before the real timers come back: a spy left on the fake clock leaks into the next spec file.
      vi.restoreAllMocks();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('grava a escolha e devolve o espaco na hora; o cartao sai depois, sem aceitar toque', () => {
      render();
      (el('[data-consent-reject]') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(tell).toHaveBeenCalledExactlyOnceWith(false);
      expect(document.body.classList.contains('has-consent-banner')).toBe(false);
      expect(document.documentElement.style.getPropertyValue('--consent-banner-h')).toBe('');
      expect(el('[data-consent-card]')!.classList).toContain('opacity-0');
      expect((el('[data-consent-card]') as HTMLElement & { inert: boolean }).inert).toBe(true);

      vi.advanceTimersByTime(220);
      fixture.detectChanges();
      expect(el('[data-consent-banner]')).toBeNull();
    });

    /** A regra que sobe o cartão na área do proprietário vale até ele sair, não até a escolha. */
    it('na area do proprietario, continua acima da barra de abas ate o fim da saida', () => {
      const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8');
      const raised = /([^{}]*data-owner-tabbar[^{}]*)\{\s*--dock-h:/.exec(css)![1].trim();
      const tabbar = document.createElement('nav');
      tabbar.setAttribute('data-owner-tabbar', '');
      document.body.append(tabbar);
      try {
        render();
        document.body.append(fixture.nativeElement as HTMLElement);
        expect(document.body.matches(raised)).toBe(true);

        (el('[data-consent-accept]') as HTMLButtonElement).click();
        fixture.detectChanges();
        expect(document.body.matches(raised)).toBe(true);

        vi.advanceTimersByTime(220);
        fixture.detectChanges();
        expect(document.body.matches(raised)).toBe(false);
      } finally {
        tabbar.remove();
      }
    });

    it('destruido no meio da saida, nao deixa o relogio correndo', () => {
      render();
      const start = vi.spyOn(globalThis, 'setTimeout');
      const stop = vi.spyOn(globalThis, 'clearTimeout');
      (el('[data-consent-accept]') as HTMLButtonElement).click();
      const leave = start.mock.calls.findIndex(([, ms]) => ms === 220);
      expect(leave).toBeGreaterThanOrEqual(0);

      fixture.destroy();
      expect(stop).toHaveBeenCalledWith(start.mock.results[leave].value);
    });
  });

  it('fica abaixo de diálogos e sheets (z menor que 40)', () => {
    render();
    const z = /(?:^|\s)z-\[?(\d+)\]?(?:\s|$)/.exec(el('[data-consent-banner]')!.className);
    expect(z).not.toBeNull();
    expect(Number(z![1])).toBeLessThan(40);
    // ...e acima do FAB e da sidebar fixa (z-30).
    expect(Number(z![1])).toBeGreaterThan(30);
  });

  /** Recusar tem de ser tão fácil quanto aceitar: mesma altura, mesma largura, mesma letra. */
  it('os dois botoes tem 48px de altura e o mesmo tamanho', () => {
    render();

    for (const sel of ['[data-consent-accept]', '[data-consent-reject]']) {
      for (const name of ['min-h-12', 'flex-1', 'rounded-full', 'text-base']) {
        expect(el(sel)?.classList).toContain(name);
      }
    }
  });
});

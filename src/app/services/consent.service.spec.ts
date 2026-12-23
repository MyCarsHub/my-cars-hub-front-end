import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConsentService } from './consent.service';

/**
 * O Google so entra na pagina depois do aceite, e quem carrega e `public/gtag-init.js`
 * (`gtag-init.spec.ts`). Este servico guarda a escolha e avisa esse arquivo. O que estes
 * testes protegem e a regra que a politica de privacidade afirma: nada antes do aceite, e
 * da para revogar.
 */
describe('ConsentService', () => {
  let tell: ReturnType<typeof vi.fn>;

  function make(): ConsentService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }, ConsentService],
    });
    return TestBed.inject(ConsentService);
  }

  /** Remove tudo que ficou de teste anterior — cookie vazado contamina o proximo. */
  function limparCookies(): void {
    for (const pair of document.cookie.split(';')) {
      const name = pair.split('=')[0].trim();
      if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    }
  }

  beforeEach(() => {
    localStorage.clear();
    limparCookies();
    tell = vi.fn();
    (window as unknown as { setAnalyticsConsent: unknown }).setAnalyticsConsent = tell;
  });

  afterEach(() => {
    localStorage.clear();
    limparCookies();
    delete (window as unknown as { setAnalyticsConsent?: unknown }).setAnalyticsConsent;
  });

  it('comeca indeciso e NAO concede nada sozinho', () => {
    const consent = make();

    expect(consent.decision()).toBeNull();
    expect(consent.undecided()).toBe(true);
    // O mais importante do arquivo: sem decisao, ninguem mandou conceder nada.
    expect(tell).not.toHaveBeenCalled();
  });

  it('aceitar avisa a tag e persiste', () => {
    const consent = make();

    consent.accept();

    expect(tell).toHaveBeenCalledExactlyOnceWith(true);
    expect(localStorage.getItem('analyticsConsent')).toBe('granted');
    expect(consent.undecided()).toBe(false);
  });

  it('recusar mantem negado e TAMBEM persiste — nao pergunta de novo', () => {
    const consent = make();

    consent.reject();

    expect(tell).toHaveBeenCalledExactlyOnceWith(false);
    expect(localStorage.getItem('analyticsConsent')).toBe('denied');
    expect(consent.undecided()).toBe(false);
  });

  /** A escolha tem de sobreviver a navegacao — por isso localStorage e nao sessao. */
  it('a escolha sobrevive a uma nova instancia do servico', () => {
    make().accept();

    const outraVisita = make();

    expect(outraVisita.decision()).toBe('granted');
    expect(outraVisita.undecided()).toBe(false);
  });

  /** A politica afirma que da para revogar. Isto e o que torna a frase verdadeira. */
  it('revogar volta para negado e pergunta de novo', () => {
    const consent = make();
    consent.accept();
    tell.mockClear();

    consent.revoke();

    expect(tell).toHaveBeenCalledExactlyOnceWith(false);
    expect(localStorage.getItem('analyticsConsent')).toBeNull();
    expect(consent.undecided()).toBe(true);
  });

  /**
   * O criterio do dono: revogar APAGA o que ja foi gravado. Desligar a tag
   * so interrompe a coleta dali para a frente — um `_ga` de um aceite anterior
   * sobreviveria. Estes testes provam por LEITURA do `document.cookie` depois da
   * revogacao, e nao por assertar que a funcao foi chamada: uma expiracao com o
   * dominio errado nao apaga nada e nao lanca.
   */
  describe('revogar apaga os cookies do GA4', () => {
    it('apaga o _ga e o _ga_<container>, provado relendo o cookie', () => {
      document.cookie = '_ga=GA1.1.123456789.1700000000; path=/';
      document.cookie = '_ga_SW8RSDYTQN=GS1.1.1700000000; path=/';
      expect(document.cookie).toContain('_ga=');

      const sobraram = make().revoke();

      expect(document.cookie).not.toContain('_ga=');
      expect(document.cookie).not.toContain('_ga_SW8RSDYTQN=');
      expect(sobraram).toEqual([]);
    });

    /** Apagar demais seria pior que o defeito: sessao e preferencia ficam. */
    it('nao encosta em cookie que nao e de analytics', () => {
      document.cookie = '_ga=GA1.1.1; path=/';
      document.cookie = 'preferencia=escuro; path=/';

      make().revoke();

      expect(document.cookie).toContain('preferencia=escuro');
      expect(document.cookie).not.toContain('_ga=');
    });

    it('revogar sem nenhum cookie gravado nao quebra e nao inventa sobra', () => {
      expect(make().revoke()).toEqual([]);
    });

    /** A revogacao continua fazendo o resto: desligar a tag e reabrir o banner. */
    it('alem de apagar, volta o consentimento para indeciso e desliga a tag', () => {
      document.cookie = '_ga=GA1.1.1; path=/';
      const consent = make();
      consent.accept();
      tell.mockClear();

      consent.revoke();

      expect(tell).toHaveBeenCalledExactlyOnceWith(false);
      expect(localStorage.getItem('analyticsConsent')).toBeNull();
      expect(consent.undecided()).toBe(true);
    });
  });

  /** Cookie de um aceite antigo, com a escolha ja perdida: recusar nao pode deixa-lo la. */
  it('recusar tambem apaga os cookies do GA4, e so eles', () => {
    document.cookie = '_ga=GA1.1.1; path=/';
    document.cookie = '_ga_SW8RSDYTQN=GS1.1.1; path=/';
    document.cookie = 'preferencia=escuro; path=/';

    make().reject();

    expect(document.cookie).toBe('preferencia=escuro');
  });

  it('valor invalido guardado a mao e tratado como indeciso', () => {
    localStorage.setItem('analyticsConsent', 'talvez');

    expect(make().undecided()).toBe(true);
  });

  /** Fora do host de producao a tag nao existe; a tela nao pode cair junto. */
  it('sem a tag na pagina, decidir nao quebra nada', () => {
    delete (window as unknown as { setAnalyticsConsent?: unknown }).setAnalyticsConsent;
    const consent = make();

    expect(() => consent.accept()).not.toThrow();
    expect(localStorage.getItem('analyticsConsent')).toBe('granted');
  });

  /** No prerender nao existe navegador: nada de storage, nada de tag. */
  it('no servidor fica indeciso e nao toca em nada', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }, ConsentService],
    });
    const consent = TestBed.inject(ConsentService);

    consent.accept();

    expect(tell).not.toHaveBeenCalled();
  });
});

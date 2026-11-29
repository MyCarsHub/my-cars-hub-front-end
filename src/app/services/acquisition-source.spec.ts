import { describe, expect, it } from 'vitest';

import { cleanChannel, cleanReferral, readTouch, referrerTouch } from './acquisition-source';

const SITE = 'https://www.mycarshub.app.br';

describe('acquisition-source (regras puras)', () => {
  it('o link da bio do TikTok vira tiktok / bio', () => {
    expect(readTouch(`${SITE}/?utm_source=tiktok&utm_medium=bio`, '')).toEqual({
      source: 'tiktok',
      medium: 'bio',
      campaign: null,
      ref: null,
    });
  });

  it('limpa como o back: minúsculas, espaço vira hífen, só a-z 0-9 . _ -', () => {
    expect(cleanChannel('  Instagram ')).toBe('instagram');
    expect(cleanChannel('Comenta CONTRATO!<b>')).toBe('comenta-contratob');
    expect(cleanChannel('a'.repeat(200))).toHaveLength(64);
    expect(cleanChannel('!!!')).toBeNull();
    expect(cleanReferral(' manolo-10 ')).toBe('MANOLO-10');
    expect(cleanReferral('x'.repeat(100))).toHaveLength(32);
    expect(cleanReferral('%%%')).toBeNull();
  });

  it('meio e campanha sem canal são descartados; ref sozinho vale', () => {
    expect(readTouch(`${SITE}/?utm_medium=bio&ref=parceiro`, '')).toEqual({
      source: null,
      medium: null,
      campaign: null,
      ref: 'PARCEIRO',
    });
    expect(readTouch(`${SITE}/?utm_medium=bio`, '')).toBeNull();
  });

  it('visita sem nada não é origem', () => {
    expect(readTouch(`${SITE}/`, '')).toBeNull();
    expect(readTouch('não é url', '')).toBeNull();
  });

  it('sem utm, o site de origem: buscador é organic, rede é social, outro é referral', () => {
    expect(referrerTouch('https://www.google.com.br/', 'www.mycarshub.app.br')).toEqual({
      source: 'google',
      medium: 'organic',
    });
    expect(referrerTouch('https://l.instagram.com/?u=x', 'www.mycarshub.app.br')).toEqual({
      source: 'instagram',
      medium: 'social',
    });
    expect(referrerTouch('https://blog.exemplo.com.br/post?email=a@b.c', 'www.mycarshub.app.br')).toEqual({
      source: 'blog.exemplo.com.br',
      medium: 'referral',
    });
  });

  it('login do Google, pagamento e o próprio site nunca são origem', () => {
    const own = 'www.mycarshub.app.br';
    expect(referrerTouch('https://accounts.google.com/', own)).toBeNull();
    expect(referrerTouch('https://checkout.stripe.com/c/pay', own)).toBeNull();
    expect(referrerTouch('https://www.asaas.com/i/123', own)).toBeNull();
    expect(referrerTouch('https://www.mycarshub.app.br/blog', own)).toBeNull();
    expect(referrerTouch('https://mycarshub.app.br/', own)).toBeNull();
    expect(referrerTouch('', own)).toBeNull();
  });

  it('utm vence o site de origem', () => {
    expect(readTouch(`${SITE}/?utm_source=google&utm_medium=cpc`, 'https://www.google.com/')).toEqual({
      source: 'google',
      medium: 'cpc',
      campaign: null,
      ref: null,
    });
  });
});

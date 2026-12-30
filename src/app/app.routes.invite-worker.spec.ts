import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { routes } from './app.routes';

/**
 * O convite chega por e-mail e é aberto uma vez: a página guardada pelo service worker seria a da
 * versão anterior. Toda rota pública de convite, a antiga também, vai à rede.
 */
describe('convite e o service worker', () => {
  const { navigationUrls } = JSON.parse(readFileSync('ngsw-config.json', 'utf8')) as {
    navigationUrls: string[];
  };
  const left = (url: string) =>
    navigationUrls.some(
      (rule) =>
        rule === `!${url}` ||
        (rule.startsWith('!') &&
          rule.endsWith('/**') &&
          !rule.includes('/**/') &&
          url.startsWith(rule.slice(1, -2))),
    );
  const paths = routes
    .flatMap((route) => [route, ...(route.children ?? [])])
    .map((route) => `/${route.path}`)
    .filter((path) => /^\/(?:convite|invite)(?:\/|$)/.test(path));

  it('as rotas do convite são estas', () => {
    expect([...new Set(paths)].sort()).toEqual([
      '/convite',
      '/convite/cadastro',
      '/convite/codigo',
      '/invite/accept',
    ]);
  });

  it.each(['/convite', '/convite/cadastro', '/convite/codigo', '/invite/accept'])(
    '%s vai à rede',
    (url) => expect(left(url)).toBe(true),
  );

  it('o resto do app continua guardado', () => {
    expect(navigationUrls).toContain('/**');
    expect(left('/dashboard')).toBe(false);
    expect(left('/configuracoes/membros')).toBe(false);
  });
});

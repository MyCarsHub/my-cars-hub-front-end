import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { organizationJsonLd } from './pages/landing/landing-structured-data';
import { LOGO_PNG_DATA_URI } from './utils/report-pdf-logo';

const read = (path: string) => readFileSync(path, 'utf8');

/** O símbolo tem uma cor oficial só; o vermelho antigo não pode voltar por um arquivo esquecido. */
describe('arquivos do logo', () => {
  it.each(['logo-my-cars-hub', 'logo-my-cars-hub-complete', 'logo-my-cars-hub-complete-dark'])(
    '%s.svg usa o laranja oficial',
    (name) => {
      const svg = read(`public/svg/${name}.svg`);
      expect(svg).toContain('fill="#F63B04"');
      expect(svg).not.toMatch(/#E3230C/i);
    },
  );

  it('o PDF dos relatórios leva os mesmos bytes do ícone do app', () => {
    const embedded = Buffer.from(LOGO_PNG_DATA_URI.split(',')[1], 'base64');
    expect(embedded.equals(readFileSync('public/icons/icon-192.png'))).toBe(true);
  });

  /** Os arquivos são servidos como imutáveis por um ano: sem versão, a cor antiga fica no cache. */
  it('os endereços dos ícones e da imagem de compartilhar levam a versão', () => {
    const page = read('src/index.html');
    const icons = page.match(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g) ?? [];
    expect(icons).toHaveLength(4);
    for (const link of icons) expect(link).toMatch(/\?v=2"/);

    const manifest = JSON.parse(read('public/manifest.webmanifest')) as { icons: { src: string }[] };
    expect(manifest.icons.map((icon) => icon.src)).toEqual([
      'icons/icon-192.png?v=2',
      'icons/icon-512.png?v=2',
    ]);

    const shared = /property="og:image" content="([^"]+)"/.exec(page)?.[1];
    expect(shared).toContain('?v=');
    expect(organizationJsonLd()).toMatchObject({ image: shared });
  });
});

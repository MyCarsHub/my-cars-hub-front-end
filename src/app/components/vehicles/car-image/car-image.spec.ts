import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Config, Generator } from '@angular/service-worker/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ThemeService } from '../../../services/theme.service';
import { type CarAngle, CarImage, type CarTone } from './car-image';
import type { CarBody, CarColor } from './car-look';

/** `Record` obriga a listar TODO valor do tipo: valor novo sem linha aqui não compila. */
const every = <T extends string>(values: Record<T, true>) => Object.keys(values) as T[];
const BODIES = every<CarBody>({ sedan: true, hatch: true, suv: true });
const COLORS = every<CarColor>({
  white: true,
  silver: true,
  graphite: true,
  orange: true,
  blue: true,
});
const ANGLES = every<CarAngle>({ 'three-quarter': true, side: true });
const TONES = every<CarTone>({ light: true, dark: true });
const WIDTHS = [480, 960];

const theme = signal<CarTone>('light');

@Component({
  imports: [CarImage],
  template: `
    <app-car-image
      [body]="body()"
      [color]="color()"
      [angle]="angle()"
      [tone]="tone()"
      [alt]="alt()"
      [priority]="priority()"
      (failed)="failed()"
    />
  `,
})
class Host {
  readonly body = signal<CarBody>('sedan');
  readonly color = signal<CarColor>('white');
  readonly angle = signal<CarAngle>('three-quarter');
  readonly tone = signal<CarTone | null>(null);
  readonly alt = signal('');
  readonly priority = signal(false);
  readonly failed = vi.fn();
}

function render(setup?: (host: Host) => void) {
  const fixture = TestBed.createComponent(Host);
  setup?.(fixture.componentInstance);
  fixture.detectChanges();
  const img = (fixture.nativeElement as HTMLElement).querySelector('img')!;
  const fire = (type: 'load' | 'error') => {
    img.dispatchEvent(new Event(type));
    fixture.detectChanges();
  };
  return { fixture, host: fixture.componentInstance, img, fire };
}

describe('CarImage', () => {
  beforeEach(() => {
    theme.set('light');
    TestBed.configureTestingModule({
      providers: [{ provide: ThemeService, useValue: { resolved: theme } }],
    });
  });

  it('sem nada informado é o sedã branco, nas duas larguras', () => {
    const { img } = render();
    expect(img.getAttribute('src')).toBe('/cars/v1/sedan-white-three-quarter-light-480.webp');
    expect(img.getAttribute('srcset')).toBe(
      '/cars/v1/sedan-white-three-quarter-light-480.webp 480w, ' +
        '/cars/v1/sedan-white-three-quarter-light-960.webp 960w',
    );
    expect(img.getAttribute('sizes')).toContain('240px');
  });

  it('carroceria, cor e ângulo escolhem o arquivo, também depois de criado', () => {
    const { fixture, host, img } = render();
    host.body.set('suv');
    host.color.set('blue');
    host.angle.set('side');
    fixture.detectChanges();
    expect(img.getAttribute('src')).toBe('/cars/v1/suv-blue-side-light-480.webp');
    expect(img.getAttribute('srcset')).toContain('/cars/v1/suv-blue-side-light-960.webp 960w');
  });

  it('o fundo segue o tema; `tone` manda quando a tela informa', () => {
    const { fixture, host, img } = render();
    theme.set('dark');
    fixture.detectChanges();
    expect(img.getAttribute('src')).toContain('-dark-480.webp');
    host.tone.set('light');
    fixture.detectChanges();
    expect(img.getAttribute('src')).toContain('-light-480.webp');
  });

  it('decorativo por padrão; com `alt`, leitor de tela ouve o texto', () => {
    const { fixture, host, img } = render();
    expect(img.getAttribute('alt')).toBe('');
    host.alt.set('Carro branco');
    fixture.detectChanges();
    expect(img.getAttribute('alt')).toBe('Carro branco');
  });

  it('o tamanho é do host, numa camada que a classe de quem usa vence', () => {
    const { img } = render();
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('');
    expect(css.replace(/\s+/g, '')).toMatch(
      /@layerbase\{\[_nghost-[^\]]+\]\{display:block;width:100%;min-width:0;aspect-ratio:2\/1;\}\}/,
    );
    const classes = ['w-full', 'h-full', 'object-contain'];
    expect([...img.classList]).toEqual(expect.arrayContaining(classes));
  });

  it('por padrão baixa só perto da tela e aparece esmaecendo quando chega', () => {
    const { img, fire } = render();
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
    expect(img.classList).toContain('opacity-0');
    fire('load');
    expect(img.classList).not.toContain('opacity-0');
  });

  it('trocar de carro esmaece de novo', () => {
    const { fixture, host, img, fire } = render();
    fire('load');
    host.color.set('orange');
    fixture.detectChanges();
    expect(img.classList).toContain('opacity-0');
    fire('load');
    expect(img.classList).not.toContain('opacity-0');
  });

  it('com `priority` baixa na hora e já nasce visível', () => {
    const { img } = render((host) => host.priority.set(true));
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('fetchpriority')).toBe('high');
    expect(img.classList).not.toContain('opacity-0');
  });

  it('com movimento reduzido não há transição', () => {
    const { img } = render();
    expect(img.classList).toContain('transition-opacity');
    expect(img.classList).toContain('motion-reduce:transition-none');
  });

  it('imagem que não baixa some e avisa, para a tela voltar ao ícone', () => {
    const { host, img, fire } = render((h) => h.priority.set(true));
    fire('error');
    expect(img.classList).toContain('opacity-0');
    expect(host.failed).toHaveBeenCalledTimes(1);
  });

  describe('imagem que terminou antes de o Angular ouvir (página pré-renderizada)', () => {
    const finished = (naturalWidth: number) => {
      vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
      vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(naturalWidth);
      vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(
        naturalWidth / 2,
      );
      const view = render();
      view.fixture.detectChanges();
      return view;
    };
    afterEach(() => vi.restoreAllMocks());

    it('com largura, já baixou: aparece', () => {
      const { host, img } = finished(480);
      expect(img.classList).not.toContain('opacity-0');
      expect(host.failed).not.toHaveBeenCalled();
    });

    it('sem largura, falhou: some e avisa', () => {
      const { host, img } = finished(0);
      expect(img.classList).toContain('opacity-0');
      expect(host.failed).toHaveBeenCalledTimes(1);
    });
  });
});

describe('arquivos de /cars', () => {
  const folder = resolve(process.cwd(), 'public/cars/v1');
  const expected = BODIES.flatMap((body) =>
    COLORS.flatMap((color) =>
      ANGLES.flatMap((angle) =>
        TONES.flatMap((tone) => WIDTHS.map((w) => `${body}-${color}-${angle}-${tone}-${w}.webp`)),
      ),
    ),
  );

  it('existe um arquivo para cada combinação que o componente aceita, e nenhum a mais', () => {
    expect(readdirSync(folder).sort()).toEqual([...expected].sort());
  });

  it('cabem no orçamento: 45 kB por arquivo de 480 e 5 MB na pasta', () => {
    const sizes = expected.map((name) => ({ name, bytes: statSync(join(folder, name)).size }));
    const heavy = sizes.filter(({ name, bytes }) => name.endsWith('-480.webp') && bytes > 45_000);
    expect(heavy).toEqual([]);
    expect(sizes.reduce((sum, { bytes }) => sum + bytes, 0)).toBeLessThan(5_000_000);
  });

  /** O gerador do próprio Angular diz em que grupo o arquivo cai: um grupo com glob amplo também conta. */
  it('o service worker guarda sob demanda e nunca baixa junto com o app', async () => {
    const config = JSON.parse(readFileSync(resolve('ngsw-config.json'), 'utf8')) as Config;
    const urls = expected.map((name) => `/cars/v1/${name}`);
    const site = {
      list: async () => urls,
      read: async () => '',
      hash: async () => '',
      write: async () => undefined,
    };
    const { assetGroups } = (await new Generator(site, '/').process(config)) as {
      assetGroups: { installMode: string; updateMode: string; urls: string[] }[];
    };
    const groups = assetGroups.filter((group) => group.urls.length > 0);
    expect(groups.map((g) => [g.installMode, g.updateMode, g.urls.length])).toEqual([
      ['lazy', 'lazy', urls.length],
    ]);
  });
});

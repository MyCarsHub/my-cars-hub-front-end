import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { LoginService } from '../../services/loginService';
import { GoogleLogin } from './google-login';

describe('GoogleLogin', () => {
  let component: GoogleLogin;
  let fixture: ComponentFixture<GoogleLogin>;
  const loginWithGoogle = vi.fn();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GoogleLogin],
      providers: [
        { provide: LoginService, useValue: { loginWithGoogle } },
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GoogleLogin);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('starts the Google OAuth flow once and shows a loading state', () => {
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');

    button.click();
    fixture.detectChanges();
    button.click();

    expect(loginWithGoogle).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent?.trim()).toBe('Indo para o Google…');
  });

  describe('o "voltar" do navegador, vindo do Google', () => {
    const button = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.login-google')!;
    const pageshow = (persisted: boolean) => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
      fixture.detectChanges();
    };

    beforeEach(() => {
      loginWithGoogle.mockClear();
      button().click();
      fixture.detectChanges();
    });

    it('a página guardada volta com o botão pronto para tentar de novo', () => {
      pageshow(true);

      expect(button().disabled).toBe(false);
      expect(button().textContent?.trim()).toBe('Continuar com o Google');
      button().click();
      expect(loginWithGoogle).toHaveBeenCalledTimes(2);
    });

    it('a carga normal, que termina depois do toque, não solta o botão', () => {
      pageshow(false);

      expect(button().disabled).toBe(true);
    });
  });

  it('a página segura o tema escuro só enquanto existe', () => {
    const html = document.documentElement;
    expect(html.classList).toContain('dark');

    fixture.destroy();

    expect(html.classList).not.toContain('dark');
  });

  describe('o carro', () => {
    const image = () => (fixture.nativeElement as HTMLElement).querySelector('.login-car img')!;

    it('baixa na hora, com o tamanho reservado e uma largura para cada tela', () => {
      expect(image().getAttribute('srcset')).toBe(
        [960, 1536, 1900]
          .map((w) => `/cars/hero/v1/sedan-white-three-quarter-light-${w}.webp ${w}w`)
          .join(', '),
      );
      expect(image().getAttribute('fetchpriority')).toBe('high');
      expect(image().getAttribute('width')).toBe('1900');
      expect(image().getAttribute('height')).toBe('933');
    });

    it('os três arquivos existem, e o maior que um celular baixa fica abaixo de 100 kB', () => {
      const bytes = (width: number) =>
        statSync(
          resolve(`public/cars/hero/v1/sedan-white-three-quarter-light-${width}.webp`),
        ).size;

      expect(bytes(960)).toBeGreaterThan(0);
      expect(bytes(1536)).toBeLessThan(100_000);
      expect(bytes(1900)).toBeLessThan(150_000);
    });

    it('entra em cena só quando o arquivo chega', () => {
      expect(image().classList).toContain('invisible');
      expect(image().classList).not.toContain('drive-in');

      image().dispatchEvent(new Event('load'));
      fixture.detectChanges();

      expect(image().classList).not.toContain('invisible');
      expect(image().classList).toContain('drive-in');
    });

    it('as outras imagens da tela não passam pelas larguras do carro', () => {
      const sources = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('img:not(.login-car img)'),
        (img) => [img.getAttribute('src'), img.getAttribute('srcset')],
      );
      expect(sources).toEqual([
        ['svg/logo-my-cars-hub-complete.svg', null],
        ['png/google-logo.png', null],
      ]);
    });
  });

  it('"Voltar" recarrega o site, fora do roteador', () => {
    const back = (fixture.nativeElement as HTMLElement).querySelector('.login-back')!;
    expect(back.textContent?.trim()).toBe('Voltar');
    expect(back.getAttribute('href')).toBe('/');
    expect(back.hasAttribute('routerlink')).toBe(false);
  });

  /**
   * FIX-0289 — os dois links de consentimento eram `href="#"`.
   *
   * Morto EXATAMENTE no momento do consentimento: esta e a tela onde a pessoa
   * autoriza, e os dois documentos que ela esta autorizando nao abriam. As rotas
   * existem e funcionam desde sempre a partir do rodape da landing — os
   * documentos estavam publicados e alcancaveis em todo lugar MENOS aqui.
   *
   * O alvo e a navegacao, entao o teste olha o `href` resolvido pelo router, e
   * nao a presenca do atributo `routerLink`: e o `href` que decide se o clique
   * leva a algum lugar.
   */
  describe('links de consentimento (FIX-0289)', () => {
    function anchor(text: string): HTMLAnchorElement {
      const found = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('a'),
      ).find((a) => (a.textContent ?? '').trim().toLowerCase() === text.toLowerCase());
      if (!found) throw new Error(`ancora ausente: ${text}`);
      return found as HTMLAnchorElement;
    }

    it('leva aos Termos de Uso de verdade', () => {
      expect(anchor('Termos de Uso').getAttribute('href')).toBe('/termos-de-uso');
    });

    it('leva a Politica de Privacidade de verdade', () => {
      expect(anchor('Política de Privacidade').getAttribute('href')).toBe(
        '/politica-de-privacidade',
      );
    });

    it('nenhuma ancora da tela continua apontando para `#`', () => {
      const dead = (fixture.nativeElement as HTMLElement).querySelectorAll('a[href="#"]');
      expect(Array.from(dead, (a) => a.textContent?.trim())).toEqual([]);
    });

    /** Abrir o documento nao pode custar o fluxo de login pela metade. */
    it('abre em aba nova, sem expor a janela de origem', () => {
      for (const label of ['Termos de Uso', 'Política de Privacidade']) {
        expect(anchor(label).getAttribute('target')).toBe('_blank');
        expect(anchor(label).getAttribute('rel')).toContain('noopener');
      }
    });
  });
});

/**
 * Cadastro × entrar: a mesma rota, o mesmo botão do Google, textos diferentes. Quem veio de "Começar 14 dias grátis" não pode ser
 * recebido como quem já tem conta.
 */
describe('GoogleLogin — modos cadastro e entrar', () => {
  let harness: RouterTestingHarness;

  async function open(url: string): Promise<HTMLElement> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: LoginService, useValue: { loginWithGoogle: vi.fn() } },
        provideRouter([{ path: 'login', component: GoogleLogin }]),
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, GoogleLogin);
    harness.detectChanges();
    return harness.routeNativeElement as HTMLElement;
  }

  function text(el: HTMLElement, selector: string): string {
    return (el.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  it('?modo=cadastro mostra o convite dos 14 dias e leva para entrar', async () => {
    const el = await open('/login?modo=cadastro');

    expect(text(el, 'h1')).toBe('Comece seus 14 dias grátis');
    expect(el.querySelector('h1')?.getAttribute('data-login-mode')).toBe('cadastro');
    expect(text(el, '.login-intro')).toBe(
      'Use sua conta Google, sem cartão. Depois você cadastra a empresa.',
    );
    expect(text(el, '.login-alt')).toBe('Já tem conta? Entrar');
    expect(el.querySelector('.login-alt a')?.getAttribute('href')).toBe('/login');
  });

  it('sem modo é o entrar, com o caminho para o cadastro', async () => {
    const el = await open('/login');

    expect(text(el, 'h1')).toBe('Entre na sua conta');
    expect(el.querySelector('h1')?.getAttribute('data-login-mode')).toBe('entrar');
    expect(text(el, '.login-intro')).toBe('Use a mesma conta Google do cadastro.');
    expect(text(el, '.login-alt')).toBe('Ainda não tem conta? Testar grátis');
    expect(el.querySelector('.login-alt a')?.getAttribute('href')).toBe('/login?modo=cadastro');
  });

  it('o clique troca de modo na mesma tela, e volta', async () => {
    const el = await open('/login');
    const follow = async () => {
      el.querySelector<HTMLAnchorElement>('.login-alt a')!.click();
      await vi.waitFor(() => harness.detectChanges());
      await harness.fixture.whenStable();
      harness.detectChanges();
    };

    await follow();
    expect(text(el, 'h1')).toBe('Comece seus 14 dias grátis');
    expect(harness.routeNativeElement).toBe(el);

    await follow();
    expect(text(el, 'h1')).toBe('Entre na sua conta');
    expect(harness.routeNativeElement).toBe(el);
  });

  it('cada estado tem um título só', async () => {
    for (const url of ['/login', '/login?modo=cadastro', '/login?erro=google']) {
      expect((await open(url)).querySelectorAll('h1')).toHaveLength(1);
    }
  });

  it('o botão do Google diz o mesmo nos dois modos e a divisória "Acesso seguro" saiu', async () => {
    for (const url of ['/login', '/login?modo=cadastro']) {
      const el = await open(url);
      expect(text(el, 'button.login-google')).toBe('Continuar com o Google');
      expect(el.textContent).not.toContain('Acesso seguro');
    }
  });

  it('falha na volta do Google aparece em texto, anunciada', async () => {
    const el = await open('/login?erro=google');

    const alert = el.querySelector('[data-login-error]');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(text(el, '[data-login-error]')).toBe(
      'Não foi possível entrar com o Google. Tente de novo.',
    );
    // O erro toma o lugar da frase de apoio, nos dois modos, e o botão segue pronto para tentar.
    expect(el.querySelector('.login-intro')).toBeNull();
    expect(el.querySelector<HTMLButtonElement>('button.login-google')?.disabled).toBe(false);

    const signup = await open('/login?modo=cadastro&erro=google');
    expect(text(signup, 'h1')).toBe('Comece seus 14 dias grátis');
    expect(signup.querySelector('[data-login-error]')).not.toBeNull();
    expect(signup.querySelector('.login-intro')).toBeNull();
  });

  it('um código que não é nosso não escreve nada na tela', async () => {
    const el = await open('/login?erro=ligue-para-este-numero');
    expect(el.querySelector('[data-login-error]')).toBeNull();
    expect(el.textContent).not.toContain('ligue');
  });

  it('sem erro, não há aviso', async () => {
    const el = await open('/login');
    expect(el.querySelector('[data-login-error]')).toBeNull();
  });

  describe('o motorista com carro próprio (`perfil=motorista`)', () => {
    const DRIVER = '/login?modo=cadastro&perfil=motorista';
    const chosen = () => sessionStorage.getItem('mch:signup-profile');
    const google = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('button.login-google')!.click();

    afterEach(() => sessionStorage.clear());

    it('lê as palavras dele: 7 dias, sem cartão, e o preço do plano', async () => {
      const el = await open(DRIVER);
      expect(text(el, 'h1')).toBe('Comece seus 7 dias grátis');
      expect(text(el, '.login-intro')).toBe(
        'Use sua conta Google, sem cartão. Depois, o plano é R$ 24,90 por mês.',
      );
      expect(el.textContent).not.toMatch(/14 dias|empresa/);
    });

    it('um perfil que não é nosso é ignorado e não aparece na tela', async () => {
      const el = await open('/login?modo=cadastro&perfil=ligue-para-ca');
      expect(text(el, 'h1')).toBe('Comece seus 14 dias grátis');
      expect(el.textContent).not.toContain('ligue');
      google(el);
      expect(chosen()).toBeNull();
    });

    it('sem o cadastro, é o entrar de sempre', async () => {
      const el = await open('/login?perfil=motorista');
      expect(text(el, 'h1')).toBe('Entre na sua conta');
      google(el);
      expect(chosen()).toBeNull();
    });

    it('guarda a escolha ao ir para o Google; outro cadastro na mesma aba a apaga', async () => {
      google(await open(DRIVER));
      expect(chosen()).toBe('motorista');
      google(await open('/login?modo=cadastro'));
      expect(chosen()).toBeNull();
    });
  });
});

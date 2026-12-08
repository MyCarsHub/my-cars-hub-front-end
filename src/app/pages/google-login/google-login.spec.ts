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
    expect(button.textContent).toContain('Redirecionando');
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
 * Cadastro × entrar (canvas "Onboarding: fluxo revisado (07/12)", 1b/1c): a mesma rota, o
 * mesmo botão do Google, textos diferentes. Quem veio de "Começar 14 dias grátis" não pode ser
 * recebido como quem já tem conta.
 */
describe('GoogleLogin — modos cadastro e entrar', () => {
  async function open(url: string): Promise<HTMLElement> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: LoginService, useValue: { loginWithGoogle: vi.fn() } },
        provideRouter([{ path: 'login', component: GoogleLogin }]),
      ],
    });
    const harness = await RouterTestingHarness.create();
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
    expect(text(el, '.login-intro p')).toBe(
      'Use sua conta Google, sem cartão. Depois você cadastra a empresa.',
    );
    expect(text(el, '.login-alt')).toBe('Já tem conta? Entrar');
    expect(el.querySelector('.login-alt a')?.getAttribute('href')).toBe('/login');
  });

  it('sem modo é o entrar, com o caminho para o cadastro', async () => {
    const el = await open('/login');

    expect(text(el, 'h1')).toBe('Acesse sua locadora');
    expect(text(el, '.login-intro p')).toBe('Entre com a mesma conta Google do cadastro.');
    expect(text(el, '.login-alt')).toBe('Ainda não tem conta? Começar 14 dias grátis');
    expect(el.querySelector('.login-alt a')?.getAttribute('href')).toBe('/login?modo=cadastro');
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
  });

  it('sem erro, não há aviso', async () => {
    const el = await open('/login');
    expect(el.querySelector('[data-login-error]')).toBeNull();
  });
});

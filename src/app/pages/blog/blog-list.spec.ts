import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BlogList } from './blog-list';
import { BlogService } from './blog.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { BLOG_CATEGORIES, type BlogPostListItem } from '../../types/blog.types';

/**
 * FIX-0325 — a listagem do blog era uma das duas ultimas telas com extrator
 * proprio, e a pior ocorrencia do defeito do FIX-0050.
 *
 * O `extractError` local aceitava QUALQUER objeto com `message`, entao numa
 * falha de rede lia o TypeError do navegador e escrevia "Failed to fetch" na
 * pagina — em ingles cru, para um leitor ANONIMO, numa superficie de marketing.
 *
 * Primeiro spec desta tela: ela nao tinha nenhum.
 */
describe('BlogList — caminho de erro compartilhado (FIX-0325)', () => {
  let fixture: ComponentFixture<BlogList>;
  let listPublished: ReturnType<typeof vi.fn>;
  let notifyError: ReturnType<typeof vi.fn>;

  function render(): void {
    fixture = TestBed.createComponent(BlogList);
    fixture.detectChanges();
  }

  function text(): string {
    return ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  beforeEach(() => {
    listPublished = vi.fn();
    notifyError = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [BlogList],
      providers: [
        provideRouter([]),
        ApiErrorService,
        { provide: BlogService, useValue: { listPublished } },
        {
          provide: NotificationService,
          useValue: {
            error: notifyError,
            warning: vi.fn(),
            info: vi.fn(),
            success: vi.fn(),
            push: vi.fn(),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('falha de rede mostra o fallback em portugues, nao "Failed to fetch"', () => {
    listPublished.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') })),
    );

    render();

    expect(text()).toContain('Não foi possível carregar os posts.');
    expect(text()).not.toContain('Failed to fetch');
  });

  /**
   * A copy existente NAO pode mudar: `messageFor` sem fallback cairia em
   * "Registro não encontrado." num 404, que nao e a frase desta tela.
   */
  it('preserva a copy da tela quando o backend nao explica', () => {
    listPublished.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404, error: {} })),
    );

    render();

    expect(text()).toContain('Não foi possível carregar os posts.');
    expect(text()).not.toContain('Registro não encontrado');
  });

  it('mostra fieldErrors, que o extrator local ignorava', () => {
    listPublished.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { fieldErrors: { category: 'Categoria inexistente.' } },
          }),
      ),
    );

    render();

    expect(text()).toContain('Categoria inexistente.');
  });

  it('continua mostrando a mensagem do backend quando ela vem', () => {
    listPublished.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 500, error: { message: 'Blog em manutenção.' } }),
      ),
    );

    render();

    expect(text()).toContain('Blog em manutenção.');
  });

  it('reivindica o erro — nada de toast por cima da mensagem na pagina', () => {
    vi.useFakeTimers();
    const failure = new HttpErrorResponse({ status: 400, error: { message: 'Pedido inválido.' } });
    listPublished.mockReturnValue(throwError(() => failure));

    render();
    TestBed.inject(ApiErrorService).scheduleSafetyNet(failure);
    vi.runAllTimers();

    expect(text()).toContain('Pedido inválido.');
    expect(notifyError).not.toHaveBeenCalled();
  });

  /** Controle: um erro que NINGUEM reivindicou continua toastando. */
  it('controle: erro nao reivindicado ainda dispara a rede de seguranca', () => {
    vi.useFakeTimers();
    listPublished.mockReturnValue(of({ content: [], page: 0, size: 12, total: 0 }));
    render();

    const orphan = new HttpErrorResponse({ status: 400, error: { message: 'Sem dono.' } });
    TestBed.inject(ApiErrorService).scheduleSafetyNet(orphan);
    vi.runAllTimers();

    expect(notifyError).toHaveBeenCalledWith('Sem dono.');
  });
});

describe('BlogList: com e sem posts', () => {
  const POST: BlogPostListItem = {
    id: '1',
    title: 'Contrato de aluguel de carro',
    slug: 'contrato',
    excerpt: null,
    coverUrl: null,
    category: BLOG_CATEGORIES[0].value,
    status: 'PUBLISHED',
    readingMinutes: 4,
    publishedAt: '2027-01-05T10:00:00',
  } as BlogPostListItem;
  let listPublished: ReturnType<typeof vi.fn>;
  let host: HTMLElement;
  let fixture: ComponentFixture<BlogList>;

  const robots = () =>
    document.head.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null;
  const respond = (content: BlogPostListItem[]) =>
    listPublished.mockReturnValue(of({ content, page: 0, size: 12, total: content.length }));

  function render(content: BlogPostListItem[]): void {
    listPublished = vi.fn();
    respond(content);
    TestBed.configureTestingModule({
      imports: [BlogList],
      providers: [provideRouter([]), { provide: BlogService, useValue: { listPublished } }],
    });
    fixture = TestBed.createComponent(BlogList);
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  }

  afterEach(() => document.head.querySelector('meta[name="robots"]')?.remove());

  it('vazio: fora do Google, sem filtro de nada e com caminho para as duas páginas', () => {
    render([]);
    expect(robots()).toBe('noindex, nofollow');
    expect(host.querySelector('.blog-list__filters')).toBeNull();
    const links = Array.from(host.querySelectorAll('.blog-list__empty a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/', '/administradora']);
  });

  it('com posts: volta ao Google sozinho, com filtro e título de cartão em h2', () => {
    render([POST]);
    expect(robots()).toBe('index, follow');
    expect(host.querySelector('.blog-list__filters')).not.toBeNull();
    expect(host.querySelector('.blog-card h2')?.textContent).toBe(POST.title);
  });

  it('uma categoria vazia não tira o blog do Google nem esconde o filtro', () => {
    render([POST]);
    respond([]);
    host.querySelectorAll<HTMLButtonElement>('.blog-list__filter')[1].click();
    fixture.detectChanges();
    expect(robots()).toBe('index, follow');
    expect(host.querySelector('.blog-list__filters')).not.toBeNull();
    expect(host.textContent).toContain('Ainda não há guias nesta categoria.');
  });
});

import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterModule } from '@angular/router';
import { PublicFooter } from '../../components/public-footer/public-footer';
import { PublicNav } from '../../components/public-nav/public-nav';
import { BLOG_CATEGORIES, BlogPostCategory, BlogPostListItem, blogCategoryLabel } from '../../types/blog.types';
import { BlogService } from './blog.service';
import { ApiErrorService } from '../../services/api-error.service';
import { SeoService } from '../../services/seo.service';

/**
 * Página pública /blog. Grid de cards estilo abacatepay: capa (ou placeholder
 * com gradient laranja + logo mark), categoria pill, título, excerpt, meta.
 * Mobile-first. Cabeçalho e rodapé das páginas públicas.
 */
@Component({
  selector: 'app-blog-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [RouterModule, PublicNav, PublicFooter],
  templateUrl: './blog-list.html',
  styleUrl: './blog-list.css',
})
export class BlogList implements OnInit {
  private readonly service = inject(BlogService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly seo = inject(SeoService);

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly items = signal<BlogPostListItem[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(0);
  protected readonly size = 12;
  protected readonly selectedCategory = signal<BlogPostCategory | 'ALL'>('ALL');

  protected readonly categories = BLOG_CATEGORIES;
  protected readonly totalPages = computed(() =>
    this.total() === 0 ? 0 : Math.ceil(this.total() / this.size),
  );

  /** Filtrar só faz sentido com posts. Na primeira carga, sem saber ainda, não aparece. */
  protected readonly showFilters = computed(
    () => this.total() > 0 || this.selectedCategory() !== 'ALL',
  );

  ngOnInit(): void {
    this.load();
  }

  protected categoryLabel(c: BlogPostCategory | string): string {
    return blogCategoryLabel(c);
  }

  protected selectCategory(c: BlogPostCategory | 'ALL'): void {
    if (this.selectedCategory() === c) return;
    this.selectedCategory.set(c);
    this.page.set(0);
    this.load();
  }

  protected goPage(p: number): void {
    if (p < 0 || p >= this.totalPages() || p === this.page()) return;
    this.page.set(p);
    this.load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    const cat = this.selectedCategory() === 'ALL' ? undefined : this.selectedCategory();
    this.service.listPublished(cat, this.page(), this.size).subscribe({
      next: (res) => {
        this.items.set(res.content);
        this.total.set(res.total);
        this.loading.set(false);
        // Sem nenhum post, a página fica fora do Google. Com o primeiro, volta sozinha.
        // Uma categoria vazia não diz nada sobre o blog inteiro.
        if (cat === undefined) this.seo.setIndexable(res.total > 0);
      },
      error: (err: HttpErrorResponse) => {
        // O fallback da tela vai JUNTO de propósito: sem ele, `messageFor` cai em
        // `fallbackMessageForStatus` e um 404 passaria a dizer "Registro não
        // encontrado." numa página pública que nunca falou assim.
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os posts.'));
        this.loading.set(false);
      },
    });
  }
}

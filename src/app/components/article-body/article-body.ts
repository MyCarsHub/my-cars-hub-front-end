import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';
import { Router } from '@angular/router';

/** A paragraph that is only code: the way a formula alone on its line arrives from the markdown. */
const LONE_CODE = /<p>(<code>[^<]*<\/code>)<\/p>/g;

/**
 * The text of an article, from the `bodyHtml` of the API: the blog and the preview of its editor.
 *
 * `html` goes to `[innerHTML]` with no bypass, so Angular's sanitizer always runs. The styles have
 * no scope on purpose: what comes in through `[innerHTML]` never gets the attribute a scoped rule
 * asks for.
 */
@Component({
  selector: 'app-article-body',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { '(click)': 'openInside($event)' },
  styleUrl: './article-body.css',
  template: `<div class="article-body" [innerHTML]="blocks()"></div>`,
})
export class ArticleBody {
  readonly html = input.required<string>();

  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  /** A formula alone becomes a block that scrolls sideways, also with the keyboard. */
  protected readonly blocks = computed(() =>
    this.html().replace(LONE_CODE, '<pre tabindex="0">$1</pre>'),
  );

  /** A plain click on an address of this site changes the page without loading the app again. */
  protected openInside(event: MouseEvent): void {
    const changed = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (event.defaultPrevented || event.button !== 0 || changed) return;
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    const { origin } = this.document.location;
    // A file (`/guia.pdf`) is not a page of the app.
    if (!link || link.origin !== origin || /\.\w+$/.test(link.pathname)) return;
    event.preventDefault();
    void this.router.navigateByUrl(link.pathname + link.search + link.hash);
  }
}

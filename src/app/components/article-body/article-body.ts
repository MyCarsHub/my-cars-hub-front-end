import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';

/** A paragraph that is only code: the way a formula alone on its line arrives from the markdown. */
const LONE_CODE = /<p>(<code>[^<]*<\/code>)<\/p>/g;

/**
 * The text of an article, from the `bodyHtml` of the API: the blog and the preview of its editor.
 *
 * `html` goes to `[innerHTML]` with no bypass, so Angular's sanitizer always runs. The styles have
 * no scope on purpose: what comes in through `[innerHTML]` never gets the attribute a scoped rule
 * asks for.
 *
 * Its links are plain links, followed by the browser: `blog/:slug` reads the slug only once, so
 * the router would keep the old article on screen.
 */
@Component({
  selector: 'app-article-body',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './article-body.css',
  template: `<div class="article-body" [innerHTML]="blocks()"></div>`,
})
export class ArticleBody {
  readonly html = input.required<string>();

  /** A formula alone becomes a block that scrolls sideways, also with the keyboard. */
  protected readonly blocks = computed(() =>
    this.html().replace(LONE_CODE, '<pre tabindex="0">$1</pre>'),
  );
}

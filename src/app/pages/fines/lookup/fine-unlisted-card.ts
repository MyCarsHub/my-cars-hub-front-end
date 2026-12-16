import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupRun } from '../../../types/fine-lookup.types';
import { UNLISTED_ADVICE, unlistedView } from './fine-lookup-unlisted-copy';

/**
 * "Multa não listada": quando a última busca (do carro, ou da empresa sem `vehicleId`) trouxe
 * total por órgão sem o detalhe, diz quanto é e manda conferir no Detran. Se uma fonte não
 * respondeu, uma nota discreta. Leitura que falha esconde o cartão: a tela segue.
 */
@Component({
  selector: 'app-fine-unlisted-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block empty:hidden' },
  template: `
    @if (view(); as v) {
      @if (v.lines.length > 0) {
        <section
          class="rounded-2xl bg-surface border border-edge p-4 flex flex-col gap-1.5"
          aria-labelledby="fine-unlisted-title"
          data-fine-unlisted
        >
          <h2 id="fine-unlisted-title" class="m-0 text-[15px] font-semibold text-fg">
            Multas ainda sem detalhe
          </h2>
          @for (line of v.lines; track line) {
            <p class="m-0 text-sm text-fg-body leading-relaxed" data-unlisted-line>{{ line }}</p>
          }
          <p class="m-0 text-sm text-fg-muted leading-relaxed" data-unlisted-advice>{{ advice }}</p>
        </section>
      }
      @if (v.failedNote; as note) {
        <p class="m-0 mt-2 px-1 text-sm text-fg-subtle" data-unlisted-failed>{{ note }}</p>
      }
    }
  `,
})
export class FineUnlistedCard {
  private readonly service = inject(FineLookupService);
  private readonly destroyRef = inject(DestroyRef);

  /** Do carro; sem ele, a última busca da empresa. */
  readonly vehicleId = input<string | null | undefined>(null);

  protected readonly advice = UNLISTED_ADVICE;
  protected readonly view = signal<ReturnType<typeof unlistedView>>(null);

  constructor() {
    effect(() => {
      const id = this.vehicleId();
      this.load(id);
    });
  }

  private load(id: string | null | undefined): void {
    const source: Observable<{ lastRun: FineLookupRun | null }> = id
      ? this.service.vehicle(id)
      : this.service.usage();
    source.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.view.set(unlistedView(r.lastRun));
      },
      error: () => this.view.set(null),
    });
  }
}

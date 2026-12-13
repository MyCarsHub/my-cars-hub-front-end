import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { KvList } from '../../components/core/kv-list/kv-list';
import { ListGroup } from '../../components/core/list-group/list-group';
import { FineLinkedFields } from '../../types/fine.types';
import {
  dateTimeLabel,
  fineProviderBase,
  fineSourceLabel,
  fullDate,
  isAutoFine,
} from '../../utils/fine-display';

/** A multa como a origem a descreve: o que o detalhe e o formulário mostram. */
export type FineOriginInput = FineLinkedFields & { readonly createdDate: string };

/**
 * FEAT-0596 — card "Origem" (prancha 8): de onde a multa veio e o que o órgão diz dela.
 * Os campos do provedor (V187) são só leitura em todo lugar: quem os escreve é a consulta.
 * Usado no detalhe e no formulário de edição.
 */
@Component({
  selector: 'app-fine-origin-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListGroup, KvList],
  host: { class: 'block' },
  template: `
    <app-list-group heading="Origem">
      <dl appKvList data-fine-origin-card>
        <div><dt>Origem</dt><dd>{{ sourceLabel() }}</dd></div>
        @if (auto()) {
          <div><dt>Achada em</dt><dd class="tabular-nums">{{ foundAt() }}</dd></div>
          <div><dt>Auto de infração</dt><dd class="tabular-nums">{{ fine().autoNumber || '—' }}</dd></div>
          <div><dt>Órgão</dt><dd>{{ fine().issuingAgency || '—' }}</dd></div>
          <div><dt>Situação no órgão</dt><dd>{{ fine().externalStatus || '—' }}</dd></div>
          <div><dt>Conferida de novo</dt><dd class="tabular-nums">{{ syncedAt() }}</dd></div>
        }
      </dl>
      @if (auto()) {
        <p class="px-4 pb-3 text-[13px] text-fg-muted">
          Os campos vindos do órgão não são editáveis.
        </p>
      }
    </app-list-group>
  `,
})
export class FineOriginCard {
  readonly fine = input.required<FineOriginInput>();

  protected readonly auto = computed(() => isAutoFine(this.fine()));
  protected readonly sourceLabel = computed(() => fineSourceLabel(this.fine()));
  /** "02/12/2026 · base nacional (SERPRO)": a consulta grava a multa no dia em que a acha. */
  protected readonly foundAt = computed(() => {
    const base = fineProviderBase(this.fine().source);
    const day = fullDate(this.fine().createdDate);
    return base ? `${day} · ${base}` : day;
  });
  protected readonly syncedAt = computed(() => dateTimeLabel(this.fine().lastSyncedAt));
}

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PageCard } from '../../components/core/page-card/page-card';
import { FineLinkedFields } from '../../types/fine.types';
import {
  dateTimeLabel,
  fineAgency,
  fineProviderBase,
  fineSourceLabel,
  fullDate,
  isAutoFine,
} from '../../utils/fine-display';

/** A multa como a origem a descreve: o que o detalhe e o formulário mostram. */
export type FineOriginInput = FineLinkedFields & { readonly createdDate: string };

/**
 * FEAT-0596 — card "Origem" (prancha 8): de onde a multa veio e o que o órgão diz dela.
 * Canvas MultRedDetalhe: rótulo em cima, valor embaixo, separados por espaço.
 * Os campos do provedor (V187) são só leitura em todo lugar: quem os escreve é a consulta.
 * Usado no detalhe e no formulário de edição.
 */
@Component({
  selector: 'app-fine-origin-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard],
  host: { class: 'block' },
  template: `
    <app-page-card title="Origem">
      <dl class="px-4 pb-4 flex flex-col gap-4" data-fine-origin-card>
        <div class="flex flex-col gap-1">
          <dt class="text-[13px] text-fg-subtle">Origem</dt>
          <dd class="text-[15px] font-medium text-fg">{{ sourceLabel() }}</dd>
        </div>
        @if (auto()) {
          <div class="flex flex-col gap-1">
            <dt class="text-[13px] text-fg-subtle">Achada em</dt>
            <dd class="text-[15px] font-medium text-fg tabular-nums">{{ foundAt() }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-[13px] text-fg-subtle" data-fine-agency-label>{{ agency().label }}</dt>
            <dd class="text-[15px] font-medium text-fg" data-fine-agency>{{ agency().value }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-[13px] text-fg-subtle">Situação no órgão</dt>
            <dd class="text-[15px] font-medium text-fg">{{ fine().externalStatus || '—' }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-[13px] text-fg-subtle">Auto de infração</dt>
            <dd class="text-[15px] font-medium text-fg tabular-nums">{{ fine().autoNumber || '—' }}</dd>
          </div>
          <div class="flex flex-col gap-1">
            <dt class="text-[13px] text-fg-subtle">Conferida de novo</dt>
            <dd class="text-[15px] font-medium text-fg tabular-nums">{{ syncedAt() }}</dd>
          </div>
        }
      </dl>
      @if (auto()) {
        <p class="px-4 pb-4 -mt-1 text-[13px] text-fg-muted">Os campos vindos do órgão não são editáveis.</p>
      }
    </app-page-card>
  `,
})
export class FineOriginCard {
  readonly fine = input.required<FineOriginInput>();

  protected readonly auto = computed(() => isAutoFine(this.fine()));
  protected readonly sourceLabel = computed(() => fineSourceLabel(this.fine()));
  /** "02/12/2026 · sistema nacional": a consulta grava a multa no dia em que a acha. */
  protected readonly foundAt = computed(() => {
    const base = fineProviderBase(this.fine().source);
    const day = fullDate(this.fine().createdDate);
    return base ? `${day} · ${base}` : day;
  });
  /** Só o código do órgão: o rótulo diz que é código, para ninguém ler como nome. */
  protected readonly agency = computed(() => {
    const a = fineAgency(this.fine().issuingAgency);
    return { label: a?.kind === 'code' ? 'Órgão (código)' : 'Órgão', value: a?.text ?? '—' };
  });
  protected readonly syncedAt = computed(() => dateTimeLabel(this.fine().lastSyncedAt));
}

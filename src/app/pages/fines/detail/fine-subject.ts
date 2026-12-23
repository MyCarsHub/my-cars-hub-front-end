import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { UiNext } from '../../../services/ui-next.service';
import { formatPersonName, formatPlate } from '../../../utils/display-format';
import { brlFromCents, shortDate } from '../../../utils/fine-display';

/**
 * A multa no topo das folhas "Quem paga" e "Recorrer" (canvas MultRedQuemPaga/MultRedRecorrer):
 * placa, infração e valor; dia, hora e quem estava com o carro.
 */
@Component({
  selector: 'app-fine-subject',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-3 rounded-xl bg-canvas px-4 py-3', 'data-fine-subject': '' },
  template: `
    @if (plate()) {
      <b class="shrink-0 text-[13px] font-semibold tracking-wide text-fg tabular-nums">{{ plateText() }}</b>
    }
    <span class="min-w-0 flex flex-col">
      @if (next()) {
        <b class="line-clamp-2 text-base font-semibold text-fg">{{ description() }}</b>
        <small class="text-sm text-fg-subtle tabular-nums"><span class="whitespace-nowrap">{{ amount() }}</span>, {{ line() }}</small>
      } @else {
      <b class="text-[15px] font-semibold text-fg">{{ description() }} · {{ amount() }}</b>
      <small class="text-[13px] text-fg-subtle tabular-nums">{{ line() }}</small>
      }
    </span>
  `,
})
export class FineSubject {
  protected readonly next = inject(UiNext).on;

  readonly plate = input<string | null>(null);
  readonly description = input.required<string>();
  readonly amountCents = input.required<number>();
  /** LocalDateTime ISO da infração. */
  readonly infractionDate = input.required<string>();
  readonly driverName = input<string | null>(null);
  /** O nome é de quem estava com o carro (aluguel na data), não de quem foi escolhido à mão. */
  readonly hadCar = input(true);

  protected readonly plateText = computed(() => formatPlate(this.plate()));
  protected readonly amount = computed(() => brlFromCents(this.amountCents()));
  protected readonly line = computed(() => {
    const iso = this.infractionDate();
    const time = iso?.length >= 16 ? ` ${iso.slice(11, 16)}` : '';
    const name = formatPersonName(this.driverName() ?? '');
    const who = name && this.hadCar() ? `${this.next() ? ', ' : ' · '}${name} estava com o carro` : '';
    return `${shortDate(iso)}${time}${who}`;
  });
}

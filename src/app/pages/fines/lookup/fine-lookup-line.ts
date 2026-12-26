import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { StatusChip, type StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import type { LookupBlock, LookupExit } from './fine-lookup-block-state';
import { FREQUENCY_NAME } from './fine-lookup-copy';
import { FineLookupRenavamRow } from './fine-lookup-renavam-row';
import { scheduleName } from './fine-lookup-schedule';
import { dayMonth, monthName, newFinesText } from './fine-lookup-usage-copy';

interface LineView {
  readonly chip: { readonly label: string; readonly tone: StatusChipTone } | null;
  readonly text: string;
  readonly date: { readonly day: string; readonly month: string } | null;
  readonly exit: LookupExit | null;
}

const QUIET: Record<'failed' | 'manager', LineView> = {
  failed: {
    chip: null,
    text: 'Não foi possível ver a situação dela agora. As multas da lista estão certas.',
    date: null,
    exit: null,
  },
  manager: {
    chip: { label: 'Desligada', tone: 'neutral' },
    text: 'Nenhum veículo é conferido sozinho. Só o dono da conta pode ligar.',
    date: null,
    exit: null,
  },
};

/**
 * A busca automática numa linha calma (prancha `MultasEstadosTela`): ligada, com a data da próxima;
 * parada ou indisponível, com o motivo e a saída; desligada, para o gerente; ou a leitura que
 * falhou. Os 3 pontos entram por projeção.
 */
@Component({
  selector: 'app-fine-lookup-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FineLookupRenavamRow, Icon, RouterLink, StatusChip],
  host: { class: '@container block' },
  template: `
    @let v = view();
    <section
      class="enter-up grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-start gap-x-3.5 rounded-[2rem] bg-surface py-4 pr-2 pl-4 @min-[40rem]:flex @min-[40rem]:flex-wrap @min-[40rem]:items-center @min-[40rem]:gap-3.5 @min-[40rem]:pr-4"
      aria-labelledby="lookup-line-title"
      [attr.data-lookup-line]="block().kind"
    >
      @if (v.date; as d) {
        <span class="grid size-13 shrink-0 place-content-center rounded-field bg-black text-center text-white dark:bg-white dark:text-black" aria-hidden="true" data-lookup-date>
          <b class="text-xl leading-5.5 font-bold tabular-nums">{{ d.day }}</b>
          <small class="text-xs leading-3.75">{{ d.month }}</small>
        </span>
      } @else {
        <span class="grid size-13 shrink-0 place-items-center rounded-full bg-surface-strong text-fg" aria-hidden="true"><app-icon name="search" [size]="24" /></span>
      }

      <div class="min-w-0 grow @min-[40rem]:basis-0">
        <h2 id="lookup-line-title" tabindex="-1" class="flex flex-wrap items-center gap-x-2 gap-y-1 text-base leading-6 font-bold text-fg focus:outline-none">
          Busca automática
          @if (v.chip; as chip) {
            <app-status-chip size="sm" [tone]="chip.tone" class="font-medium">{{ chip.label }}</app-status-chip>
          }
        </h2>
        <p class="mt-0.5 text-sm leading-5.25 text-pretty text-fg-muted">{{ v.text }}</p>
        @if (checked(); as c) {
          <p class="text-sm leading-5.25 text-fg-muted" data-lookup-month>
            <b class="font-semibold text-fg tabular-nums">{{ c.vehicles }}</b> {{ c.vehicles === 1 ? 'conferido' : 'conferidos' }} e @if (c.found) {<b class="font-semibold text-fg tabular-nums">{{ c.found }}</b>&ngsp;}{{ c.fines }} em {{ c.month }}
          </p>
        }
      </div>

      @if (missing(); as m) {
        <app-fine-lookup-renavam-row
          class="order-1 col-span-full mt-3 mr-2 @min-[40rem]:m-0 @min-[40rem]:basis-full @min-[60rem]:basis-auto"
          [count]="m.count"
          [ids]="m.ids"
          (complete)="complete.emit($event)"
        />
      }
      <div class="contents @min-[40rem]:flex @min-[60rem]:order-1 @min-[40rem]:shrink-0 @min-[40rem]:items-center @min-[40rem]:gap-2">
        <ng-content select="app-actions-menu" />
        @if (block().kind === 'failed') {
          <button type="button" appButton="neutral" [class]="action" (click)="retry.emit()">Tentar de novo</button>
        }
        @if (v.exit; as exit) {
          <a appButton="neutral" [class]="action" [routerLink]="exit.link" data-lookup-exit>{{ exit.label }}</a>
        }
        @if (canLookupNow()) {
          <button type="button" appButton="positive" [class]="action" aria-haspopup="dialog" data-lookup-now (click)="lookupNow.emit()">
            <app-icon name="search" /> Buscar agora
          </button>
        }
      </div>
    </section>
  `,
})
export class FineLookupLine {
  readonly block = input.required<LookupBlock>();
  readonly usage = input<FineLookupUsage | null>(null);
  readonly canLookupNow = input(false);
  /** Completar o RENAVAM é corrigir o carro; sem isso, a linha só conta quantos faltam. */
  readonly fixesCars = input(true);
  readonly retry = output<void>();
  readonly lookupNow = output<void>();
  readonly complete = output<readonly string[]>();

  /** Celular: a linha inteira, embaixo do texto. */
  protected readonly action = 'order-1 col-span-full mt-3.5 mr-2 min-h-12! @min-[40rem]:order-none @min-[40rem]:m-0 @min-[40rem]:shrink-0';

  protected readonly view = computed<LineView>(() => {
    const block = this.block();
    if (block.kind === 'failed' || block.kind === 'manager') return QUIET[block.kind];
    if (block.kind === 'stopped') {
      return { chip: { label: 'Parada', tone: 'amber' }, text: block.sentence, date: null, exit: block.exit };
    }
    if (block.kind === 'unavailable') return { chip: null, text: block.sentence, date: null, exit: block.exit };
    if (block.kind !== 'on') return QUIET.failed;

    const { settings } = block;
    const next = settings.nextRunDate;
    const usage = this.usage();
    const first = !!next && !!usage && !usage.lastRun;
    const text = first
      ? `${scheduleName(settings)}. A primeira busca é em ${dayMonth(next)}.`
      : next
        ? `${FREQUENCY_NAME[settings.effectiveFrequency]}, próxima em ${dayMonth(next)}`
        : scheduleName(settings);
    return {
      chip: { label: 'Ligada', tone: 'green' },
      text,
      date: next ? { day: next.slice(8, 10), month: monthName(next).slice(0, 3) } : null,
      exit: null,
    };
  });

  protected readonly checked = computed(() => {
    const usage = this.usage();
    if (this.block().kind !== 'on' || !usage?.lastRun) return null;
    return {
      vehicles: usage.vehiclesChecked,
      found: usage.newFines,
      fines: newFinesText(usage.newFines).replace(/^\d+ /, ''),
      month: monthName(usage.month),
    };
  });

  /** Só com a busca ligada: nos outros estados o que falta é outra coisa. */
  protected readonly missing = computed(() => {
    const block = this.block();
    const miss = block.kind === 'on' ? missingRenavam(block.settings) : null;
    if (!miss || miss.count <= 0) return null;
    return this.fixesCars() ? miss : { ...miss, ids: [] };
  });
}

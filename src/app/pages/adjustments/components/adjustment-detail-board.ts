import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { DockActionOffer } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { SheetAmount } from '../../../components/core/sheet-amount/sheet-amount';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import type { Adjustment } from '../../../types/adjustment.types';
import { brDate, brDateTime } from '../../../utils/adjustments-view';

/** O cartão do valor, como a página de hoje o decide. */
export interface AdjustmentHero {
  tone: 'orange' | 'green' | 'plain';
  kicker: string;
  text: string;
}

/**
 * Detalhe do ajuste no visual novo: o valor em cartão pintado com o Pix, o ajuste, o histórico e o
 * motorista. Só desenha; ler, atualizar e copiar o Pix continuam na página.
 */
@Component({
  selector: 'app-adjustment-detail-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrlPipe, Button, DockActionOffer, Icon, KvList, ListChevron, ListGroup, ListRow, PaintedCard,
    PersonNamePipe, RouterLink, SheetAmount,
  ],
  host: { class: 'block' },
  template: `
    @let a = adjustment();
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        @if (hero(); as h) {
          <app-painted-card [tone]="h.tone === 'plain' ? 'dark' : h.tone" data-adjustment-value-card [attr.data-tone]="h.tone">
            <span class="text-sm">{{ h.kicker }}</span>
            <app-sheet-amount class="text-white!" [cents]="a.amountCents" data-adjustment-amount />
            <span class="text-base text-pretty">{{ h.text }}</span>
            @if (canCopyPix()) {
              <button appButton="contrast" type="button" class="inline-flex min-h-12 self-start px-5" data-copy-pix
                appDockAction="Copiar Pix" [phase]="copying() ? 'busy' : 'idle'" [disabled]="copying()" (click)="copy.emit()">
                <app-icon name="copy" [size]="20" /> Copiar Pix
              </button>
            }
            @if (a.status === 'ISSUING') {
              <button appButton="contrast" type="button" class="inline-flex min-h-12 self-start px-5" data-refresh
                (click)="refresh.emit()">
                <app-icon name="refresh" [size]="20" /> Atualizar
              </button>
            }
          </app-painted-card>
        }

        <app-list-group heading="Ajuste" headInside flushTop data-card="adjustment">
          <dl appKvList dense>
            <div><dt>Motivo</dt><dd class="wrap-anywhere">{{ a.description }}</dd></div>
            <div><dt>Valor</dt><dd class="tabular-nums">{{ a.amountCents | brl }}</dd></div>
            <div><dt>Vencimento</dt><dd class="tabular-nums">{{ date(a.dueDate) }}</dd></div>
            <div><dt>Pagamento</dt><dd>Pix</dd></div>
            @if (a.paidAmountCents !== null && a.paidAmountCents !== a.amountCents) {
              <div><dt>Valor pago</dt><dd class="tabular-nums">{{ a.paidAmountCents | brl }}</dd></div>
            }
          </dl>
        </app-list-group>

        <app-list-group heading="Histórico" headInside flushTop data-card="history">
          <div data-adjustment-history>
            @for (h of history(); track $index) {
              <div appListRow>
                <span class="tile"><app-icon name="clock" [size]="20" /></span>
                <span class="t"><b class="whitespace-normal!">{{ h.label }}</b><small class="tabular-nums">{{ h.when }}</small></span>
              </div>
            } @empty {
              <p class="px-card py-2 text-base text-fg-muted">
                Criado{{ a.createdByName ? ' por ' + a.createdByName : '' }} em {{ dateTime(a.createdAt) }}
              </p>
            }
          </div>
        </app-list-group>
      </div>

      <div class="min-w-0 space-y-stack">
        <app-list-group heading="Motorista" headInside flushTop data-card="driver">
          <a appListRow data-link="driver" [routerLink]="['/motoristas', a.driverId]">
            <span class="tile"><app-icon name="driver" [size]="20" /></span>
            <span class="t">
              <b>{{ name() | personName }}</b>
              @if (a.driver?.licenseCategory; as category) {
                <small>CNH categoria {{ category }}</small>
              }
            </span>
            <app-list-chevron />
          </a>
          @if (a.driver; as driver) {
            <dl appKvList dense>
              @if (driver.phoneMasked) {
                <div><dt>Telefone</dt><dd class="tabular-nums">{{ driver.phoneMasked }}</dd></div>
              }
              <div>
                <dt>Outros ajustes</dt>
                <dd>{{ driver.otherAdjustments === 0 ? 'Nenhum' : driver.otherAdjustments + ' no histórico' }}</dd>
              </div>
            </dl>
          }
        </app-list-group>
      </div>
    </div>
  `,
})
export class AdjustmentDetailBoard {
  readonly adjustment = input.required<Adjustment>();
  readonly hero = input<AdjustmentHero | null>(null);
  readonly history = input<readonly { label: string; when: string }[]>([]);
  readonly canCopyPix = input(false);
  readonly copying = input(false);
  readonly copy = output<void>();
  readonly refresh = output<void>();

  protected readonly date = brDate;
  protected readonly dateTime = brDateTime;
  protected readonly name = computed(() => this.adjustment().driver?.name ?? this.adjustment().driverName);
}

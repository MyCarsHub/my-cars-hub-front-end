import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { type FormArray, ReactiveFormsModule } from '@angular/forms';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { ZeroClears } from '../../../components/form-field/zero-clears';
import { UiNext } from '../../../services/ui-next.service';
import { ITEMS_MAX } from '../maintenance-cost';
import {
  ITEM_NAME_MESSAGES,
  type ItemGroup,
  MONEY_HINT,
  QUANTITY_HINT,
  QUANTITY_MESSAGES,
  UNIT_PRICE_MESSAGES,
} from './maintenance-form-model';

/**
 * As peças da manutenção, uma linha cada. O `FormArray` e as contas são do formulário: aqui só se
 * mostra, e se pede para pôr ou tirar uma linha.
 */
@Component({
  selector: 'app-maintenance-items-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FieldBox, FieldControl, FormField, Icon, ReactiveFormsModule, ZeroClears],
  host: { class: 'block' },
  templateUrl: './maintenance-items-field.html',
})
export class MaintenanceItemsField {
  readonly items = input.required<FormArray<ItemGroup>>();
  /** O total de cada linha, na ordem delas. Muda a cada tecla, e é o que redesenha esta parte. */
  readonly totals = input.required<readonly string[]>();
  readonly subtotal = input('');

  readonly added = output<void>();
  readonly removed = output<number>();

  protected readonly next = inject(UiNext).on;
  protected readonly itemsMax = ITEMS_MAX;
  protected readonly nameMessages = ITEM_NAME_MESSAGES;
  protected readonly quantityMessages = QUANTITY_MESSAGES;
  protected readonly unitPriceMessages = UNIT_PRICE_MESSAGES;
  protected readonly moneyHint = MONEY_HINT;
  protected readonly quantityHint = QUANTITY_HINT;

  protected readonly row =
    'rounded-xl border border-edge p-4 space-y-3 lg:rounded-none lg:border-0 lg:border-b lg:border-edge-soft lg:p-0 lg:pb-3 lg:space-y-0 ' +
    'lg:grid lg:grid-cols-[minmax(0,1fr)_7rem_10rem_9rem_3.5rem] lg:gap-3 lg:items-start lg:[&_label]:sr-only';
  /** Celular: a peça em cima, quantidade, valor e o X embaixo. Com largura, tudo numa linha. */
  protected readonly nextRow =
    'grid grid-cols-[5.75rem_minmax(0,1fr)_2.75rem] items-start gap-x-2.5 gap-y-3 ' +
    '@lg:grid-cols-[minmax(0,1fr)_5.75rem_8.5rem_7.25rem_2.75rem]';
}

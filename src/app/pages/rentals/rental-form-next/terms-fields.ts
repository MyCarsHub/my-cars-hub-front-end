import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';

import { FieldBox } from '../../../components/form-field/field-box';
import { FormDate } from '../../../components/form-field/form-date';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { type FieldsLock, LockedFields } from '../../../components/form-field/locked-fields';
import type { SegmentedToggleOption } from '../../../components/segmented-toggle/segmented-toggle';
import type { RentalLateFineType } from '../../../types/rental.types';
import { applyPtBrMoneyMaskToControl } from '../../../utils/ptbr-money-mask';
import { CUSTOM_FUEL_MAX, FUEL_OPTIONS, FUEL_OTHER } from '../rental-create/cards/terms-rules';
import { ChoiceField } from './choice-field';
import { KmNumber } from './km-number';
import type { RentalGroup } from './rental-form-next';

/** Os textos que a página calcula para o cartão (as regras e as faixas são do servidor). */
export interface TermsTexts {
  readonly firstPayment: string;
  readonly firstPaymentTip: string;
  readonly fine: string;
  readonly interest: string;
  readonly legacyInterest: string | null;
}
export type TermsMessages = Readonly<
  Record<'firstPayment' | 'fine' | 'interest' | 'initialKm' | 'franchise' | 'extraKm', Readonly<Record<string, string>>>
>;

const INPUT = 'w-full border bg-surface-muted px-4 text-fg-body tabular-nums disabled:opacity-60';

/** Cartão Condições de pagamento: vencimento, atraso, quilometragem e combustível. */
@Component({
  selector: 'app-rf-terms',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoiceField, FieldBox, FieldControl, FormDate, FormField, KmNumber, LockedFields, ReactiveFormsModule],
  host: { class: '@container block space-y-7' },
  template: `
    <section class="space-y-3" aria-labelledby="rf-due">
      <h3 id="rf-due" class="text-base text-fg">Vencimento</h3>
      @if (locks()?.firstPayment; as l) {
      <app-locked-fields data-testid="first-payment-locked" [rows]="l.rows" [why]="l.why" />
      } @else {
      <div class="grid gap-x-4 gap-y-5 @lg:grid-cols-2">
        <app-form-date
          label="Primeira cobrança vence em"
          controlId="rental-first-payment"
          [required]="true"
          [hint]="texts().firstPayment"
          [tip]="texts().firstPaymentTip"
          [control]="group().controls.firstPaymentDate"
          [messages]="messages().firstPayment"
        />
      </div>
      }
    </section>

    <section class="space-y-3" aria-labelledby="rf-late">
      <h3 id="rf-late" class="text-base text-fg">Se atrasar</h3>
      @if (locks()?.late; as l) {
      <app-locked-fields data-testid="late-locked" [rows]="l.rows" [why]="l.why" />
      } @else {
      <div class="grid gap-x-4 gap-y-5 @lg:grid-cols-2" [formGroup]="group()">
        <div class="min-w-0 space-y-2">
          <app-rf-choice
            label="Multa"
            controlId="rental-late-fine-type"
            [required]="true"
            tip="Cobrada uma vez em cada cobrança paga com atraso. Em %, sobre o valor da cobrança; em R$, um valor fixo. Coloque 0 para não cobrar."
            [options]="fineOptions"
            [value]="fineType()"
            [locked]="locked()"
            (picked)="fineTypeChange.emit($event)"
          />
          <app-form-field
            controlId="rental-late-fine-value"
            [required]="true"
            [hint]="texts().fine"
            [control]="group().controls.lateFineValueInput"
            [messages]="messages().fine"
          >
            <!-- Dois campos, como hoje: o do percentual entrega número e o de reais, texto. -->
            @if (fineType() === 'FIXED') {
              <app-field-box prefix="R$">
                <input
                  appFieldControl
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="0,00"
                  aria-label="Multa em reais"
                  formControlName="lateFineValueInput"
                  (input)="money($event, 'lateFineValueInput')"
                  [class]="input"
                />
              </app-field-box>
            } @else {
              <app-field-box suffix="%">
                <input
                  appFieldControl
                  type="number"
                  min="0"
                  step="0.01"
                  inputmode="decimal"
                  placeholder="0"
                  aria-label="Multa em porcentagem"
                  formControlName="lateFineValueInput"
                  [class]="input + ' ' + noSpin"
                />
              </app-field-box>
            }
          </app-form-field>
        </div>

        <app-form-field
          label="Juros ao mês"
          controlId="rental-late-interest"
          tip="Cobrado por dia de atraso, proporcional ao mês. Coloque 0 para não cobrar."
          [hint]="texts().interest"
          [control]="group().controls.lateInterestPercent"
          [messages]="messages().interest"
          [describedByExtra]="texts().legacyInterest ? 'rental-legacy-interest-notice' : ''"
        >
          <app-field-box suffix="% ao mês" class="[&>input]:pr-24!">
            <input
              appFieldControl
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0,00"
              formControlName="lateInterestPercent"
              (input)="money($event, 'lateInterestPercent')"
              [class]="input"
            />
          </app-field-box>
          @if (texts().legacyInterest; as notice) {
            <p
              id="rental-legacy-interest-notice"
              data-testid="legacy-interest-notice"
              role="status"
              class="mt-1 text-sm text-amber-800 dark:text-amber-200"
            >
              {{ notice }}
            </p>
          }
        </app-form-field>
      </div>
      }
    </section>

    <section class="space-y-3" aria-labelledby="rf-km">
      <h3 id="rf-km" class="text-base text-fg">Quilometragem</h3>
      <div class="grid gap-x-4 gap-y-5 @lg:grid-cols-2" [formGroup]="group()">
        <app-form-field
          label="Km do carro na retirada"
          controlId="rental-initial-km"
          hint="Olhe no painel na hora da entrega."
          [required]="true"
          [control]="group().controls.initialKm"
          [messages]="messages().initialKm"
        >
          <app-field-box suffix="km">
            <input appFieldControl appKmNumber placeholder="0" formControlName="initialKm" [class]="input" />
          </app-field-box>
        </app-form-field>
        <app-rf-choice
          label="Limite de km"
          controlId="rental-km-limit"
          tip="Com limite, cada km rodado acima do limite do dia pode ser cobrado no fim. O limite e o preço do km vão escritos no contrato."
          [options]="limitOptions"
          [value]="limited()"
          [locked]="locked()"
          (picked)="setLimit($event)"
        />
        <!-- Escondido, nunca desmontado: montar o campo revalida e apagaria a recusa do servidor. -->
        <div [class.hidden]="!limited()">
          <app-form-field
            label="Limite por dia"
            controlId="rental-franchise-km"
            hint="Vazio ou 0 fica sem limite."
            [control]="group().controls.franchiseKm"
            [messages]="messages().franchise"
          >
            <app-field-box suffix="km">
              <input appFieldControl appKmNumber placeholder="0" formControlName="franchiseKm" [class]="input" />
            </app-field-box>
          </app-form-field>
        </div>
        @if (locks()?.extraKm; as l) {
          @if (l.rows.length) {
            <app-locked-fields data-testid="extra-km-locked" [rows]="l.rows" [why]="l.why" />
          }
        } @else if (limited()) {
          @if (hasLimit()) {
            <app-form-field
              label="Cada km a mais custa"
              controlId="rental-extra-km-price"
              hint="Vai escrito no contrato."
              [control]="group().controls.extraKmPriceReais"
              [messages]="messages().extraKm"
            >
              <app-field-box prefix="R$">
                <input
                  appFieldControl
                  type="text"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="0,00"
                  formControlName="extraKmPriceReais"
                  (input)="money($event, 'extraKmPriceReais')"
                  [class]="input"
                />
              </app-field-box>
            </app-form-field>
          }
        }
      </div>
    </section>

    <section class="space-y-3" aria-labelledby="rf-fuel">
      <h3 id="rf-fuel" class="text-base text-fg">Combustível</h3>
      <div class="grid gap-x-4 gap-y-5 @lg:grid-cols-2">
        <app-form-field
          label="Na devolução, o tanque deve estar"
          controlId="rental-return-fuel"
          [control]="ownRule() ? null : group().controls.returnFuelPolicy"
        >
          <app-field-box select>
            <select
              appFieldControl
              class="w-full border bg-surface-muted px-4 text-fg-body disabled:opacity-60 has-[option[value='']:checked]:text-fg-subtle"
              [disabled]="locked()"
              [value]="fuelChoice()"
              (change)="setFuel(choice.value)"
              #choice
            >
              <option value="" [selected]="fuelChoice() === ''">Selecione</option>
              @for (option of fuelOptions; track option) {
                <option [value]="option" [selected]="fuelChoice() === option">{{ option }}</option>
              }
              <option [value]="other" [selected]="ownRule()">Outra regra</option>
            </select>
          </app-field-box>
        </app-form-field>
        @if (ownRule()) {
          <app-form-field
            label="Qual regra?"
            controlId="rental-return-fuel-rule"
            hint="Vai escrita no contrato."
            [control]="group().controls.returnFuelPolicy"
          >
            <input
              appFieldControl
              type="text"
              autocomplete="off"
              placeholder="Ex.: devolver com 1/4 do tanque"
              [attr.maxlength]="fuelMax"
              [formControl]="group().controls.returnFuelPolicy"
              class="w-full border bg-surface-muted px-4 text-fg-body disabled:opacity-60"
            />
          </app-form-field>
        }
      </div>
    </section>
  `,
})
export class TermsFields {
  readonly group = input.required<RentalGroup>();
  readonly fineType = input.required<RentalLateFineType>();
  /** Franquia maior que zero: só então o preço do km a mais existe e vale. */
  readonly hasLimit = input(false);
  /** O valor de `returnFuelPolicy`: uma das três regras prontas ou um texto livre. */
  readonly fuel = input('');
  readonly texts = input.required<TermsTexts>();
  readonly messages = input.required<TermsMessages>();
  readonly locked = input(false);
  /** The parts read as text by who does not change charges. */
  readonly locks = input<{
    readonly firstPayment: FieldsLock | null;
    readonly late: FieldsLock;
    readonly extraKm: FieldsLock;
  } | null>(null);

  readonly fineTypeChange = output<RentalLateFineType>();

  protected readonly input = INPUT;
  protected readonly noSpin =
    '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';
  protected readonly fuelOptions = FUEL_OPTIONS;
  protected readonly other = FUEL_OTHER;
  protected readonly fuelMax = CUSTOM_FUEL_MAX;
  protected readonly fineOptions: readonly SegmentedToggleOption<RentalLateFineType>[] = [
    { value: 'PERCENT', label: '%' },
    { value: 'FIXED', label: 'R$' },
  ];
  protected readonly limitOptions: readonly SegmentedToggleOption<boolean>[] = [
    { value: false, label: 'Sem limite' },
    { value: true, label: 'Com limite por dia' },
  ];

  /** O servidor recusou a franquia: o campo abre, senão o motivo ficaria escondido. */
  readonly limitRefused = input(false);
  /** Segue a franquia, mas não fecha enquanto a pessoa apaga o número para digitar outro. */
  protected readonly limited = linkedSignal<boolean, boolean>({
    source: () => this.hasLimit() || this.limitRefused(),
    computation: (has, previous) => has || (previous?.value ?? false),
  });

  private readonly wroteRule = signal(false);
  protected readonly ownRule = computed(
    () => this.wroteRule() || (this.fuel() !== '' && !(FUEL_OPTIONS as readonly string[]).includes(this.fuel())),
  );
  protected readonly fuelChoice = computed(() => (this.ownRule() ? FUEL_OTHER : this.fuel()));

  protected setLimit(on: boolean): void {
    this.limited.set(on);
    if (on) return;
    const { franchiseKm } = this.group().controls;
    franchiseKm.setValue(null);
    franchiseKm.markAsDirty();
  }

  protected setFuel(value: string): void {
    const own = value === FUEL_OTHER;
    this.wroteRule.set(own);
    const { returnFuelPolicy } = this.group().controls;
    returnFuelPolicy.setValue(own ? '' : value);
    returnFuelPolicy.markAsDirty();
  }

  protected money(event: Event, name: 'lateFineValueInput' | 'lateInterestPercent' | 'extraKmPriceReais'): void {
    applyPtBrMoneyMaskToControl(event, this.group().controls[name]);
  }
}

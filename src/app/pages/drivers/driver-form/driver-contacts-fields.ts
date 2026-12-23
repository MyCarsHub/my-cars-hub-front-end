import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { ReactiveFormsModule, Validators } from '@angular/forms';

import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { UiNext } from '../../../services/ui-next.service';
import { CONTACT_RELATIONSHIP_OPTIONS, MAX_THIRD_PARTY_CONTACTS } from '../../../types/driver.types';
import { ExtraRow } from '../../vehicles/components/vehicle-extra-blocks/extra-row';
import { ThirdPartyContactGroup, onlyDigits } from './driver-contact-group';
import { DRIVER_FORM_MESSAGES } from './driver-form-messages';

/**
 * Os contatos de terceiros do motorista, no cadastro e na edição: até 3 blocos, na ordem em que o
 * detalhe os mostra. A lista (e a máscara de cada telefone) é do formulário; aqui só se escreve nela.
 */
@Component({
  selector: 'app-driver-contacts-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExtraRow, FieldBox, FieldControl, FormField, ReactiveFormsModule],
  // `contents`: os blocos são filhos do espaçamento do cartão de quem usa; no visual novo o cartão
  // não espaça, e o espaço entre as pessoas é daqui.
  host: { class: 'contents next:block next:space-y-6' },
  template: `
    @if (!next()) {
      <p class="text-sm text-fg-muted">
        Pessoas de referência do motorista — até {{ max }} contatos, exibidos no detalhe na ordem em
        que forem adicionados.
      </p>
    }

    @for (group of groups(); track group; let i = $index) {
      <div
        class="rounded-xl border border-edge bg-surface-muted p-4 space-y-4 next:@container next:rounded-none next:border-0 next:bg-transparent next:p-0"
        role="group"
        [attr.aria-label]="'Contato ' + (i + 1)"
        [attr.data-contact-block]="i"
      >
        <div class="flex items-center justify-between gap-3">
          <p class="text-sm font-semibold text-fg-body next:text-base next:font-medium next:text-fg">Contato {{ i + 1 }}</p>
          <button
            type="button"
            (click)="removed.emit(i)"
            [disabled]="disabled()"
            [attr.aria-label]="'Remover contato ' + (i + 1)"
            class="inline-flex items-center px-3 min-h-[44px] rounded-lg text-sm font-medium
                   text-fg-muted hover:text-rose-700 dark:hover:text-rose-300
                   focus-visible:outline focus-visible:outline-2
                   focus-visible:outline-primary-600 disabled:opacity-60
                   disabled:cursor-not-allowed next:-mr-3 next:text-base"
          >
            Remover
          </button>
        </div>

        <div [class]="next() ? 'grid gap-5 @lg:grid-cols-2' : 'grid grid-cols-1 md:grid-cols-2 gap-4'">
          <app-form-field
            [class]="next() ? '@lg:col-span-2' : ''"
            label="Nome completo"
            [controlId]="'motorista-contato-terceiro-nome-' + i"
            [required]="true"
            [control]="group.controls.fullName"
            [messages]="messages.contactName"
          >
            <input
              appFieldControl
              type="text"
              placeholder="Ex: Maria da Silva"
              maxlength="180"
              [formControl]="group.controls.fullName"
              [class]="field"
            />
          </app-form-field>

          <app-form-field
            label="Telefone"
            [controlId]="'motorista-contato-terceiro-telefone-' + i"
            [required]="true"
            [control]="group.controls.phone"
            [messages]="messages.phone"
          >
            <input
              appFieldControl
              type="tel"
              inputmode="numeric"
              placeholder="(11) 98765-4321"
              maxlength="30"
              [value]="phones()[i]"
              [disabled]="disabled()"
              (beforeinput)="onlyDigits($event)"
              (input)="phoneTyped.emit({ index: i, event: $event })"
              class="w-full bg-surface rounded-xl border px-4 py-3 next:bg-surface-muted
                     focus:outline-none focus:ring-2 focus:ring-primary-500/20
                     focus:border-primary-500 transition-colors disabled:opacity-60"
            />
          </app-form-field>

          <app-form-field
            label="Grau de parentesco"
            [controlId]="'motorista-contato-terceiro-parentesco-' + i"
            [required]="relationshipRequired(group)"
            [control]="group.controls.relationship"
            [messages]="messages.relationship"
          >
            <app-field-box select>
              <select appFieldControl [formControl]="group.controls.relationship" [class]="select">
                <option value="">Selecione</option>
                @for (opt of relationships; track opt.value) {
                  <option [value]="opt.value">{{ opt.label }}</option>
                }
              </select>
            </app-field-box>
          </app-form-field>
        </div>
      </div>
    }

    @if (next()) {
      @if (groups().length < max) {
        <app-extra-row
          icon="users"
          [title]="groups().length ? 'Outra pessoa' : 'Pessoa de referência'"
          [detail]="'Nome, telefone e parentesco. Até ' + max"
          label="Adicionar contato"
          [disabled]="disabled()"
          (toggled)="added.emit()"
        />
      }
    } @else {
      <button
        type="button"
        (click)="added.emit()"
        [disabled]="disabled() || groups().length >= max"
        class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5
               min-h-[44px] rounded-xl border border-edge text-sm font-medium
               text-fg-soft hover:bg-surface-muted disabled:opacity-60
               disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2
               focus-visible:outline-primary-600"
      >
        + Adicionar contato
      </button>
    }
    @if (groups().length >= max) {
      <p class="text-xs text-fg-subtle next:text-sm">Limite de {{ max }} contatos atingido.</p>
    }
  `,
})
export class DriverContactsFields {
  /** Lista nova a cada adicionar e remover: o `FormArray` muda por dentro e não avisaria. */
  readonly groups = input.required<readonly ThirdPartyContactGroup[]>();
  /** O telefone de cada bloco com a máscara; o controle guarda só os números. */
  readonly phones = input.required<readonly string[]>();
  readonly disabled = input(false);

  readonly added = output<void>();
  readonly removed = output<number>();
  readonly phoneTyped = output<{ index: number; event: Event }>();

  protected readonly next = inject(UiNext).on;
  protected readonly max = MAX_THIRD_PARTY_CONTACTS;
  protected readonly relationships = CONTACT_RELATIONSHIP_OPTIONS;
  protected readonly messages = DRIVER_FORM_MESSAGES;
  protected readonly onlyDigits = onlyDigits;
  protected readonly field =
    'w-full bg-surface border rounded-xl px-4 py-3 text-fg-body next:bg-surface-muted ' +
    'focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors disabled:opacity-60';

  /** Sem escolha, o "Selecione" tem o cinza de um exemplo. */
  protected readonly select = `${this.field} next:has-[option[value='']:checked]:text-fg-subtle`;

  /**
   * Required mark of a contact's relationship follows its validator: a legacy contact (saved
   * before the field existed) only gets `Validators.required` once it is edited (`contactGroup`).
   */
  protected relationshipRequired(group: ThirdPartyContactGroup): boolean {
    return group.controls.relationship.hasValidator(Validators.required);
  }
}

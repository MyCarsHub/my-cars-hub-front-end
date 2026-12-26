import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  model,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';

import { Icon } from '../../../../components/core/icon/icon';
import type { IconName } from '../../../../components/core/icon/icon-set';
import type { ListedInviteRole } from '../../../../types/invite.types';
import type { AccessOptions } from '../../../../types/staff-access-options.types';
import { BLOCK, PAPER, PAPER_SOFT, startLook } from './access-look';
import { accessSentence } from './access-set';

/** "Do zero": no starting point of the server. */
export const FROM_ZERO = '';

interface Choice {
  readonly value: string;
  readonly icon: IconName;
  readonly label: string;
  readonly line: string;
}

const ROLES: readonly (Choice & { readonly value: ListedInviteRole; readonly team?: true })[] = [
  {
    value: 'MANAGER',
    icon: 'shield',
    label: 'Gerenciador',
    line: 'Faz tudo, menos a assinatura',
    team: true,
  },
  {
    value: 'STAFF',
    icon: 'users',
    label: 'Equipe',
    line: 'Você escolhe o que ela pode',
    team: true,
  },
  { value: 'DRIVER', icon: 'key', label: 'Motorista', line: 'Vê só o aluguel dele' },
  { value: 'VEHICLE_OWNER', icon: 'car', label: 'Proprietário', line: 'Acompanha os carros dele' },
];

let nextId = 0;

/**
 * Who the person will be in the company and, for Equipe, the set the permissions start from. The
 * starting points and their names come from the server.
 */
@Component({
  selector: 'app-role-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, NgTemplateOutlet],
  host: { class: 'block' },
  template: `
    <fieldset class="grid gap-2">
      <legend class="sr-only">{{ legend() }}</legend>
      @for (choice of roles(); track choice.value) {
        @let on = role() === choice.value;
        <div [class]="on ? paper : block" [attr.data-role-choice]="choice.value">
          <ng-container
            [ngTemplateOutlet]="option"
            [ngTemplateOutletContext]="{ $implicit: choice, name: id, on, start: false }"
          />
          @if (on && choice.value === 'STAFF' && options()) {
            <fieldset class="px-2 pb-2">
              <legend class="px-2 pb-1 text-sm" [class]="soft">Começar de</legend>
              @for (point of starts(); track point.value) {
                <ng-container
                  [ngTemplateOutlet]="option"
                  [ngTemplateOutletContext]="{
                    $implicit: point,
                    name: id + '-start',
                    on: start() === point.value,
                    start: true,
                  }"
                />
              }
            </fieldset>
          }
        </div>
      }
    </fieldset>

    <ng-template #option let-choice let-name="name" let-on="on" let-start="start">
      <label
        class="press flex min-h-14 cursor-pointer items-center gap-3 rounded-3xl px-3 py-2 has-[:focus-visible]:ring-2
               has-[:focus-visible]:ring-primary-400 has-[:focus-visible]:ring-inset"
        [class.bg-black/5]="on && start"
        [attr.data-start]="start ? choice.value : null"
      >
        <input
          type="radio"
          class="sr-only"
          [name]="name"
          [value]="choice.value"
          [checked]="on"
          (change)="pick(choice.value, start)"
        />
        <span
          class="grid size-10 shrink-0 place-items-center rounded-full"
          [class]="disc(on, start)"
        >
          <app-icon [name]="choice.icon" [size]="20" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-base leading-tight">{{ choice.label }}</span>
          <span class="block text-sm" [class]="on || start ? soft : 'text-fg-muted'">{{
            choice.line
          }}</span>
        </span>
        <span
          class="grid size-6 shrink-0 place-items-center rounded-full"
          [class]="on ? 'bg-emerald-700 text-white' : 'ring-1 ring-inset ring-current opacity-50'"
          aria-hidden="true"
        >
          @if (on) {
            <app-icon name="check" [size]="16" />
          }
        </span>
      </label>
    </ng-template>
  `,
})
export class RoleChoice {
  readonly role = model.required<ListedInviteRole | null>();
  readonly start = model.required<string | null>();
  readonly options = input<AccessOptions | null>(null);
  readonly legend = input.required<string>();
  /** Only Gerenciador and Equipe: the two a person can be moved between. */
  readonly teamOnly = input(false, { transform: booleanAttribute });
  /** What the person is now, said in place of the description. */
  readonly today = input<string | null>(null);

  protected readonly id = `role-choice-${++nextId}`;
  protected readonly paper = PAPER;
  protected readonly soft = PAPER_SOFT;
  protected readonly block = BLOCK + ' text-fg';

  protected readonly roles = computed<readonly Choice[]>(() =>
    ROLES.filter((choice) => choice.team || !this.teamOnly()).map((choice) =>
      choice.value === this.today() ? { ...choice, line: 'Perfil de hoje' } : choice,
    ),
  );
  protected readonly starts = computed<readonly Choice[]>(() => {
    const options = this.options();
    if (!options) return [];
    return [
      ...options.startingPoints.map(({ name, permissions }) => {
        const { icon, line } = startLook(name);
        const said = accessSentence(options.permissions, permissions);
        return { value: name, icon, label: name, line: line ?? said };
      }),
      { value: FROM_ZERO, icon: 'plus', label: 'Do zero', line: 'Você libera uma a uma' },
    ];
  });

  protected disc(on: boolean, start: boolean): string {
    if (start) return 'bg-white text-black dark:bg-black/5';
    return on ? 'bg-black text-white' : 'bg-fg/[0.08] text-fg';
  }

  protected pick(value: string, start: boolean): void {
    if (start) this.start.set(value);
    else this.role.set(ROLES.find((choice) => choice.value === value)?.value ?? null);
  }
}

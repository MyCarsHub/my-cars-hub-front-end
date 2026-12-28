import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';

import { ListPillSelect, PILL } from '../../../components/lists/list-toolbar/list-pill-select';
import { ListSearchField } from '../../../components/lists/list-toolbar/list-search-field';
import { ListSummary, ListToolbar } from '../../../components/lists/list-toolbar/list-toolbar';
import { ACCESS_OPTIONS, AccessFilter, STATUS_OPTIONS, StatusFilter } from './members.model';

/**
 * O alto da aba Pessoas, na mesma ordem e no mesmo tamanho do da aba Atividade: situação e busca,
 * os quatro cartões (projetados aqui) e os chips de perfil. O estado é da página.
 */
@Component({
  selector: 'app-members-toolbar-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ListPillSelect, ListSearchField, ListSummary, ListToolbar],
  host: { class: 'block space-y-stack max-sm:space-y-4 min-w-0' },
  template: `
    <div data-members-top class="flex items-center gap-2">
      <app-list-pill-select
        data-members-status
        [class]="pill()"
        label="Situação"
        everything="Situação: todas"
        [options]="statusOptions"
        [value]="status()"
        (picked)="status.set($event)"
      />
      <app-list-search-field
        fieldId="members-search"
        label="Buscar por nome ou e-mail"
        placeholder="Nome ou e-mail"
        [value]="query()"
        [shares]="true"
        (typed)="query.set($event)"
      />
    </div>

    <app-list-toolbar
      [search]="false"
      [statusOptions]="alone() ? null : accessOptions()"
      [status]="access()"
      statusLabel="Perfil"
      (statusChange)="access.set($event)"
      [filtersActive]="anyFilter()"
      (clearFilters)="cleared.emit()"
      [resultCount]="anyFilter() ? results() : null"
    >
      <div listSummary><ng-content /></div>
    </app-list-toolbar>
  `,
})
export class MembersToolbarNext {
  readonly query = model.required<string>();
  readonly access = model.required<AccessFilter>();
  readonly status = model.required<StatusFilter>();
  readonly anyFilter = input(false);
  /** How many lines the filters left on the list. */
  readonly results = input<number | null>(null);
  /** Só uma pessoa: não há perfis a separar. A linha de cima fica, para as abas não pularem. */
  readonly alone = input(false);
  readonly cleared = output<void>();

  readonly accessOptions = input(ACCESS_OPTIONS);
  /** "Todos" é o próprio "Situação: todas". */
  protected readonly statusOptions = STATUS_OPTIONS.filter((option) => option.value !== '');

  private readonly field = viewChild(ListSearchField);
  /** No celular, a busca aberta precisa da linha inteira. */
  protected readonly pill = computed(
    () => `${PILL} md:basis-52 ${this.field()?.open() ? 'grow-0 invisible' : 'grow'}`,
  );
}

import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';

import { FilterButton, FilterSheet } from '../../../components/core/filter-sheet/filter-sheet';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { ACCESS_OPTIONS, AccessFilter, STATUS_OPTIONS, StatusFilter } from './members.model';

/** Busca, Filtros (situação, em rascunho) e os chips de perfil. O estado é da página. */
@Component({
  selector: 'app-members-toolbar-next',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FilterButton, FilterSheet, FilterChipGroup],
  host: { class: 'block space-y-3 min-w-0' },
  template: `
    <div class="flex items-center gap-2">
      <label for="members-search" class="sr-only">Buscar por nome ou e-mail</label>
      <input
        id="members-search"
        type="search"
        autocomplete="off"
        placeholder="Nome ou e-mail"
        [value]="query()"
        (input)="onSearch($event)"
        class="flex-1 min-w-0 lg:max-w-sm min-h-11 px-4 rounded-button bg-surface border border-edge-field
               text-base lg:text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary-400"
      />
      <app-filter-button [count]="status() ? 1 : 0" (pressed)="openFilters()" />
    </div>

    <app-filter-chip-group
      ariaLabel="Perfil"
      [scrollable]="true"
      [options]="accessOptions"
      [value]="access()"
      (selectionChange)="access.set($event)"
    />

    @if (anyFilter()) {
      <button
        type="button"
        data-clear-filters
        (click)="cleared.emit()"
        class="min-h-11 px-1 text-sm font-semibold text-primary-700 dark:text-primary-400 rounded-lg
               focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      >
        Limpar filtros
      </button>
    }

    @if (open()) {
      <app-filter-sheet
        applyLabel="Ver resultado"
        (cleared)="draft.set('')"
        (applied)="status.set(draft())"
        (closed)="open.set(false)"
      >
        <div class="space-y-2">
          <p class="m-0 text-sm font-semibold text-fg">Situação</p>
          <app-filter-chip-group
            ariaLabel="Situação"
            [options]="statusOptions"
            [value]="draft()"
            (selectionChange)="draft.set($event)"
          />
        </div>
      </app-filter-sheet>
    }
  `,
})
export class MembersToolbarNext {
  readonly query = model.required<string>();
  readonly access = model.required<AccessFilter>();
  readonly status = model.required<StatusFilter>();
  readonly anyFilter = input(false);
  readonly cleared = output<void>();

  protected readonly accessOptions = ACCESS_OPTIONS;
  protected readonly statusOptions = STATUS_OPTIONS;
  protected readonly open = signal(false);
  protected readonly draft = linkedSignal(() => this.status());

  protected openFilters(): void {
    this.draft.set(this.status());
    this.open.set(true);
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }
}

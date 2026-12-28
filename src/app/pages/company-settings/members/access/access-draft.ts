import { type WritableSignal, computed, signal } from '@angular/core';

import type {
  AccessLevel,
  AccessOption,
  AccessOptions,
  AccessSet,
  GivenAccess,
} from '../../../../types/staff-access-options.types';
import {
  areasOf,
  changesBetween,
  completeSet,
  countLevels,
  groupsOf,
  joinWords,
  leastAccess,
  withAct,
  withLevel,
  type AccessChange,
} from './access-set';

/** The server refuses a longer name. */
export const ACCESS_NAME_MAX = 60;

/** Where the draft comes from: a starting point, nothing at all, or what the person has today. */
export interface AccessSource {
  readonly name: string;
  readonly permissions: AccessSet;
}

/** The access being put together: its name, its levels and what is different from where it began. */
export class AccessDraft {
  readonly areas: readonly AccessOption[];
  readonly groups: ReturnType<typeof groupsOf>;
  readonly permissions: readonly AccessOption[];
  /** `null` = "Do zero". There is nothing to undo to, so no change is counted. */
  readonly source: AccessSource | null;

  readonly name: WritableSignal<string>;
  readonly set: WritableSignal<AccessSet>;
  /** The name was asked for and is empty. */
  readonly nameMissing = signal(false);
  /** What moved together with the last choice, in words. */
  readonly along = signal('');

  readonly count = computed(() => countLevels(this.areas, this.set()));
  readonly changes = computed<readonly AccessChange[]>(() =>
    this.source ? this.changesFrom(this.source) : [],
  );
  readonly changesLabel = computed(() => {
    const total = this.changes().length;
    return total === 1 ? '1 mudança' : `${total} mudanças`;
  });
  /** Nothing is seen and nothing is changed: the server would take it, and it would be no access. */
  readonly empty = computed(() => this.count().none === this.count().total);

  constructor(options: AccessOptions, source: AccessSource | null) {
    this.permissions = options.permissions;
    this.areas = areasOf(options.permissions);
    this.groups = groupsOf(options.permissions);
    this.source = source && {
      name: source.name,
      permissions: completeSet(options.permissions, source.permissions),
    };
    // Created with their values, never `set` here: a draft is built inside a `computed`.
    this.name = signal(this.source?.name ?? '');
    this.set = signal(this.source?.permissions ?? leastAccess(this.permissions));
  }

  /** What is different from another access, the name included. */
  changesFrom(source: AccessSource): readonly AccessChange[] {
    const before = source.name.trim();
    const now = this.name().trim();
    const renamed =
      before && now !== before
        ? [{ key: 'name', name: 'Nome do acesso', from: before, to: now, gains: true }]
        : [];
    return [...renamed, ...changesBetween(this.permissions, source.permissions, this.set())];
  }

  choose(area: AccessOption, level: AccessLevel): void {
    const { set, moved } = withLevel(this.permissions, this.set(), area.key, level);
    this.set.set(set);
    this.along.set(
      moved.length > 0 ? `Mudou junto: ${joinWords(moved.map((option) => option.name))}.` : '',
    );
  }

  toggle(act: AccessOption, on: boolean): void {
    this.along.set('');
    this.set.update((set) => withAct(this.permissions, set, act, on));
  }

  rename(name: string): void {
    this.name.set(name);
    if (name.trim()) this.nameMissing.set(false);
  }

  undo(): void {
    this.name.set(this.source?.name ?? '');
    this.set.set(this.source?.permissions ?? leastAccess(this.permissions));
    this.nameMissing.set(false);
    this.along.set('');
  }

  /** The access as the server takes it, or `null` with the missing name marked on the screen. */
  given(): GivenAccess | null {
    const accessName = this.name().trim();
    this.nameMissing.set(!accessName);
    return accessName ? { accessName, permissions: this.set() } : null;
  }
}

import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { EnvironmentProviders, Provider, Type, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Subject } from 'rxjs';
import { type Mock, expect } from 'vitest';

import { lookProviders } from '../../services/ui-next.testing';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';

/** Test: opens a list page at `url` ("/lista?status=PAID"), with the new look on unless `newLook` is false. */
export async function openListPage(
  page: Type<unknown>,
  url: string,
  providers: (Provider | EnvironmentProviders)[],
  newLook = true,
) {
  TestBed.configureTestingModule({
    providers: [
      ...lookProviders(newLook),
      provideRouter([
        { path: 'lista', component: page },
        { path: '**', children: [] },
      ]),
      ...providers,
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const settle = async (): Promise<void> => {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  await settle();
  const el = harness.routeNativeElement as HTMLElement;
  const openMenu = (row: number): HTMLElement[] => {
    el.querySelectorAll<HTMLElement>('[data-card] app-actions-menu button')[row].click();
    TestBed.tick();
    return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  };
  return {
    harness,
    el,
    settle,
    router: TestBed.inject(Router),
    tab: (name: string) => buttonNamed(el, 'app-filter-chip-group', name),
    kpi: (key: string) => el.querySelector<HTMLElement>(`[data-kpi="${key}"]`)!,
    openMenu,
    /** The words of a row's menu; `click` picks one of them. */
    menuOf: (row: number) => openMenu(row).map((item) => item.textContent!.trim()),
    pick: async (row: number, words: string) => {
      openMenu(row)
        .find((item) => item.textContent!.trim() === words)!
        .click();
      await settle();
    },
  };
}

export type OpenedList = Awaited<ReturnType<typeof openListPage>>;

/** The buttons of the dialog that is open. */
export function dialogButtons(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button, [role="dialog"] button')];
}

/** Presses `words` in the open dialog. */
export async function confirmDialog(opened: OpenedList, words: string): Promise<void> {
  dialogButtons()
    .find((b) => b.textContent!.trim() === words)!
    .click();
  await opened.settle();
}

/**
 * The guard of a write (`RecordWrites.answer`): the person left the list before the answer. A lost
 * one is told once, with the name of the record; a good one does nothing on the page of now.
 * `send`: opens the list, confirms the action and gives the request on its way.
 */
export async function expectAnswerAfterLeaving(
  send: () => Promise<{
    opened: OpenedList;
    notify: { success: Mock; error: Mock };
    answer: Subject<unknown>;
  }>,
  told: RegExp,
): Promise<void> {
  const lost = await send();
  await lost.opened.harness.navigateByUrl('/outra');
  lost.answer.error(new HttpErrorResponse({ status: 0 }));
  expect(lost.notify.error).toHaveBeenCalledTimes(1);
  expect(lost.notify.error.mock.calls[0][0]).toMatch(told);

  TestBed.resetTestingModule();
  const good = await send();
  await good.opened.harness.navigateByUrl('/outra');
  good.answer.next(undefined);
  good.answer.complete();
  expect(good.notify.success).not.toHaveBeenCalled();
}

/**
 * The list failed with a filter on: the total of the filter before is not said, and trying again
 * reads the numbers above (`numbers`) too.
 */
export async function expectFailedList(
  { el, settle }: OpenedList,
  error: WritableSignal<string | null>,
  numbers: Mock,
): Promise<void> {
  const results = () => el.querySelector('[data-list-results]')!.textContent!;
  expect(results()).toMatch(/\d/);
  error.set('Não foi possível carregar.');
  await settle();
  expect(results()).not.toMatch(/\d/);
  numbers.mockClear();
  buttonNamed(el, 'app-data-list', 'Tentar').click();
  await settle();
  expect(numbers).toHaveBeenCalled();
}

/** Every request behind the numbers has its failure owned: a dash, never a notice for each. */
export function expectOwnedErrors(query: Mock): void {
  expect(query).toHaveBeenCalled();
  for (const args of query.mock.calls) {
    const context: unknown = args.at(-1);
    expect(context instanceof HttpContext && context.get(OWNED_HTTP_ERRORS)).toBe(true);
  }
}

/** Beside a list with another filter on, the counts of the tabs would lie. */
export function expectTabsWithoutCounts(el: HTMLElement): void {
  const tabs = [...el.querySelectorAll('app-filter-chip-group button')];
  expect(tabs.length).toBeGreaterThan(1);
  expect(tabs.map((b) => b.textContent).join(' ')).not.toMatch(/\d/);
}

function buttonNamed(el: ParentNode, scope: string, words: string): HTMLElement {
  return [...el.querySelectorAll<HTMLElement>(`${scope} button`)].find((b) =>
    b.textContent!.includes(words),
  )!;
}

/**
 * The recipe of every list: this order, four cards, one orange action, nothing nested.
 * `create`: where the orange action goes; `null` = it is a button that asks something first.
 */
export function expectListRecipe(el: HTMLElement, create: string | null): void {
  const order = ['h1', '[data-list-top]', 'app-list-kpis', 'app-filter-chip-group', 'app-data-list'];
  order
    .map((s) => el.querySelector(s)!)
    .reduce((a, b) => {
      expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      return b;
    });
  expect(el.querySelectorAll('[data-kpi]')).toHaveLength(4);
  expect(el.querySelector('app-list-create a, app-list-create button')!.getAttribute('href')).toBe(create);
  expect(el.querySelector('a a, a button, button a, button button')).toBeNull();
  expect(el.textContent).not.toMatch(/[·•]/);
}

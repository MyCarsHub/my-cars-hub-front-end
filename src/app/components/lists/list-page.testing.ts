import { EnvironmentProviders, Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { expect } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';

/** Test: opens a list page with the new look on, at `url` ("/lista?status=PAID"). */
export async function openListPage(
  page: Type<unknown>,
  url: string,
  providers: (Provider | EnvironmentProviders)[],
) {
  TestBed.configureTestingModule({
    providers: [
      provideUiNextOn(),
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

/** The buttons of the dialog that is open. */
export function dialogButtons(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button, [role="dialog"] button')];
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

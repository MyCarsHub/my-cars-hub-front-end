import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { ListLoad } from './list-load';

type Answer = { content: unknown[]; total: number; size: number };

@Component({ template: '' })
class Page {
  readonly page = signal(0);
  readonly answers: Subject<Answer>[] = [];
  readonly answered = vi.fn();
  readonly totals = vi.fn();
  readonly list = new ListLoad<Answer>({
    page: this.page,
    request: () => {
      const answer = new Subject<Answer>();
      this.answers.push(answer);
      return answer;
    },
    readFilters: () => undefined,
    filters: () => ({}),
    loadTotals: this.totals,
    answered: this.answered,
  });
}

afterEach(() => TestBed.resetTestingModule());

describe.each(LOOKS)('ListLoad, $look', ({ next }) => {
  function open() {
    TestBed.configureTestingModule({ providers: [provideRouter([]), ...lookProviders(next)] });
    const fixture = TestBed.createComponent(Page);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance };
  }

  it('a new request drops the one before: its late answer changes nothing', () => {
    const { page } = open();
    page.list.start();
    page.list.reload(1);
    const [first, second] = page.answers;
    expect(first.observed).toBe(false);
    first.next({ content: [1], total: 1, size: 20 });
    expect(page.answered).not.toHaveBeenCalled();
    second.next({ content: [1], total: 21, size: 20 });
    expect(page.answered).toHaveBeenCalledTimes(1);
  });

  it('leaving the page drops the request on its way', () => {
    const { fixture, page } = open();
    page.list.start();
    fixture.destroy();
    expect(page.answers[0].observed).toBe(false);
  });

  it('trying again asks for the numbers too: they failed with the list', () => {
    const { page } = open();
    page.list.start();
    page.answers[0].error(new Error('500'));
    page.totals.mockClear();
    page.list.retry();
    expect(page.answers).toHaveLength(2);
    expect(page.totals).toHaveBeenCalledTimes(next ? 1 : 0);
  });

  it('only the new look asks for the numbers', () => {
    const { page } = open();
    page.list.start();
    expect(page.totals).toHaveBeenCalledTimes(next ? 1 : 0);
  });
});

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ListCount } from './list-count';

function text(total: number | null, totalPages = 1, quiet = false): string {
  const fixture = TestBed.createComponent(ListCount);
  fixture.componentRef.setInput('total', total);
  fixture.componentRef.setInput('totalPages', totalPages);
  fixture.componentRef.setInput('noun', ['apólice', 'apólices']);
  fixture.componentRef.setInput('quiet', quiet);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent!.trim();
}

describe('ListCount', () => {
  it('says how many there are, when they all are on screen', () => {
    expect(text(1)).toBe('1 apólice');
    expect(text(1234)).toBe('1.234 apólices');
  });

  it('is silent with nothing, with more pages, and while the page has something else to say', () => {
    expect([text(0), text(null), text(40, 2), text(3, 1, true)]).toEqual(['', '', '', '']);
  });
});

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { NotesCounters } from './notes-counters';

describe('NotesCounters', () => {
  function render(open: number | null, done: number | null, complaints: number | null): HTMLElement {
    TestBed.resetTestingModule();
    const fixture = TestBed.createComponent(NotesCounters);
    fixture.componentRef.setInput('open', open);
    fixture.componentRef.setInput('done', done);
    fixture.componentRef.setInput('complaints', complaints);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const tile = (el: HTMLElement, k: string) => el.querySelector(`[data-tile="${k}"]`) as HTMLElement;

  it('três cartões neutros com rótulo, número e só o ícone pintado', () => {
    const el = render(4, 7, 2);
    expect(tile(el, 'open').textContent).toContain('Pendentes');
    expect(tile(el, 'open').textContent).toContain('4');
    expect(tile(el, 'open').className).toContain('bg-surface');
    expect(tile(el, 'open').querySelector('.bg-rental-action-200')).not.toBeNull();
    expect(tile(el, 'done').textContent).toContain('7');
    expect(tile(el, 'done').querySelector('.text-success-100')).not.toBeNull();
    expect(tile(el, 'complaints').textContent).toContain('Reclamações abertas');
    expect(tile(el, 'complaints').querySelector('.bg-brand-soft')).not.toBeNull();
    expect(el.innerHTML).not.toMatch(/amber|emerald|bg-white/);
  });

  it('número que não chegou é traço, nunca 0', () => {
    const el = render(null, null, null);
    for (const k of ['open', 'done', 'complaints']) expect(tile(el, k).textContent).toContain('—');
    expect(el.textContent).not.toContain('0');
  });
});

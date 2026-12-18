import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { NoteKind } from '../../types/note.types';
import { NoteKindPicker } from './note-kind-picker';

@Component({
  imports: [NoteKindPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-note-kind-picker [value]="kind()" (valueChange)="kind.set($event)" />`,
})
class Host {
  readonly kind = signal<NoteKind>('TASK');
}

describe('NoteKindPicker', () => {
  let host: Host;
  let el: HTMLElement;
  const radio = (k: string) => el.querySelector(`input[data-kind="${k}"]`) as HTMLInputElement;
  const face = (k: string) => radio(k).nextElementSibling as HTMLElement;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('o tipo escolhido fica pintado na cor do cartão; os outros, neutros', () => {
    expect(radio('TASK').checked).toBe(true);
    expect(face('TASK').className).toContain('bg-rental-action-200');
    expect(face('COMPLAINT').className).toContain('bg-surface-sunken');
    expect(face('COMPLAINT').textContent).toContain('Reclamação');
  });

  it('escolher outro tipo troca a tinta', () => {
    radio('COMPLAINT').click();
    TestBed.tick();
    expect(host.kind()).toBe('COMPLAINT');
    expect(face('COMPLAINT').className).toContain('bg-brand-soft');
    expect(face('TASK').className).not.toContain('bg-rental-action-200');
  });
});

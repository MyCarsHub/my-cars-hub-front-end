import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { RoadmapNext } from './roadmap-next';
import type { FeedbackTaskResponse } from '../../types/feedback.types';
import { provideUiNextOn } from '../../services/ui-next.testing';

const task = (id: string, extra: Partial<FeedbackTaskResponse>): FeedbackTaskResponse => ({
  id,
  title: `Ideia ${id}`,
  description: null,
  status: 'BACKLOG',
  fuelCount: 1,
  hasVoted: false,
  authorId: 'u',
  authorName: null,
  createdDate: '2026-01-01T00:00:00Z',
  modifyDate: null,
  adminNote: null,
  ...extra,
});

describe('RoadmapNext', () => {
  function mount() {
    TestBed.configureTestingModule({ providers: [provideUiNextOn(), provideRouter([])] });
    const fixture = TestBed.createComponent(RoadmapNext);
    fixture.componentRef.setInput('tasks', [
      task('a', { fuelCount: 5 }),
      task('b', { status: 'REJECTED', adminNote: 'Fora do plano' }),
    ]);
    fixture.componentRef.setInput('sort', 'fuel');
    fixture.componentRef.setInput('canEdit', () => false);
    fixture.componentRef.setInput('canDelete', () => false);
    fixture.detectChanges();
    return fixture;
  }

  it('as rejeitadas ficam fora de "Todas" e abrem pela linha, com a nota da equipe', () => {
    const fixture = mount();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('[data-task]')).toHaveLength(1);

    host.querySelector<HTMLButtonElement>('[data-rejected]')!.click();
    fixture.detectChanges();

    expect(host.querySelector('[data-task="b"]')!.textContent).toContain('Fora do plano');
    expect(host.querySelector('[data-task="a"]')).toBeNull();
  });

  it('a busca filtra pelo texto e o voto sai para a página', () => {
    const fixture = mount();
    const host = fixture.nativeElement as HTMLElement;
    const voted: string[] = [];
    fixture.componentInstance.fuel.subscribe((t) => voted.push(t.id));
    host.querySelector<HTMLButtonElement>('[data-task="a"] button[aria-pressed]')!.click();
    expect(voted).toEqual(['a']);

    const search = host.querySelector<HTMLInputElement>('#roadmap-search')!;
    search.value = 'nada disso';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(host.querySelector('[data-empty]')).not.toBeNull();
  });
});

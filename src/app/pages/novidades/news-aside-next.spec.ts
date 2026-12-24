import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { FeedbackService } from '../../services/feedback.service';
import { SILENT_HTTP_ERRORS } from '../../services/http-errors.context';
import { NewsAsideNext } from './news-aside-next';

describe('NewsAsideNext', () => {
  function mount() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(FeedbackService);
    const fixture = TestBed.createComponent(NewsAsideNext);
    fixture.detectChanges();
    const req = TestBed.inject(HttpTestingController).expectOne((r) =>
      r.url.endsWith('/feedback/tasks'),
    );
    return { service, fixture, req };
  }

  it('lê as ideias sem escrever no estado que o Roadmap usa', () => {
    const { service, fixture, req } = mount();
    expect(service.loading()).toBe(false);
    req.flush({ content: [{ id: 'a', title: 'Ideia', status: 'PLANNED' }], page: 0, total: 1 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ideia');
    expect(service.tasks()).toEqual([]);
    expect(service.total()).toBe(0);
  });

  it('a falha é muda: sem toast do interceptor e sem erro no estado do Roadmap', () => {
    const { service, fixture, req } = mount();
    expect(req.request.context.get(SILENT_HTTP_ERRORS)).toBe(true);
    req.flush('x', { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(service.error()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-news-ahead]')).toBeNull();
  });
});

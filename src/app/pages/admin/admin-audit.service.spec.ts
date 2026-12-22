import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AdminAuditService } from './admin-audit.service';

const row = (id: string, createdDate: string) => ({ id, createdDate });

describe('AdminAuditService.load', () => {
  let service: AdminAuditService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AdminAuditService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uma ação: uma chamada só, com o código cru e a página pedida', () => {
    service.load({ action: 'A_ONE', page: 3, size: 20 }).subscribe();
    const req = http.expectOne((r) => r.params.get('action') === 'A_ONE');
    expect(req.request.params.get('page')).toBe('3');
    expect(req.request.params.get('size')).toBe('20');
    req.flush({ content: [row('1', '2026-12-01T10:00:00')], page: 3, size: 20, total: 61 });
    expect(service.total()).toBe(61);
    expect(service.loading()).toBe(false);
  });

  it('várias ações: pede cada código, junta por data, recorta a página e soma os totais', () => {
    service.load({ action: 'A_ONE,B_TWO', from: '2026-12-01', page: 1, size: 2 }).subscribe();
    const a = http.expectOne((r) => r.params.get('action') === 'A_ONE');
    const b = http.expectOne((r) => r.params.get('action') === 'B_TWO');
    expect(a.request.params.get('from')).toBe('2026-12-01');
    a.flush({ content: [row('a2', '2026-12-04T10:00:00'), row('a1', '2026-12-01T10:00:00')], total: 2 });
    b.flush({ content: [row('b2', '2026-12-03T10:00:00'), row('b1', '2026-12-02T10:00:00')], total: 2 });
    expect(service.items().map((i) => i.id)).toEqual(['b1', 'a1']);
    expect(service.page()).toBe(1);
    expect(service.total()).toBe(4);
  });

  it('página funda: busca mais blocos por ação sem contar o total duas vezes', () => {
    service.load({ action: 'A_ONE,B_TWO', page: 5, size: 20 }).subscribe();
    const reqs = http.match(() => true);
    expect(reqs.map((r) => `${r.request.params.get('action')}:${r.request.params.get('page')}`)).toEqual(
      ['A_ONE:0', 'A_ONE:1', 'B_TWO:0', 'B_TWO:1'],
    );
    reqs.forEach((r) => r.flush({ content: [], total: 130 }));
    expect(service.total()).toBe(260);
  });
});

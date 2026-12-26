import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationService } from '../../services/notification.service';
import { OwnerReimbursementsService } from '../../services/owner-reimbursements.service';
import { ReimbursementItem, ReimbursementList } from './reimbursement-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const ITEM: ReimbursementItem = {
  id: 'rb1',
  vehicleId: 'v1',
  kind: 'TOLL',
  occurredAt: '2026-12-09T14:32:00',
  description: 'Pedágio · Itapevi',
  plaza: 'Itapevi',
  provider: 'CCR ViaOeste',
  cents: 1240,
  hasAttachment: false,
};

describe('ReimbursementList', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReimbursementList],
      providers: [
        provideNoopAnimations(),
        { provide: OwnerReimbursementsService, useValue: { attachmentUrl: vi.fn() } },
        { provide: NotificationService, useValue: { error: vi.fn() } },
      ],
    });
  });

  function render(items: ReimbursementItem[]) {
    const fixture = TestBed.createComponent(ReimbursementList);
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('item já repassado: "Já repassado" e sem menu de Editar/Excluir', () => {
    const el = render([ITEM, { ...ITEM, id: 'rb2', settled: true }]);
    const rows = el.querySelectorAll('[data-rb-row]');
    expect(rows[0].querySelector('[data-rb-settled]')).toBeNull();
    expect(rows[0].querySelector('app-actions-menu')).not.toBeNull();
    expect(rows[1].querySelector('[data-rb-settled]')?.textContent?.trim()).toBe('Já repassado');
    expect(rows[1].querySelector('app-actions-menu')).toBeNull();
  });
});

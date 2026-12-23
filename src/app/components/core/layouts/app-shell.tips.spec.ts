import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BillingAccessService } from '../../../services/billing-access.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NewsFeedService } from '../../../services/news-feed.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { SessionService } from '../../../services/session.service';
import { NewsNoticesService } from '../../notices/news-notices.service';
import { TourService } from '../../tour/tour.service';
import { AppShell } from './app-shell';

/**
 * Redesenho do onboarding (07/12): a visita a uma tela tem UMA camada. Enquanto a dica dela é
 * procurada, está aberta ou já foi fechada nesta visita, as Novidades esperam.
 */
describe('AppShell — dica e Novidades não disputam a tela', () => {
  const holds = signal(true);
  const blocked = signal(false);
  const maybeShow = vi.fn();
  const onNavigate = vi.fn();

  beforeEach(() => {
    holds.set(true);
    blocked.set(false);
    maybeShow.mockReset();
    onNavigate.mockReset();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: SessionService,
          useValue: {
            getItem: () => null,
            setItem: () => void 0,
            isOnboardingCompleted: () => true,
            isPlatformAdmin: () => false,
            getCompanyRoleFromToken: () => 'OWNER',
          },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        {
          provide: BillingAccessService,
          useValue: {
            load: () => of(null),
            isBlocked: blocked,
            status: signal(null),
            reason: signal<string | null>(null), blockedReason: signal(null),
          },
        },
        {
          provide: NotificationFeedService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            unreadCount: signal(0),
            list: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 10, total: 0 })),
            markRead: vi.fn().mockReturnValue(of(void 0)),
            markAllRead: vi.fn().mockReturnValue(of({ count: 0 })),
            refreshUnreadCount: vi.fn().mockReturnValue(of({ count: 0 })),
            startPolling: vi.fn(),
            stopPolling: vi.fn(),
          },
        },
        { provide: NewsNoticesService, useValue: { maybeShow, pending: signal([]) } },
        { provide: NewsFeedService, useValue: { loadUnreadCount: vi.fn(), unreadCount: signal(0) } },
        {
          provide: TourService,
          useValue: {
            onNavigate,
            holdsOverlays: holds,
            active: signal(false),
            target: signal(null),
            tip: signal(null),
            action: signal(null),
            abandon: vi.fn(),
            revalidateTarget: vi.fn(),
          },
        },
      ],
    });
  });

  it('a dica decide primeiro; com a visita segurada, a Novidade não abre', () => {
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();

    expect(onNavigate).toHaveBeenCalled();
    expect(maybeShow).not.toHaveBeenCalled();
  });

  it('a visita solta (tela sem dica, ou próxima navegação): a Novidade segue', () => {
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    expect(maybeShow).not.toHaveBeenCalled();

    holds.set(false);
    fixture.detectChanges();
    expect(maybeShow).toHaveBeenCalledOnce();
  });

  it('acesso bloqueado: a Novidade não abre por cima do bloqueio', () => {
    blocked.set(true);
    holds.set(false);
    TestBed.createComponent(AppShell).detectChanges();
    expect(onNavigate).toHaveBeenCalled();
    expect(maybeShow).not.toHaveBeenCalled();
  });
});

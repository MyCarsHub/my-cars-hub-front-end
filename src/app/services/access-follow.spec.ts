import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { followAccess } from './access-follow';
import { AccessSyncService } from './access-sync.service';
import { STAFF_SETS, signInStaff } from './staff-access.testing';

describe('followAccess', () => {
  it('opening the menu asks once, whatever the reading looks at on the way', () => {
    signInStaff(STAFF_SETS.Financeiro);
    const seen = signal(0);
    const reread = vi.fn(() => of(seen()));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AccessSyncService, useValue: { reread } }],
    });
    const open = signal(false);
    TestBed.runInInjectionContext(() => followAccess(open));
    TestBed.tick();
    expect(reread).not.toHaveBeenCalled();
    open.set(true);
    TestBed.tick();
    seen.set(1);
    TestBed.tick();
    expect(reread).toHaveBeenCalledOnce();
    open.set(false);
    TestBed.tick();
    open.set(true);
    TestBed.tick();
    expect(reread).toHaveBeenCalledTimes(2);
    sessionStorage.clear();
  });
});

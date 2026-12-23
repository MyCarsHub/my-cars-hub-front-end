import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../../../components/core/dock/dock.store';
import { RentalHeadActions } from './rental-head-actions';

async function mount(inputs: Record<string, boolean>) {
  const fixture = TestBed.createComponent(RentalHeadActions);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  return {
    fixture,
    host,
    find: (id: string) => host.querySelector<HTMLElement>(`[data-testid=${id}]`),
  };
}

describe('RentalHeadActions', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] }),
  );

  it('reserved: starts the rental, and nothing else is offered', async () => {
    const { fixture, find } = await mount({ canActivate: true });
    const asked = vi.fn();
    fixture.componentInstance.activate.subscribe(asked);
    find('head-main')?.click();
    expect(find('head-main')?.textContent).toContain('Marcar como ativo');
    expect(find('head-complete')).toBeNull();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('running: renew in orange, finish in green', async () => {
    const { find } = await mount({ canRenew: true, canComplete: true });
    expect(find('head-main')?.textContent).toContain('Renovar aluguel');
    expect(find('head-main')?.classList).toContain('bg-primary-500');
    expect(find('head-complete')?.classList).toContain('bg-emerald-700');
  });

  it('while the answer is on its way, a second press does nothing', async () => {
    const { fixture, find } = await mount({ canActivate: true, busy: true });
    const asked = vi.fn();
    fixture.componentInstance.activate.subscribe(asked);
    find('head-main')?.click();
    expect(asked).not.toHaveBeenCalled();
  });

  it('gives way to the bar at the bottom', async () => {
    const { fixture, host } = await mount({ canRenew: true });
    TestBed.inject(DockStore).head.set('detail');
    fixture.detectChanges();
    expect(host.classList).toContain('hidden');
  });

  it('finished: no action', async () => {
    const { host } = await mount({});
    expect(host.querySelector('button')).toBeNull();
  });
});

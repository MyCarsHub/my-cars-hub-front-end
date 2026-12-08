import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DashboardAchievements } from './dashboard-achievements';
import { ChecklistSheetHost } from './sidebar-checklist';
import { ChecklistSheetStore } from './checklist-sheet.store';
import { BOTTOM_SHEET_LEAVE_MS } from '../core/bottom-sheet/bottom-sheet';
import { AchievementsService } from '../../services/achievements.service';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { VEHICLE_LOOKUPS } from '../../pages/vehicles/vehicle-lookups.flags';
import type { CompanyAchievements } from '../../types/achievements.types';

const DATA: CompanyAchievements = {
  level: {
    code: 'STARTER',
    name: 'Locadora iniciante',
    next: { code: 'ACTIVE', name: 'Locadora ativa', missingSeals: ['FIRST_RENTAL'] },
  },
  checklist: {
    steps: [
      { code: 'FIRST_VEHICLE', done: true },
      { code: 'FIRST_DRIVER', done: false },
      { code: 'FIRST_RENTAL', done: false },
    ],
    completed: false,
  },
  reminders: [],
  seals: [],
};

/** O Dashboard (cartão do nível) e a folha que o menu desenha, lado a lado como no app. */
@Component({
  imports: [DashboardAchievements, ChecklistSheetHost],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dashboard-achievements
      [data]="data"
      [openStepsOnArrival]="arrival()"
      (arrivalHandled)="arrival.set(false)"
    />
    <app-checklist-sheet-host />
  `,
})
class Host {
  readonly data = DATA;
  readonly arrival = signal(false);
}

/** A folha devolve o foco a quem a abriu (revisão de 08/12, item MEDIUM). */
describe('Folha dos passos — foco volta para quem abriu (Dashboard)', () => {
  afterEach(() => {
    TestBed.inject(ChecklistSheetStore).close();
    document.body.innerHTML = '';
  });

  function render(arrival: boolean) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([]),
        { provide: FeatureFlagsService, useValue: { companyAchievements: () => true } },
        {
          provide: AchievementsService,
          useValue: { current: () => DATA, refresh: vi.fn(), ensureLoaded: vi.fn() },
        },
        { provide: VEHICLE_LOOKUPS, useValue: { fipeCatalog: false, plateLookup: false } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.arrival.set(arrival);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  async function closeSheet(fixture: { detectChanges(): void }, host: HTMLElement) {
    host.querySelector<HTMLButtonElement>('[data-testid="bottom-sheet-close"]')!.click();
    await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 40));
    fixture.detectChanges();
  }

  it('"Ver os passos": o foco entra na folha e volta para o botão ao fechar', async () => {
    const { fixture, host } = render(false);
    const button = host.querySelector<HTMLButtonElement>('[data-open-steps]')!;
    button.focus();
    button.click();
    fixture.detectChanges();
    const sheet = host.querySelector('[role="dialog"]')!;
    expect(sheet).not.toBeNull();
    expect(sheet.contains(document.activeElement)).toBe(true);

    await closeSheet(fixture, host);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('chegou pelo "Ver os 4 passos" (sem quem abriu): ao fechar, o foco vai para o "Ver os passos"', async () => {
    const { fixture, host } = render(true);
    fixture.detectChanges();
    expect(TestBed.inject(ChecklistSheetStore).isOpen()).toBe(true);
    expect(fixture.componentInstance.arrival()).toBe(false);
    const sheet = host.querySelector('[role="dialog"]')!;
    expect(sheet.contains(document.activeElement)).toBe(true);

    await closeSheet(fixture, host);
    expect(document.activeElement).toBe(host.querySelector('[data-open-steps]'));
  });
});

import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { renderNext } from '../../services/ui-next.testing';
import type { CompanyAchievements } from '../../types/achievements.types';
import { DashboardAchievements } from './dashboard-achievements';

const data = (completed: boolean): CompanyAchievements => ({
  level: {
    code: 'ACTIVE',
    name: 'Locadora ativa',
    next: { code: 'FEATURED', name: 'Locadora destaque', missingSeals: ['INSPECTIONS_ON_TIME'] },
  },
  checklist: {
    completed,
    steps: [
      { code: 'FIRST_VEHICLE', done: true },
      { code: 'FIRST_DRIVER', done: completed },
      { code: 'FIRST_RENTAL', done: completed },
    ],
  },
  reminders: [{ code: 'AUTO_CHARGE', done: false }],
  seals: [
    { code: 'FIRST_VEHICLE', earned: true, earnedAt: null, progress: null },
    { code: 'TEN_RENTALS', earned: false, earnedAt: null, progress: { current: 3, target: 10 } },
  ],
});

const render = (completed: boolean) =>
  renderNext(DashboardAchievements, { data: data(completed) }, [provideRouter([])])
    .nativeElement as HTMLElement;

describe('Nível e selos do Dashboard no visual novo', () => {
  it('diz o nível, o que falta e quantos selos', () => {
    const el = render(true);
    expect(el.querySelector('[data-company-level]')!.textContent).toMatch(
      /Locadora ativa[\s\S]*Nível 2 de 3[\s\S]*Falta: Vistorias em dia/,
    );
    expect(el.querySelector('[data-seal-strip]')!.textContent).toContain('1 de 6');
    expect(el.querySelector('[data-seal="TEN_RENTALS"]')!.textContent).toContain('ainda não conquistado');
    expect(el.querySelector('a[href="/configuracoes#selos"]')).not.toBeNull();
  });

  it('mantém o próximo passo com a folha dos passos e, depois deles, os lembretes', () => {
    const open = render(false);
    expect(open.querySelector('[data-next-step]')).not.toBeNull();
    expect(open.querySelector('[data-open-steps]')).not.toBeNull();
  });

  it('com os passos feitos ficam os lembretes', () => {
    const el = render(true);
    expect(el.querySelector('[data-next-step]')).toBeNull();
    expect(el.querySelector('[data-reminder="AUTO_CHARGE"]')).not.toBeNull();
  });
});

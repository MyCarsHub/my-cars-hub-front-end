import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanIntentService } from '../../../services/plan-intent.service';
import { landingPlanColumns } from '../landing-plan-columns';
import { LandingPlansBComponent } from './landing-plans-b.component';

describe('LandingPlansBComponent', () => {
  let fixture: ComponentFixture<LandingPlansBComponent>;
  let remember: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;
  const host = () => fixture.nativeElement as HTMLElement;
  const card = (tier: string) => host().querySelector<HTMLElement>(`.plan[data-tier=${tier}]`)!;
  const click = (sel: string) => {
    host().querySelector<HTMLButtonElement>(sel)!.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    remember = vi.fn();
    navigate = vi.fn();
    await TestBed.configureTestingModule({
      imports: [LandingPlansBComponent],
      providers: [
        { provide: Router, useValue: { navigate } },
        { provide: PlanIntentService, useValue: { remember } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LandingPlansBComponent);
    fixture.detectChanges();
  });

  it('mostra os cinco planos com os nomes e preços da versão A, o Pro pintado e recomendado', () => {
    const cols = landingPlanColumns(false);
    expect(Array.from(host().querySelectorAll('.plan')).map((p) => p.getAttribute('data-tier'))).toEqual(
      cols.map((c) => c.tier),
    );
    for (const col of cols) {
      expect(card(col.tier).textContent).toContain(col.name);
      expect(card(col.tier).textContent).toContain(col.price);
    }
    expect(card('PRO').classList).toContain('pro');
    expect(card('PRO').querySelector('.badge')?.textContent).toContain('Recomendado');
    expect(card('PRO').textContent).toContain('por mês');
  });

  it('o anual acende a chave verde e mostra o preço por ano com o equivalente por mês', () => {
    click('[data-testid=cycle-yearly]');
    const yearly = host().querySelector('[data-testid=cycle-yearly]')!;
    expect(yearly.classList).toContain('on');
    expect(yearly.getAttribute('aria-pressed')).toBe('true');
    expect(host().querySelector('[data-testid=cycle-monthly]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(card('PRO').textContent).toContain('1.499');
    expect(card('PRO').textContent).toContain('por ano');
    expect(card('PRO').querySelector('.ym')?.textContent).toContain('R$ 124,92 por mês');
    expect(card('TRIAL').querySelector('.ym')).toBeNull();
    expect(card('ENTERPRISE').querySelector('.ym')).toBeNull();
  });

  it('deixa os 14 dias grátis e o que todo plano inclui visíveis', () => {
    expect(host().querySelector('.lead')?.textContent).toContain('14 dias grátis');
    expect(host().querySelector('[data-testid=pricing-trust]')?.textContent).toContain(
      'Todo plano inclui',
    );
  });

  it('cada botão guarda o plano escolhido e leva ao login', () => {
    click('[data-testid=plan-cta-TRIAL]');
    expect(remember).toHaveBeenLastCalledWith('TRIAL');
    click('[data-testid=plan-cta-PRO]');
    expect(remember).toHaveBeenLastCalledWith('PRO');
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { modo: 'cadastro' } });
  });
});

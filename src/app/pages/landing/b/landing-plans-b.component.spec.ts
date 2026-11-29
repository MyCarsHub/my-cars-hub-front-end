import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanIntentService } from '../../../services/plan-intent.service';
import { landingPlanColumns } from '../landing-plan-columns';
import { LandingPlansBComponent } from './landing-plans-b.component';

class IntersectionObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

describe('LandingPlansBComponent', () => {
  let fixture: ComponentFixture<LandingPlansBComponent>;
  let remember: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;
  const host = () => fixture.nativeElement as HTMLElement;
  const card = (tier: string) => host().querySelector<HTMLElement>(`.pl[data-tier=${tier}]`)!;
  const click = (sel: string) => {
    host().querySelector<HTMLButtonElement>(sel)!.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    (
      globalThis as unknown as { IntersectionObserver: typeof IntersectionObserverStub }
    ).IntersectionObserver = IntersectionObserverStub;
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

  it('usa a grade da Assinatura do app, com os cinco planos e os preços da versão A', () => {
    expect(host().querySelector('app-plan-grid')).toBeTruthy();
    const cols = landingPlanColumns(false);
    expect(Array.from(host().querySelectorAll('.pl')).map((p) => p.getAttribute('data-tier'))).toEqual(
      cols.map((c) => c.tier),
    );
    expect(card('PRO').textContent).toContain(cols.find((c) => c.tier === 'PRO')!.price);
    expect(card('PRO').classList).toContain('feat');
  });

  it('o anual troca os preços e acende o verde da grade, como no app', () => {
    click('[data-testid=cycle-yearly]');
    expect(host().querySelector('app-plan-grid')?.classList).toContain('yr');
    expect(host().querySelector('[data-testid=cycle-yearly]')?.getAttribute('aria-checked')).toBe('true');
    expect(card('PRO').textContent).toContain('1.499');
    expect(card('PRO').textContent).toContain('R$ 124,92 por mês');
  });

  it('deixa os 14 dias grátis visíveis no topo e na linha de confiança', () => {
    expect(host().querySelector('.free')?.textContent).toContain('14 dias grátis');
    expect(host().querySelector('[data-testid=pricing-trust]')?.textContent).toContain(
      'Sem cartão no teste',
    );
  });

  it('cada botão guarda o plano escolhido e leva ao login', () => {
    click('[data-testid=plan-cta-TRIAL]');
    expect(remember).toHaveBeenLastCalledWith('TRIAL');
    click('[data-testid=plan-cta-PRO]');
    expect(remember).toHaveBeenLastCalledWith('PRO');
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});

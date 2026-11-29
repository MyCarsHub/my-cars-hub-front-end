import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { LandingWeekComponent, WEEK_COUNT, formatBrl } from './landing-week.component';

describe('LandingWeekComponent', () => {
  let fixture: ComponentFixture<LandingWeekComponent>;
  const host = () => fixture.nativeElement as HTMLElement;
  const cells = () => Array.from(host().querySelectorAll<HTMLLIElement>('li.cell'));
  const button = (label: string) =>
    Array.from(host().querySelectorAll<HTMLButtonElement>('.actions button')).find(
      (b) => b.textContent?.trim() === label,
    );
  const stat = (label: string) =>
    Array.from(host().querySelectorAll('.stats div'))
      .find((d) => d.querySelector('dt')?.textContent?.trim() === label)
      ?.querySelector('dd')
      ?.textContent?.trim();
  const press = (label: string) => {
    button(label)!.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [LandingWeekComponent] }).compileComponents();
    fixture = TestBed.createComponent(LandingWeekComponent);
    fixture.detectChanges();
  });

  it('começa com a cobrança da semana 1 enviada e nada recebido', () => {
    expect(cells().length).toBe(WEEK_COUNT);
    expect(cells()[0].classList).toContain('sent');
    expect(cells().slice(1).every((c) => c.classList.contains('future'))).toBe(true);
    expect(stat('Recebido')).toBe(formatBrl(0));
    expect(stat('Mensagens de cobrança que você mandou')).toBe('0');
  });

  it('pagou marca a semana como paga e manda a cobrança da próxima', () => {
    press('Motorista pagou');
    expect(cells()[0].classList).toContain('paid');
    expect(cells()[1].classList).toContain('sent');
    expect(stat('Recebido')).toBe('R$ 650');
  });

  it('atrasou deixa a semana em atraso e o valor aparece no total', () => {
    press('Atrasou');
    expect(cells()[0].classList).toContain('late');
    expect(stat('Em atraso')).toBe('R$ 650');
    expect(host().querySelector('.tip')?.classList).toContain('show');
  });

  it('tocar na semana atrasada simula o Pix chegando', () => {
    press('Atrasou');
    cells()[0].querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    expect(cells()[0].classList).toContain('paid');
    expect(stat('Em atraso')).toBe(formatBrl(0));
    expect(stat('Recebido')).toBe('R$ 650');
  });

  it('no fim das oito semanas oferece recomeçar, e recomeçar volta ao início', () => {
    for (let i = 0; i < WEEK_COUNT; i++) press('Motorista pagou');
    expect(stat('Recebido')).toBe('R$ 5.200');
    expect(button('Motorista pagou')).toBeUndefined();

    press('Recomeçar');
    expect(cells()[0].classList).toContain('sent');
    expect(stat('Recebido')).toBe(formatBrl(0));
  });

  it('anuncia cada passo para leitor de tela', () => {
    press('Motorista pagou');
    expect(host().querySelector('[aria-live]')?.textContent).toContain('Semana 1 paga');
  });
});

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { INSPECTION_FREQUENCY_OPTIONS } from '../../../types/inspection-schedule.types';
import {
  INSPECTIONS_PER_YEAR,
  LandingInspectionComponent,
  SAMPLE_PHOTOS,
} from './landing-inspection.component';
import { RENTAL_PHOTO_ANGLES } from '../../../types/rental.types';

describe('LandingInspectionComponent', () => {
  let fixture: ComponentFixture<LandingInspectionComponent>;
  const host = () => fixture.nativeElement as HTMLElement;
  const buttons = (sel: string) => Array.from(host().querySelectorAll<HTMLButtonElement>(sel));
  const byText = (sel: string, text: string) =>
    buttons(sel).find((b) => b.textContent?.trim().startsWith(text));
  const click = (b: HTMLButtonElement | undefined) => {
    b!.click();
    fixture.detectChanges();
  };
  const current = () => host().querySelector('.step[aria-current=step]')?.textContent?.trim();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LandingInspectionComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(LandingInspectionComponent);
    fixture.detectChanges();
  });

  it('oferece exatamente as sete frequências do backend, começando em "Toda semana"', () => {
    const labels = buttons('.freq').map((b) => b.textContent?.trim());
    expect(labels).toEqual(INSPECTION_FREQUENCY_OPTIONS.map((o) => o.label));
    expect(Object.keys(INSPECTIONS_PER_YEAR).sort()).toEqual(
      INSPECTION_FREQUENCY_OPTIONS.map((o) => o.value).sort(),
    );
    expect(byText('.freq', 'Toda semana')!.getAttribute('aria-pressed')).toBe('true');
    expect(host().querySelector('.result b')?.textContent).toBe('52');
  });

  it('trocar a frequência muda a conta do ano', () => {
    click(byText('.freq', 'Todo mês'));
    expect(host().querySelector('.result b')?.textContent).toBe('12');
    click(byText('.freq', 'Todo ano'));
    expect(host().querySelector('.result')?.textContent).toContain('vistoria por carro');
  });

  it('o aviso é por e-mail, com lembrete, e sem aluguel vai para o dono', () => {
    click(byText('.btn', 'Agendar'));
    expect(current()).toContain('Ele é avisado');
    const text = host().querySelector('.stage')?.textContent ?? '';
    expect(text).toContain('E-mail');
    expect(text).toContain('lembrete');
    expect(text).toContain('O aviso vai para você');
    expect(text).not.toContain('WhatsApp');
  });

  it('cada toque tira uma foto com hora e local, e no fim manda para aprovar', () => {
    click(byText('.step', '3'));
    for (let i = 0; i < SAMPLE_PHOTOS.length; i++) {
      expect(host().querySelectorAll('.shot.done').length).toBe(i);
      click(byText('.btn', 'Tirar foto'));
    }
    expect(host().querySelectorAll('.stamp').length).toBe(SAMPLE_PHOTOS.length);
    click(byText('.btn', 'Enviar para você aprovar'));
    expect(current()).toContain('Você aprova');
  });

  it('mostra as 14 posições do app, na ordem do app, e só as 4 com foto real se preenchem', () => {
    click(byText('.step', '3'));
    const labels = Array.from(host().querySelectorAll('.shot .slot')).map((el) =>
      (el.textContent ?? '').replace(/^\s*\d+/, '').trim(),
    );
    expect(labels).toEqual(RENTAL_PHOTO_ANGLES.map((a) => a.label));
    for (let i = 0; i < SAMPLE_PHOTOS.length; i++) click(byText('.btn', 'Tirar foto'));
    expect(host().querySelectorAll('.shot.done').length).toBe(SAMPLE_PHOTOS.length);
    expect(host().querySelectorAll('.shot:not(.done) svg').length).toBe(
      RENTAL_PHOTO_ANGLES.length - SAMPLE_PHOTOS.length,
    );
  });

  it('aprovar e recusar mudam só o chip, e recusar diz que o motorista refaz', () => {
    click(byText('.step', '4'));
    click(byText('.btn', 'Recusar'));
    expect(host().querySelector('.chip.bad')?.textContent).toBe('Recusada');
    expect(host().querySelector('.stage')?.textContent).toContain('refaz');

    click(byText('.btn', 'Ver de novo'));
    expect(current()).toContain('Você agenda');
    click(byText('.step', '4'));
    click(byText('.btn', 'Aprovar'));
    expect(host().querySelector('.chip.ok')?.textContent).toBe('Aprovada');
  });
});

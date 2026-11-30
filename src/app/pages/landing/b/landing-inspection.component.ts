import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import {
  INSPECTION_FREQUENCY_OPTIONS,
  InspectionFrequency,
} from '../../../types/inspection-schedule.types';
import { RENTAL_PHOTO_ANGLES } from '../../../types/rental.types';

/** Quantas vistorias cada frequência gera em um ano, para um carro. */
export const INSPECTIONS_PER_YEAR: Readonly<Record<InspectionFrequency, number>> = {
  DAILY: 365,
  WEEKLY: 52,
  BIWEEKLY: 26,
  MONTHLY: 12,
  QUARTERLY: 4,
  SEMIANNUAL: 2,
  YEARLY: 1,
};

/**
 * As fotos reais do exemplo, na ordem das posições do app. Só estas quatro existem; as outras
 * dez posições aparecem com o nome e uma câmera (pedido do dono, 30/11).
 */
export const SAMPLE_PHOTOS = [
  { src: 'landing-b/ph-frente.jpg', w: 700, h: 467, label: 'Frente', time: '09:14' },
  { src: 'landing-b/ph-traseira.jpg', w: 700, h: 393, label: 'Traseira', time: '09:14' },
  { src: 'landing-b/ph-lateral.jpg', w: 700, h: 465, label: 'Lateral esquerda', time: '09:15' },
  { src: 'landing-b/ph-painel.jpg', w: 700, h: 466, label: 'Painel', time: '09:16' },
] as const;

/**
 * As 14 posições da vistoria, com os nomes e a ordem do app (`RENTAL_PHOTO_ANGLES`, a mesma
 * lista que a tela de vistoria usa). `photo` é o índice em `SAMPLE_PHOTOS`, ou -1 sem foto.
 */
export const INSPECTION_SLOTS: ReadonlyArray<{ label: string; photo: number }> =
  RENTAL_PHOTO_ANGLES.map(({ label }) => ({
    label,
    photo: SAMPLE_PHOTOS.findIndex((p) => p.label === label),
  }));

export const INSPECTION_STEPS = [
  'Você agenda',
  'Ele é avisado',
  'Ele fotografa',
  'Você aprova',
] as const;

type Verdict = 'approved' | 'rejected' | null;

/**
 * A vistoria da versão B, de brincadeira e sem servidor. Mostra só o que o produto faz hoje:
 * agendamento recorrente por carro ou para a frota (as sete frequências do backend), aviso
 * por E-MAIL ao motorista do aluguel ativo com lembrete se atrasar (sem aluguel, o aviso vai
 * ao dono), fotos pelo celular com hora e local, e o dono aprova ou recusa.
 */
@Component({
  selector: 'app-landing-inspection',
  imports: [NgOptimizedImage],
  templateUrl: './landing-inspection.component.html',
  styleUrl: './landing-inspection.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LandingInspectionComponent {
  protected readonly steps = INSPECTION_STEPS;
  protected readonly options = INSPECTION_FREQUENCY_OPTIONS;
  protected readonly photos = SAMPLE_PHOTOS;
  protected readonly slots = INSPECTION_SLOTS;

  protected readonly step = signal(0);
  protected readonly frequency = signal<InspectionFrequency>('WEEKLY');
  protected readonly taken = signal(0);
  protected readonly verdict = signal<Verdict>(null);

  protected readonly frequencyLabel = computed(
    () => this.options.find((o) => o.value === this.frequency())!.label,
  );
  protected readonly perYear = computed(() => INSPECTIONS_PER_YEAR[this.frequency()]);
  protected readonly allTaken = computed(() => this.taken() === this.photos.length);
  protected readonly nextPhoto = computed(() => this.photos[this.taken()]?.label ?? '');

  /** O que o leitor de tela ouve a cada toque. */
  protected readonly live = computed(() => {
    const step = this.step();
    if (step === 0) return `Passo 1: ${this.frequencyLabel()}, ${this.perYear()} por ano.`;
    if (step === 1) return 'Passo 2: o motorista recebe o aviso por e-mail.';
    if (step === 2) return `Passo 3: ${this.taken()} de ${this.photos.length} fotos tiradas.`;
    const v = this.verdict();
    return v === 'approved'
      ? 'Vistoria aprovada.'
      : v === 'rejected'
        ? 'Vistoria recusada. O motorista refaz.'
        : 'Passo 4: a vistoria espera a sua aprovação.';
  });

  protected go(index: number): void {
    this.step.set(index);
  }

  protected pick(value: InspectionFrequency): void {
    this.frequency.set(value);
  }

  protected shoot(): void {
    if (this.allTaken()) {
      this.step.set(3);
      return;
    }
    this.taken.update((n) => n + 1);
  }

  protected decide(v: Exclude<Verdict, null>): void {
    this.verdict.set(v);
  }

  protected restart(): void {
    this.taken.set(0);
    this.verdict.set(null);
    this.step.set(0);
  }
}

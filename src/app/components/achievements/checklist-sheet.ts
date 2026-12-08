import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

import { CompanyAchievements } from '../../types/achievements.types';
import { VEHICLE_LOOKUPS } from '../../pages/vehicles/vehicle-lookups.flags';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { StatusChip } from '../core/status-chip/status-chip';
import { StepProgress } from '../core/step-progress/step-progress';
import { checklistReminders, checklistView } from './checklist-view';

/**
 * Folha "Comece por aqui" (canvas "Checklist: onde fica", 08/12, opção A: pranchas
 * `ChkACelFolha` e `ChkADeskFolha`). A `app-bottom-sheet` de sempre: folha no celular, janela
 * no centro a partir de 1024 px (tamanho `lg`, os cartões em duas colunas). Dentro dela, a
 * barra "Passo X de 4", os quatro cartões e o "Quando puder", com os textos de antes.
 *
 * Dentro da folha os cartões usam o fundo da página e os botões neutros o tom do cartão
 * (como a seção Selos nas Configurações): continua com dois tons.
 */
@Component({
  selector: 'app-checklist-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, BottomSheet, StatusChip, StepProgress],
  styleUrls: [
    '../core/create-card/create-card.css',
    './achievements.css',
    './checklist-sheet.css',
  ],
  template: `
    <app-bottom-sheet
      title="Comece por aqui"
      subtitle="Quatro passos até o primeiro aluguel."
      size="lg"
      (closed)="closed.emit()"
    >
      <div class="ck-in" data-checklist-sheet>
        <div class="ck-sec">
          <app-step-progress
            [progress]="view().progress"
            label="Progresso dos primeiros passos"
            tone="checklist"
          />
          <div class="ck-grid">
            @for (step of view().steps; track step.code) {
              <section class="rc-card ck-card" [attr.aria-labelledby]="'ck-' + step.code" [attr.data-step]="step.code">
                <div class="ck-hr">
                  <h3 class="rc-ch" [id]="'ck-' + step.code">{{ step.title }}</h3>
                  @if (step.done) {
                    <app-status-chip tone="green">Feito</app-status-chip>
                  } @else if (step.current) {
                    <app-status-chip tone="orange">Agora</app-status-chip>
                  }
                </div>
                @if (step.description || (step.current && step.hint) || !step.done) {
                  <div class="rc-cb ck-cb">
                    @if (step.description; as d) {
                      <p class="ck-d">{{ d }}</p>
                    } @else if (step.current && step.hint) {
                      <p class="ck-d">{{ step.hint }}</p>
                    }
                    @if (!step.done && step.link) {
                      <a class="ck-btn" [class.pr]="step.current" [routerLink]="step.link" [queryParams]="step.query">{{ step.action }}</a>
                    }
                  </div>
                }
              </section>
            }
          </div>
        </div>

        @if (reminders().length) {
          <!-- "Quando puder": fora da barra, nunca bloqueia. Cada lembrete só enquanto não
               está feito. Linha de atalho igual à de Integrações nas Configurações. -->
          <section class="ck-sec" aria-labelledby="ck-later-title" data-reminders>
            <div>
              <h2 class="ck-h2" id="ck-later-title">Quando puder</h2>
              <p class="ck-sub">Não conta nos passos e não trava nada.</p>
            </div>
            <div class="rc-card ck-rl">
              @for (r of reminders(); track r.code) {
                <a class="ck-lr" [routerLink]="r.link" [attr.data-reminder]="r.code">
                  <span class="w-11 h-11 rounded-xl bg-primary-500/10 flex items-center justify-center shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
                      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                      stroke-linejoin="round" class="text-primary-600 dark:text-primary-400" aria-hidden="true">
                      @if (r.icon === 'wallet') {
                        <path d="M3 7a2 2 0 0 1 2-2h13v4" />
                        <path d="M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z" />
                        <path d="M16.5 14h.01" />
                      } @else {
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                      }
                    </svg>
                  </span>
                  <span class="ck-lt">
                    <b>{{ r.title }}</b>
                    <span>{{ r.text }}</span>
                  </span>
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                    fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                    stroke-linejoin="round" class="text-fg-faint shrink-0" aria-hidden="true">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </a>
              }
            </div>
          </section>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class ChecklistSheet {
  readonly data = input.required<CompanyAchievements>();
  /** Só o dono vê "Completar os dados da empresa". */
  readonly isOwner = input(false);
  /** Depois da animação de saída (a `app-bottom-sheet` avisa). */
  readonly closed = output<void>();

  private readonly plateLookup = inject(VEHICLE_LOOKUPS).plateLookup;
  protected readonly view = computed(() => checklistView(this.data(), this.plateLookup));
  protected readonly reminders = computed(() => checklistReminders(this.data(), this.isOwner()));

  private readonly sheet = viewChild.required(BottomSheet);

  constructor() {
    // Um passo ou lembrete leva a outra tela: a folha sai junto (ela mora no menu, que fica).
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.sheet().requestClose(true));
  }
}

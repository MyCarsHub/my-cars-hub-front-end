import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { CompanyAchievements } from '../../types/achievements.types';
import { StepProgress } from '../core/step-progress/step-progress';
import { createProgress } from '../core/step-progress/progress';
import { StatusChip } from '../core/status-chip/status-chip';
import {
  CHECKLIST_API_ORDER,
  ChecklistItem,
  FIRST_VEHICLE_WITHOUT_PLATE,
  REMINDER_COPY,
  REMINDER_ORDER,
  SEAL_COPY,
  STEP_COPY,
  orderedSeals,
} from './achievements-copy';
import { CompanyLevel } from './company-level';
import { SealComponent } from './seal';
import { VEHICLE_LOOKUPS } from '../../pages/vehicles/vehicle-lookups.flags';

/**
 * Topo do Dashboard com a liberação de selos ligada (pranchas `SelosDashCel` e `SelosDashDesk`):
 * o "Comece por aqui" enquanto o checklist não termina — a barra de etapas e os cartões das
 * telas de criação, cada passo levando à sua tela — e, logo abaixo, o nível e a faixa de selos.
 */
@Component({
  selector: 'app-dashboard-achievements',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StepProgress, StatusChip, CompanyLevel, SealComponent],
  styleUrls: ['../core/create-card/create-card.css', './achievements.css'],
  host: { class: 'flex flex-col gap-6 mb-6', 'data-dashboard-achievements': '' },
  template: `
    @if (showChecklist()) {
      <section class="ck-sec" aria-labelledby="ck-title" data-checklist>
        <div>
          <h2 class="ck-h2" id="ck-title">Comece por aqui</h2>
          <p class="ck-sub">Quatro passos até o primeiro aluguel.</p>
        </div>
        <app-step-progress
          [progress]="progress()"
          label="Progresso dos primeiros passos"
          tone="checklist"
        />
        <div class="ck-grid">
          @for (step of steps(); track step.code) {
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
      </section>
    }

    @if (reminders().length) {
      <!-- "Quando puder" (prancha OnbUnDash): fora da barra, nunca bloqueia. Cada lembrete só
           enquanto não está feito. Linha de atalho igual à de Integrações nas Configurações. -->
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

    <div class="lvrow">
      <app-company-level [data]="data()" headingId="dash-level-title" />
      <section class="lv" aria-labelledby="dash-seals-title" data-seal-strip>
        <div class="sl-h">
          <div class="sl-t">
            <h2 class="ck-h2" id="dash-seals-title">Selos</h2>
            <span class="sl-n">{{ earnedCount() }} de {{ seals().length }}</span>
          </div>
          @if (canSeeAll()) {
            <a class="lv-lnk text-primary-700 dark:text-primary-400" routerLink="/configuracoes" fragment="selos"
              >Ver todos</a
            >
          }
        </div>
        <ul
          #strip
          class="strip"
          [attr.tabindex]="stripScrolls() ? 0 : null"
          aria-labelledby="dash-seals-title"
        >
          @for (seal of seals(); track seal.code) {
            <li [class.off]="!seal.earned">
              <app-seal [art]="seal.code" [earned]="seal.earned" [size]="64" />
              <span>{{ sealName(seal.code) }}</span>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
})
export class DashboardAchievements {
  readonly data = input.required<CompanyAchievements>();
  /** "Ver todos" leva às Configurações da Empresa, rota de dono e gerente. */
  readonly canSeeAll = input(true);
  /**
   * Só o dono salva os dados da empresa (`PUT /companies/me` é de dono): o lembrete
   * "Completar os dados da empresa" não aparece para o gerente.
   */
  readonly isOwner = input(false);

  protected readonly showChecklist = computed(() => !this.data().checklist.completed);

  /**
   * Os quatro passos: "Criar sua conta" (sempre feito, posto aqui) e os três da API. Um passo
   * que a resposta não trouxe conta como não feito.
   */
  private readonly items: readonly ChecklistItem[] = ['ACCOUNT', ...CHECKLIST_API_ORDER];

  private readonly done = computed(() =>
    this.items.map(
      (code) =>
        code === 'ACCOUNT' ||
        this.data().checklist.steps.find((s) => s.code === code)?.done === true,
    ),
  );

  protected readonly progress = computed(() => createProgress(this.done()));

  /** A busca pela placa está ligada? Desligada, o passo do carro não promete a placa. */
  private readonly plateLookup = inject(VEHICLE_LOOKUPS).plateLookup;

  protected readonly steps = computed(() => {
    const segments = this.progress().segments;
    return this.items.map((code, i) => ({
      code,
      ...STEP_COPY[code],
      ...(code === 'FIRST_VEHICLE' && !this.plateLookup
        ? { description: FIRST_VEHICLE_WITHOUT_PLATE }
        : {}),
      done: this.done()[i],
      current: segments[i] === 'current',
    }));
  });

  /** Lembretes ainda não feitos, na ordem do pedido. */
  protected readonly reminders = computed(() =>
    REMINDER_ORDER.filter(
      (code) =>
        (code !== 'COMPANY_PROFILE' || this.isOwner()) &&
        this.data().reminders?.find((r) => r.code === code)?.done === false,
    ).map((code) => ({ code, ...REMINDER_COPY[code] })),
  );

  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');
  /**
   * A faixa só entra no Tab quando rola (celular). No computador ela cabe inteira e não rola:
   * uma parada de Tab ali não leva a nada.
   */
  protected readonly stripScrolls = signal(false);

  constructor() {
    const doc = inject(DOCUMENT);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const win = doc.defaultView;
      const measure = (): void => {
        const el = this.strip()?.nativeElement;
        this.stripScrolls.set(!!el && el.scrollWidth > el.clientWidth);
      };
      measure();
      win?.addEventListener('resize', measure);
      destroyRef.onDestroy(() => win?.removeEventListener('resize', measure));
    });
  }

  protected readonly seals = computed(() => orderedSeals(this.data()));
  protected readonly earnedCount = computed(() => this.seals().filter((s) => s.earned).length);

  protected sealName(code: keyof typeof SEAL_COPY): string {
    return SEAL_COPY[code].name;
  }
}

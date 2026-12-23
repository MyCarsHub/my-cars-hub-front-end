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
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { CompanyAchievements } from '../../types/achievements.types';
import { SEAL_COPY, orderedSeals } from './achievements-copy';
import { ChecklistSheetStore } from './checklist-sheet.store';
import { ChecklistReminders } from './checklist-reminders';
import { checklistReminders, checklistView } from './checklist-view';
import { CompanyLevel } from './company-level';
import { LevelAndSeals } from './level-and-seals';
import { UiNext } from '../../services/ui-next.service';
import { SealComponent } from './seal';
import { VEHICLE_LOOKUPS } from '../../pages/vehicles/vehicle-lookups.flags';

/**
 * Nível e faixa de selos no Dashboard, logo abaixo dos números (canvas "Checklist: onde fica",
 * 08/12, opção A: `ChkACel` e `ChkADesk`). Enquanto o checklist não termina, o cartão do nível
 * ganha "Próximo passo: <passo>", o botão desse passo e "Ver os passos", que abre a folha com
 * os quatro passos e o "Quando puder" (`ChecklistSheet`, desenhada pelo menu). Com os 4
 * passos feitos, os lembretes "Quando puder" ainda pendentes ficam no cartão do nível.
 */
@Component({
  selector: 'app-dashboard-achievements',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CompanyLevel, LevelAndSeals, SealComponent, ChecklistReminders],
  styleUrl: './achievements.css',
  host: { class: 'flex flex-col gap-6 mb-6 next:mb-4 next:lg:mb-6', 'data-dashboard-achievements': '' },
  template: `
    @if (look()) {
    <app-level-and-seals [data]="data()" [canSeeAll]="canSeeAll()">
      @if (next(); as n) {
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2" data-checklist>
          <p class="w-full text-sm/5 text-neutral-700">Próximo passo: <b class="font-semibold text-black">{{ n.name }}</b></p>
          <a
            class="press inline-flex min-h-11 items-center rounded-full bg-primary-500 px-5 text-sm font-semibold text-white"
            [routerLink]="n.link"
            [queryParams]="n.query"
            data-next-step
            >{{ n.action }}</a
          >
          <button
            #openStepsButton
            type="button"
            class="press min-h-11 rounded-field text-sm text-primary-700"
            aria-haspopup="dialog"
            (click)="openSteps()"
            data-open-steps
          >
            Ver os passos
          </button>
        </div>
      } @else if (laterReminders().length) {
        <app-checklist-reminders [reminders]="laterReminders()" data-reminders />
      }
    </app-level-and-seals>
    } @else {
    <div class="lvrow">
      <app-company-level [data]="data()" headingId="dash-level-title">
        @if (next(); as n) {
          <!-- Opção A (08/12): o primeiro passo não feito, o botão dele e "Ver os passos", que
               abre a folha. \`data-checklist\` é a âncora da dica do Dashboard ("Ver os passos"). -->
          <div class="lv-step" data-checklist>
            <p class="nx">Próximo passo: <b>{{ n.name }}</b></p>
            <a class="ck-btn pr" [routerLink]="n.link" [queryParams]="n.query" data-next-step>{{ n.action }}</a>
            <button
              #openStepsButton
              type="button"
              class="lv-lnk text-primary-700 dark:text-primary-400"
              aria-haspopup="dialog"
              (click)="openSteps()"
              data-open-steps
            >
              Ver os passos
            </button>
          </div>
        } @else if (laterReminders().length) {
          <!-- Com os 4 passos feitos a folha não abre mais: os lembretes "Quando puder" ainda
               pendentes ficam aqui, uma linha cada, com o mesmo texto e link da folha. -->
          <app-checklist-reminders [reminders]="laterReminders()" data-reminders />
        }
      </app-company-level>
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
    }
  `,
})
export class DashboardAchievements {
  protected readonly look = inject(UiNext).on;
  readonly data = input.required<CompanyAchievements>();
  /** "Ver todos" leva às Configurações da Empresa, rota de dono e gerente. */
  readonly canSeeAll = input(true);
  /** Só o dono salva os dados da empresa: o lembrete deles não aparece para o gerente. */
  readonly isOwner = input(false);

  /** A busca pela placa está ligada? Desligada, o passo do carro não promete a placa. */
  private readonly plateLookup = inject(VEHICLE_LOOKUPS).plateLookup;
  private readonly sheet = inject(ChecklistSheetStore);

  /** O primeiro passo não feito; `null` com os 4 passos feitos (a linha some). */
  protected readonly next = computed(() => checklistView(this.data(), this.plateLookup).next);

  /** Lembretes ainda pendentes, só depois dos 4 passos (antes, eles estão na folha). */
  protected readonly laterReminders = computed(() =>
    this.data().checklist.completed ? checklistReminders(this.data(), this.isOwner()) : [],
  );

  protected openSteps(): void {
    this.sheet.open();
  }

  /**
   * O Dashboard chegou pelo "Ver os 4 passos" (cartão de próximo passo): abre a folha uma vez,
   * no primeiro desenho do cartão. Quem apaga a marca do `history.state` é o Dashboard, mesmo
   * com o GET falho (aí este bloco nem monta). Com os 4 passos feitos, nada abre.
   */
  readonly openStepsOnArrival = input(false);
  /** O pedido de chegada foi atendido (ou não havia passo): o Dashboard o descarta. */
  readonly arrivalHandled = output<void>();

  private openStepsIfArrived(): void {
    afterNextRender(() => {
      if (!this.openStepsOnArrival()) return;
      if (this.next()) {
        // Sem quem abriu (veio de outra tela): o foco fica no "Ver os passos" antes de a folha
        // abrir, e é para ele que a folha devolve o foco ao fechar.
        this.openStepsButton()?.nativeElement.focus({ preventScroll: true });
        this.sheet.open();
      }
      this.arrivalHandled.emit();
    });
  }

  private readonly openStepsButton = viewChild<ElementRef<HTMLButtonElement>>('openStepsButton');
  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');
  /**
   * A faixa só entra no Tab quando rola (celular). No computador ela cabe inteira e não rola:
   * uma parada de Tab ali não leva a nada.
   */
  protected readonly stripScrolls = signal(false);

  constructor() {
    const doc = inject(DOCUMENT);
    const destroyRef = inject(DestroyRef);
    this.openStepsIfArrived();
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

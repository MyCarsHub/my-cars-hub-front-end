import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

import { AchievementsService } from '../../services/achievements.service';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { LayoutStore } from '../core/layouts/layout.store';
import { StatusChip } from '../core/status-chip/status-chip';
import { onboardingStepLabel } from '../onboarding-path/onboarding-path';
import { ChecklistSheet } from './checklist-sheet';
import { ChecklistSheetStore } from './checklist-sheet.store';
import { checklistView } from './checklist-view';

/**
 * Os dados da empresa ativa com a chave ligada e o checklist ainda aberto; senão `null`.
 * Chave desligada (ou sessão de suporte), GET falho ou os 4 passos feitos: nada aparece.
 */
function openChecklist() {
  const enabled = inject(FeatureFlagsService).companyAchievements;
  const service = inject(AchievementsService);
  return computed(() => {
    if (!enabled()) return null;
    const data = service.current();
    return data && !data.checklist.completed ? data : null;
  });
}

/**
 * Chip "Passo X de 4" numa linha própria, logo abaixo do bloco da empresa (canvas "Checklist:
 * onde fica", 08/12, opção A: `ChkACelMenu` e `ChkADesk`). O bloco da empresa já é um botão
 * (troca de empresa), por isso o chip é outro botão, alinhado com o nome. Abre a folha dos
 * passos; na gaveta do celular, fecha a gaveta antes. Some quando os 4 passos estão feitos.
 *
 * Importado sob demanda pelo menu, como o selo do nível: fora do bundle inicial.
 */
@Component({
  selector: 'app-sidebar-step-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  host: { class: 'block' },
  template: `
    @if (label(); as l) {
      <button
        type="button"
        class="ml-16 -mt-1.5 flex min-h-11 items-center rounded-lg
               focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        aria-haspopup="dialog"
        [attr.aria-label]="l + ': ver os passos'"
        (click)="open()"
        data-step-chip
      >
        <app-status-chip tone="orange" size="sm">{{ l }}</app-status-chip>
      </button>
    }
  `,
})
export class SidebarStepChip {
  /** Empresa ativa: trocar de empresa busca o checklist da nova. */
  readonly companyId = input.required<string>();

  private readonly enabled = inject(FeatureFlagsService).companyAchievements;
  private readonly service = inject(AchievementsService);
  private readonly layout = inject(LayoutStore);
  private readonly store = inject(ChecklistSheetStore);
  private readonly data = openChecklist();

  /** "Passo 3 de 4": o primeiro passo não feito, a mesma conta da folha. */
  protected readonly label = computed(() => {
    this.companyId();
    const data = this.data();
    return data ? onboardingStepLabel(checklistView(data, false).progress.step) : null;
  });

  constructor() {
    effect(() => {
      this.companyId();
      if (!this.enabled()) return;
      // Sem rastrear o estado do serviço: uma falha (estado nulo) não pode disparar outro GET.
      untracked(() => this.service.ensureLoaded());
    });
  }

  protected open(): void {
    this.layout.closeMobile();
    this.store.open();
  }
}

/**
 * Onde a folha dos passos é desenhada: no menu, fora da gaveta do celular, para abrir em
 * qualquer tela (pelo chip do menu ou pelo "Ver os passos" do Dashboard).
 *
 * Também mantém o checklist em dia fora do Dashboard: enquanto há passo pendente, busca de
 * novo a cada navegação (o carro salvo leva ao detalhe dele, e o chip passa a "Passo 3 de 4")
 * e quando a folha abre. `refresh()` junta os pedidos do mesmo instante num GET só.
 */
@Component({
  selector: 'app-checklist-sheet-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChecklistSheet],
  host: { class: 'contents' },
  template: `
    @if (store.isOpen()) {
      @if (data(); as d) {
        <app-checklist-sheet [data]="d" [isOwner]="isOwner()" (closed)="store.close()" />
      }
    }
  `,
})
export class ChecklistSheetHost {
  readonly isOwner = input(false);

  protected readonly store = inject(ChecklistSheetStore);
  protected readonly data = openChecklist();
  private readonly service = inject(AchievementsService);

  constructor() {
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (untracked(this.data)) this.service.refresh();
      });

    let wasOpen = false;
    effect(() => {
      const open = this.store.isOpen();
      if (open && !wasOpen) untracked(() => this.service.refresh());
      wasOpen = open;
    });

    // Sem o que mostrar (troca de empresa, GET falho, passos feitos), a folha não fica
    // "aberta" escondida para reaparecer sozinha depois.
    effect(() => {
      if (this.store.isOpen() && !this.data()) untracked(() => this.store.close());
    });
  }
}

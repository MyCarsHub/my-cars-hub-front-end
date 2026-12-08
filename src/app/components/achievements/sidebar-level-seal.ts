import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';

import { AchievementsService } from '../../services/achievements.service';
import { FeatureFlagsService } from '../../services/feature-flags.service';
import { LEVEL_ART } from './achievements-copy';
import { SealComponent, sealLabel } from './seal';

/**
 * Selo do nível (24 px) ao lado do nome da empresa no menu, computador e gaveta do celular
 * (pranchas `SelosMenuDesk` e `SelosMenuCel`). Aparece a partir do Nível 1 (decisão do dono).
 * Menu recolhido: só o selo, com o nome do nível no tooltip e no rótulo acessível.
 *
 * Importado sob demanda pelo menu (`import()`), para não pesar no bundle inicial; o menu só o
 * monta quando a lista `features` da sessão cita a chave. Sem dado (chave desligada aqui, GET
 * falho, outra empresa) não desenha nada.
 */
@Component({
  selector: 'app-sidebar-level-seal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SealComponent],
  host: { class: 'contents' },
  template: `
    @if (art(); as a) {
      <span class="block shrink-0" [title]="label()" data-level-seal>
        <app-seal [art]="a" [earned]="true" [size]="24" />
      </span>
    }
  `,
})
export class SidebarLevelSeal {
  /** Empresa ativa: trocar de empresa busca o nível da nova. */
  readonly companyId = input.required<string>();

  private readonly enabled = inject(FeatureFlagsService).companyAchievements;
  private readonly service = inject(AchievementsService);

  protected readonly art = computed(() => {
    this.companyId();
    if (!this.enabled()) return null;
    const data = this.service.current();
    return data ? (LEVEL_ART[data.level.code] ?? null) : null;
  });

  protected readonly label = computed(() => {
    const a = this.art();
    return a ? sealLabel(a, true) : '';
  });

  constructor() {
    effect(() => {
      this.companyId();
      if (!this.enabled()) return;
      // Sem rastrear o estado do serviço: uma falha (estado nulo) não pode disparar outro GET.
      untracked(() => this.service.ensureLoaded());
    });
  }
}

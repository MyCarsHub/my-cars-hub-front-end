import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import { SessionService } from '../../../services/session.service';
import type { StageActionKind, StageView } from './stage-view';

/**
 * O palco da Assinatura (prancha AssinaturaTela): o mesmo cartão do plano da tela "Seu Pro está
 * ativo", a frase do momento, as vagas e as ações. Escuro nos dois temas. Só desenha: quem decide
 * o texto é `stageView` e quem age é a página.
 */
@Component({
  selector: 'app-billing-stage',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './billing-stage.html',
  styleUrl: './billing-stage.css',
})
export class BillingStage {
  private readonly session = inject(SessionService);

  readonly view = input.required<StageView>();
  readonly act = output<StageActionKind>();

  protected readonly company = this.session.getItem('selectedCompanyName') ?? '';
  protected readonly initial = this.company.trim().charAt(0).toUpperCase();
  /** "Scale", "Starter" e "Enterprise" não cabem no tamanho do "Pro" ao lado da situação. */
  protected readonly size = computed(() => {
    const length = this.view().plan.length;
    return length > 7 ? 'long' : length > 5 ? 'mid' : null;
  });
}

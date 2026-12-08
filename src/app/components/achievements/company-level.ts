import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { CompanyAchievements } from '../../types/achievements.types';
import { LEVEL_ART, LEVEL_COPY, LEVEL_ORDER, nextLevelMissing } from './achievements-copy';
import { SealComponent } from './seal';

/**
 * Cartão "Seu nível" (canvas de 07/12): selo do nível em 64 px, nome, "Nível N de 3", a barra
 * de três segmentos e o que falta para o próximo. No Dashboard é um cartão; nas Configurações
 * fica dentro da seção Selos (por isso o título pode ser h2 ou h3). O conteúdo projetado entra
 * no fim do cartão (a linha "Próximo passo" do Dashboard).
 */
@Component({
  selector: 'app-company-level',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SealComponent],
  styleUrl: './achievements.css',
  host: { class: 'block min-w-0' },
  template: `
    <section class="lv h-full" [class.lv-in]="inset()" [attr.aria-labelledby]="headingId()" data-company-level>
      <div class="lv-top">
        <app-seal [art]="art()" [earned]="true" [size]="64" />
        <div class="lv-tx">
          <span class="lv-eb">Seu nível</span>
          @if (heading() === 'h2') {
            <h2 class="lv-nm" [id]="headingId()">{{ name() }}</h2>
          } @else {
            <h3 class="lv-nm" [id]="headingId()">{{ name() }}</h3>
          }
          <span class="lv-of">Nível {{ number() }} de 3</span>
        </div>
      </div>
      <div class="seg" aria-hidden="true">
        @for (on of segments(); track $index) {
          <i [class.on]="on"></i>
        }
      </div>
      @if (data().level.next; as next) {
        <p class="nx" data-next-level>
          Próximo nível: <b>{{ next.name }}</b>.
          @if (missing(); as m) {
            {{ m }}
          }
        </p>
      }
      <!-- O Dashboard põe aqui o "Próximo passo" (canvas de 08/12, opção A). -->
      <ng-content />
    </section>
  `,
})
export class CompanyLevel {
  readonly data = input.required<CompanyAchievements>();
  readonly heading = input<'h2' | 'h3'>('h2');
  readonly headingId = input('company-level-title');
  /** Dentro de um cartão (Configurações): fundo da página, como na prancha. */
  readonly inset = input(false);

  protected readonly art = computed(() => LEVEL_ART[this.data().level.code] ?? 'LEVEL_1');
  protected readonly number = computed(() => LEVEL_COPY[this.data().level.code]?.number ?? 1);
  protected readonly name = computed(
    () => this.data().level.name || LEVEL_COPY[this.data().level.code]?.name || '',
  );
  protected readonly segments = computed(() =>
    LEVEL_ORDER.map((_, i) => i < this.number()),
  );
  protected readonly missing = computed(() => nextLevelMissing(this.data()));
}

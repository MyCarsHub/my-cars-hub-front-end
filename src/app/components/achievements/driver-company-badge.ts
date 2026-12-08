import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { AchievementsService } from '../../services/achievements.service';
import { SealComponent } from './seal';

/**
 * Nome da locadora com o selo "Locadora verificada MyCarsHub" (24 px), no cartão "Aluguel da
 * semana" do /meu-painel (prancha `SelosMotoristaCel`). Só quando a locadora é verificada; GET
 * falho ou não verificada = nada aparece e o cartão fica como antes.
 */
@Component({
  selector: 'app-driver-company-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SealComponent],
  host: { class: 'contents' },
  template: `
    @if (badge(); as b) {
      @if (b.verified) {
        <p class="m-0 flex items-center gap-2 min-w-0" data-company-badge>
          <app-seal art="VERIFIED" [earned]="true" [size]="24" />
          <span class="text-sm text-fg-soft truncate">{{ b.companyName }}</span>
          <span class="text-xs text-fg-subtle whitespace-nowrap">verificada MyCarsHub</span>
        </p>
      }
    }
  `,
})
export class DriverCompanyBadge {
  protected readonly badge = toSignal(inject(AchievementsService).driverBadge(), {
    initialValue: null,
  });
}

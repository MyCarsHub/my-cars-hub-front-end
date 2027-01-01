import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { ApiErrorService } from '../../../services/api-error.service';
import { OwnersService } from '../../../services/owners.service';
import { defaultFrequency, frequencyTabs } from '../../../utils/payout-periods';

/**
 * O endereço antigo dos repasses por período (`/proprietarios/repasses`): Proprietários é a única
 * lista, e este endereço cai nela. Não desenha nada.
 */
@Component({
  selector: 'app-payout-periods',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class PayoutPeriods implements OnInit {
  private readonly ownersService = inject(OwnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * O mesmo período e ritmo na lista única; sem período pedido, o que falta repassar. Link com período
   * e sem frequência: vale a que tem mais proprietários.
   */
  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const periodo = params.get('periodo');
    const freq = params.get('freq');
    if (freq || !periodo) {
      this.openOwners(freq, periodo);
      return;
    }
    this.ownersService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (owners) => this.openOwners(defaultFrequency(frequencyTabs(owners)), periodo),
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.openOwners(null, periodo);
        },
      });
  }

  private openOwners(ritmo: string | null, periodo: string | null): void {
    void this.router.navigate(['/proprietarios'], {
      queryParams: {
        ritmo,
        periodo,
        status: periodo ? null : 'PENDING',
      },
      replaceUrl: true,
    });
  }
}

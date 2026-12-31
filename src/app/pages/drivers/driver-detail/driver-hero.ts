import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { DockStore } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';
import { PaintedCard, type PaintedTone } from '../../../components/core/painted-card/painted-card';
import { AccessService } from '../../../services/access.service';
import type { DriverResponse } from '../../../types/driver.types';
import type { RentalListItemDto, RentalResponseDto } from '../../../types/rental.types';
import { nationalPhone } from '../../../utils/phone-mask';
import { sentence } from '../../../components/core/form-board/form-board';
import { fullDate, PER_PERIOD, brl, rentedHero } from '../../vehicles/vehicle-page.model';
import { driverRentData, missingToRent } from '../driver-block-rules';
import type { Answer } from './answer';
import { rentalCar } from './rental-car';

interface HeroAction {
  readonly label: string;
  readonly icon: IconName;
  readonly run: () => void;
}

interface Hero {
  readonly tone: PaintedTone;
  readonly label: string;
  readonly big: string;
  readonly line: string;
}

/**
 * O que está acontecendo com o motorista agora: o aluguel dele, ou o que falta para alugar. A ação
 * principal mora no cartão a partir de `lg`; no celular e no tablet ela é o botão da barra de baixo.
 */
@Component({
  selector: 'app-driver-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, PaintedCard],
  host: { class: 'block' },
  template: `
    @let h = hero();
    <app-painted-card [tone]="h.tone" data-driver-hero>
      <div class="flex min-w-0 flex-col gap-1">
        <p class="text-sm">{{ h.label }}</p>
        <p class="text-xl font-medium text-pretty wrap-anywhere tabular-nums" data-hero-big>{{ h.big }}</p>
        @if (h.line) { <p class="text-base text-pretty tabular-nums" data-hero-line>{{ h.line }}</p> }
      </div>
      <div class="flex flex-wrap gap-2" [class.max-lg:hidden]="!whatsapp()">
        @if (action(); as a) {
          <button type="button" [appButton]="button()" class="max-lg:hidden!" (click)="a.run()" data-hero-action>
            <app-icon [name]="a.icon" [size]="20" /> {{ a.label }}
          </button>
        }
        @if (whatsapp(); as link) {
          <a [appButton]="button()" [href]="link" target="_blank" rel="noopener noreferrer" data-hero-whatsapp>
            <app-icon name="whatsapp" [size]="20" /> WhatsApp
          </a>
        }
      </div>
    </app-painted-card>
  `,
})
export class DriverHero {
  private readonly router = inject(Router);
  private readonly access = inject(AccessService);

  readonly driver = input.required<DriverResponse>();
  /** O aluguel em curso, ou o reservado. */
  readonly rental = input<RentalListItemDto | null>(null);
  /** O mesmo aluguel com as cobranças; `'failed'` = não deu para ler, `null` = sem acesso. */
  readonly detail = input<Answer<RentalResponseDto>>(null);
  readonly cnhExpired = input(false);
  /** "Deve R$ 1.000,00 do último aluguel.", ou vazio. */
  readonly debtLine = input('');
  /** "Reativar" pede confirmação, que é da página. */
  readonly reactivate = output<void>();

  private readonly missing = computed(() => missingToRent(driverRentData(this.driver(), this.cnhExpired())));

  protected readonly hero = computed<Hero>(() => {
    const rental = this.rental();
    if (rental) return this.rented(rental);
    const d = this.driver();
    if (d.status === 'SUSPENDED') {
      return {
        tone: 'white',
        label: 'Suspenso',
        big: 'Não pode alugar',
        line: 'Bloqueado para novos aluguéis até ser reativado.',
      };
    }
    if (d.status === 'WORKING') {
      return {
        tone: 'white',
        label: 'Sem aluguel agora',
        big: 'Marcado como em serviço',
        line: 'Mude a situação dele para alugar.',
      };
    }
    const missing = this.missing();
    return missing.length
      ? { tone: 'white', label: 'Sem aluguel agora', big: 'Falta para alugar', line: `${sentence(missing)}.` }
      : { tone: 'white', label: 'Sem aluguel agora', big: 'Pronto para alugar', line: ['O cadastro está completo.', this.debtLine()].filter(Boolean).join(' ') };
  });

  /** Preto em toda cor, menos no cartão escuro, onde sumiria. */
  protected readonly button = computed(() => (this.hero().tone === 'dark' ? 'neutral' : 'black'));

  private rented(rental: RentalListItemDto): Hero {
    const big = rentalCar(rental) || `${fullDate(rental.startDate)} a ${fullDate(rental.endDate)}`;
    if (rental.status === 'RESERVED') {
      return { tone: 'blue', label: 'Aluguel reservado', big, line: `Começa em ${fullDate(rental.startDate)}.` };
    }
    const read = this.detail();
    // Quem não pode ler as cobranças não vê uma falha: vê o cartão sem a linha delas.
    if (read === null) return { tone: 'dark', label: 'Aluguel em curso', big, line: '' };
    const detail = read === 'failed' ? null : read;
    const state = rentedHero(rental, detail);
    // Sem o acesso a Cobranças o servidor não manda o valor nem as cobranças: a linha some.
    const rate =
      detail?.periodRate == null ? '' : `${brl(detail.periodRate)} ${PER_PERIOD[rental.billingFrequency]}. `;
    return { tone: state.tone, label: 'Aluguel em curso', big, line: rate + state.line };
  }

  protected readonly action = computed<HeroAction | null>(() => {
    const rental = this.rental();
    if (rental) {
      return {
        label: rental.status === 'RESERVED' ? 'Ver reserva' : 'Ver aluguel',
        icon: 'key',
        run: () => void this.router.navigate(['/alugueis', rental.id]),
      };
    }
    const d = this.driver();
    const incomplete = d.status !== 'SUSPENDED' && (d.status === 'WORKING' || this.missing().length > 0);
    // The three ways out are of two areas: the driver, or a new rental.
    if (!this.access.canChange(d.status === 'SUSPENDED' || incomplete ? 'DRIVERS' : 'RENTALS')) return null;
    if (d.status === 'SUSPENDED') {
      return { label: 'Reativar', icon: 'check-circle', run: () => this.reactivate.emit() };
    }
    if (incomplete) {
      return {
        label: d.status === 'WORKING' ? 'Editar motorista' : 'Completar cadastro',
        icon: 'user',
        run: () => void this.router.navigate(['/motoristas', d.id, 'editar']),
      };
    }
    return {
      label: 'Criar aluguel',
      icon: 'key',
      run: () => void this.router.navigate(['/alugueis/novo'], { queryParams: { driverId: d.id } }),
    };
  });

  /** Só um telefone brasileiro inteiro abre conversa; qualquer outro ficaria sem destino. */
  protected readonly whatsapp = computed(() => {
    const digits = nationalPhone(this.driver().contact?.phone);
    return digits ? `https://wa.me/55${digits}` : null;
  });

  constructor() {
    const dock = inject(DockStore);
    effect((onCleanup) => {
      const a = this.action();
      if (a) onCleanup(dock.take({ label: () => a.label, icon: () => a.icon, run: () => a.run() }));
    });
  }
}

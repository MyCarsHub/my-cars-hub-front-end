import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PageCard } from '../../components/core/page-card/page-card';
import { AddressPayload } from '../../types/driver.types';

/**
 * Card "Endereço" do detalhe do motorista. Saiu do `driver-detail.html` (FEAT-0596), que
 * passa do teto de tamanho, para a seção "Multas" entrar sem o arquivo crescer.
 */
@Component({
  selector: 'app-driver-address-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard],
  host: { class: 'block' },
  template: `
    <app-page-card title="Endereço">
      <div class="p-4 sm:p-6 space-y-2">
        @if (address(); as a) {
          <p class="text-fg break-words">
            {{ a.street }}@if (a.number) {, {{ a.number }}}
            @if (a.complement) { <span class="text-fg-subtle">— {{ a.complement }}</span> }
          </p>
          <p class="text-sm text-fg-muted">{{ a.district }} · {{ a.city }}/{{ a.uf }}</p>
          <p class="text-xs text-fg-subtle tabular-nums">CEP {{ cep() }}</p>
        } @else {
          <p class="text-sm text-fg-muted" data-testid="address-pending">
            Aguardando o motorista completar o cadastro.
          </p>
        }
      </div>
    </app-page-card>
  `,
})
export class DriverAddressCard {
  readonly address = input<AddressPayload | null>(null);

  protected readonly cep = computed(() => {
    const raw = this.address()?.cep ?? '';
    const d = raw.replace(/\D/g, '');
    return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : raw;
  });
}

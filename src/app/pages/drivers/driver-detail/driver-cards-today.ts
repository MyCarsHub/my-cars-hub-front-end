import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { PageCard } from '../../../components/core/page-card/page-card';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import { DriverResponse, MARITAL_STATUS_LABELS } from '../../../types/driver.types';
import { driverStatusMeta } from '../../../utils/status-maps';
import { DriverAddressCard } from '../driver-address-card';
import { DriverContactsCard } from '../driver-contacts-card';

/**
 * Os cartões de dados do detalhe do motorista no visual de hoje. Saíram do `driver-detail.html`, que
 * passa do teto de tamanho, e somem com a chave do visual novo.
 */
@Component({
  selector: 'app-driver-cards-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DriverAddressCard, DriverContactsCard, PageCard, PersonNamePipe],
  host: { class: 'block' },
  templateUrl: './driver-cards-today.html',
})
export class DriverCardsToday {
  readonly driver = input.required<DriverResponse>();
  readonly contactsChanged = output<void>();

  protected readonly maritalStatusLabel = computed(() => {
    const status = this.driver().maritalStatus;
    return status ? (MARITAL_STATUS_LABELS[status] ?? null) : null;
  });

  protected readonly statusInfo = computed(() => {
    const s = this.driver().status;
    if (!s) return { label: '—', chip: 'bg-chip-neutral text-fg-soft' };
    const meta = driverStatusMeta(s);
    return { label: meta.label, chip: meta.chip };
  });

  /**
   * Contatos de terceiros (FEAT-0067). O contrato diz "sempre lista, nunca
   * null", mas a view não estoura se um backend antigo omitir a chave — mesma
   * postura fail-closed do `isAppDriver` (ver driver.types.ts).
   */
  protected readonly contacts = computed(
    () => this.driver().thirdPartyContacts ?? [],
  );

  protected readonly expiringSoon = computed(() => {
    const iso = this.driver().licenseExpiry;
    if (!iso) return false;
    const days = (new Date(iso + 'T00:00:00').getTime() - Date.now()) / 86400000;
    return days < 30;
  });

  protected formatDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    if (iso.length === 10) return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR');
    return new Date(iso).toLocaleDateString('pt-BR');
  }

  protected formatDoc(type: string | null, value: string | null): string {
    if (!type || !value) return '—';
    if (type === 'CPF' && value.length === 11) {
      return `${value.slice(0,3)}.${value.slice(3,6)}.${value.slice(6,9)}-${value.slice(9)}`;
    }
    if (type === 'CNPJ' && value.length === 14) {
      return `${value.slice(0,2)}.${value.slice(2,5)}.${value.slice(5,8)}/${value.slice(8,12)}-${value.slice(12)}`;
    }
    return value;
  }

  protected formatPhone(phone: string | null | undefined): string {
    const d = (phone ?? '').replace(/\D/g, '');
    if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
    return phone ?? '—';
  }
}

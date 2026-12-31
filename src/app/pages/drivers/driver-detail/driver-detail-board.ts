import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { KvList } from '../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { NotesPanel } from '../../../components/notes/notes-panel';
import { type DriverResponse, MARITAL_STATUS_LABELS } from '../../../types/driver.types';
import type { RentalListItemDto, RentalResponseDto } from '../../../types/rental.types';
import { formatCep } from '../../../utils/display-format';
import { fullDate } from '../../../utils/owners-view';
import { formatPhoneDisplay } from '../../../utils/phone-mask';
import { DriverContactsCard } from '../driver-contacts-card';
import { DriverDocumentsCard } from '../driver-documents-card';
import { formatRg } from '../driver-rg-mask';
import { AccessService } from '../../../services/access.service';
import { DriverDebtService } from '../../../services/driver-debt.service';
import { type Answer, answer } from './answer';
import { debtSentence } from './driver-debt';
import { DriverHero } from './driver-hero';
import { DriverHistory } from './driver-history';

/**
 * O detalhe do motorista no visual novo: o aluguel dele no topo, o histórico, os documentos e as
 * anotações; ao lado, a habilitação, o contato e os dados pessoais. A página carrega e age; aqui só
 * se mostra.
 */
@Component({
  selector: 'app-driver-detail-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DriverContactsCard, DriverDocumentsCard, DriverHero, DriverHistory, KvList, NotesPanel,
    PageCard, StatusChip,
  ],
  host: { class: 'block' },
  template: `
    @let d = driver();
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        @if (rentals() === undefined) {
          <div class="h-40 rounded-card bg-placeholder-fill animate-pulse motion-reduce:animate-none" aria-hidden="true"></div>
        } @else if (rentals() && rentals() !== 'failed') {
          <!-- Se os aluguéis falham, quem diz e tenta de novo é a linha deles no Histórico. -->
          <app-driver-hero [driver]="d" [rental]="rental()" [detail]="detail()" [cnhExpired]="cnh().days < 0" [debtLine]="debtLine()" (reactivate)="reactivate.emit()" />
        }
        <app-driver-history [driverId]="d.id" [rentals]="rentals()" [rentalsTotal]="rentalsTotal()" [rental]="rental()" [detail]="detail()"
          [today]="today()" [debt]="debt()" [driverName]="d.name" (retryRentals)="retryRentals.emit()" (retryDebt)="debtRead.reload()" />
        <div class="@container"><app-driver-documents-card [driverId]="d.id" [isAppDriver]="d.isAppDriver" /></div>
        <app-notes-panel linkType="DRIVER" [linkId]="d.id" [linkLabel]="d.name" emptyHint="Registre combinados e reclamações aqui." />
      </div>

      <div class="grid min-w-0 items-start gap-stack md:max-lg:grid-cols-2">
        <app-page-card title="Habilitação">
          @if (cnh().chip; as chip) {
            <app-status-chip cardActions size="sm" [tone]="chip.tone" data-cnh-chip>{{ chip.label }}</app-status-chip>
          }
          <div class="px-card pb-4 sm:px-6">
            @if (d.licenseNumber) {
              <dl appKvList flush dense class="py-0!">
                <div><dt>Número</dt><dd>{{ d.licenseNumber }}</dd></div>
                <div><dt>Categoria</dt><dd>{{ d.licenseCategory || '—' }}</dd></div>
                <div><dt>Vencimento</dt><dd>{{ fullDate(d.licenseExpiry) }}</dd></div>
              </dl>
            } @else {
              <p class="text-base text-pretty text-fg-muted" data-testid="license-pending">Aguardando o motorista completar o cadastro.</p>
            }
          </div>
        </app-page-card>

        <app-page-card title="Contato">
          <div class="px-card pb-4 sm:px-6">
            <dl appKvList flush dense class="py-0!">
              <div><dt>Telefone</dt><dd>{{ d.contact.phone ? phone(d.contact.phone) : '—' }}</dd></div>
              <div><dt>E-mail</dt><dd>{{ d.contact.email || '—' }}</dd></div>
              <div>
                <dt class="flex-none!">Endereço</dt>
                @if (address(); as line) { <dd>{{ line }}</dd> } @else { <dd data-testid="address-pending">Falta completar</dd> }
              </div>
            </dl>
            <app-driver-contacts-card [driverId]="d.id" [contacts]="contacts()" (changed)="contactsChanged.emit()" />
          </div>
        </app-page-card>

        <app-page-card title="Pessoal" class="md:max-lg:col-span-2">
          <div class="px-card pb-4 sm:px-6">
            <dl appKvList flush dense class="py-0!">
              <div><dt>RG</dt><dd>{{ rg() }}</dd></div>
              <div><dt>{{ d.document.type || 'Documento' }}</dt><dd>{{ d.document.value || '—' }}</dd></div>
              @if (d.nationality) { <div><dt>Nacionalidade</dt><dd>{{ d.nationality }}</dd></div> }
              @if (marital(); as text) { <div><dt>Estado civil</dt><dd>{{ text }}</dd></div> }
              <div><dt>Cadastrado em</dt><dd>{{ fullDate(d.createdDate) }}</dd></div>
              @if (d.modifyDate) { <div><dt>Última alteração</dt><dd>{{ fullDate(d.modifyDate) }}</dd></div> }
            </dl>
          </div>
        </app-page-card>
      </div>
    </div>
  `,
})
export class DriverDetailBoard {
  readonly driver = input.required<DriverResponse>();
  /** `undefined` = lendo, `'failed'` = não deu, `null` = sem permissão. */
  readonly rentals = input.required<Answer<readonly RentalListItemDto[]> | undefined>();
  readonly rentalsTotal = input(0);
  readonly rental = input<RentalListItemDto | null>(null);
  readonly detail = input<Answer<RentalResponseDto>>(null);
  readonly today = input.required<string>();

  readonly retryRentals = output<void>();
  readonly reactivate = output<void>();
  readonly contactsChanged = output<void>();

  private readonly access = inject(AccessService);
  private readonly debts = inject(DriverDebtService);
  /** Of the page, not of the rental: what is owed outlives it. Without the area nothing is asked. */
  protected readonly debtRead = rxResource({
    params: () => (this.access.canSee('CHARGES') ? this.driver().id : undefined),
    stream: ({ params }) => answer(this.debts.ofDriver(params)),
  });
  protected readonly debt = computed(() => this.debtRead.value() ?? null);
  protected readonly debtLine = computed(() => {
    const debt = this.debt();
    const rentals = this.rentals();
    return debt === 'failed' ? '' : debtSentence(debt, rentals && rentals !== 'failed' ? rentals : []);
  });

  protected readonly fullDate = fullDate;
  protected readonly phone = formatPhoneDisplay;
  /** O contrato diz "sempre lista"; um servidor antigo pode omitir a chave. */
  protected readonly contacts = computed(() => this.driver().thirdPartyContacts ?? []);

  /** Vencida e perto de vencer, pelo dia do negócio. Sem CNH, "Pendente". */
  protected readonly cnh = computed(() => {
    const expiry = this.driver().licenseExpiry;
    if (!this.driver().licenseNumber || !expiry) {
      return { days: 0, chip: { tone: 'amber' as const, label: 'Pendente' } };
    }
    const days = Math.round((Date.parse(expiry) - Date.parse(this.today())) / 86_400_000);
    if (days < 0) return { days, chip: { tone: 'red' as const, label: 'Vencida' } };
    if (days < 30) return { days, chip: { tone: 'amber' as const, label: 'Vence em breve' } };
    return { days, chip: null };
  });

  protected readonly address = computed(() => {
    const a = this.driver().address;
    if (!a) return null;
    const cep = a.cep ? formatCep(a.cep) : '';
    return [a.street, a.number, a.complement, a.district, [a.city, a.uf].filter(Boolean).join('/'), cep]
      .filter(Boolean)
      .join(', ');
  });

  protected readonly rg = computed(() => {
    const rg = this.driver().rg;
    return rg ? formatRg(rg.replace(/\D/g, '')) || rg : '—';
  });

  protected readonly marital = computed(() => {
    const status = this.driver().maritalStatus;
    return status ? (MARITAL_STATUS_LABELS[status] ?? null) : null;
  });
}

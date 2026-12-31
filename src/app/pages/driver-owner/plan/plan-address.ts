import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Icon } from '../../../components/core/icon/icon';
import { ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverPlanService } from '../../../services/driver-plan.service';
import { lostAnswer } from '../../../services/lost-answer';
import type { DriverPlanAddress, SavedPlanAddress } from '../../../types/driver-plan.types';
import { addressLine } from '../../../utils/owner-address';
import { PlanAddressSheet } from './plan-address-sheet';
import type { PlanNotice } from './plan-desk';

const UNKNOWN = 'Ficamos sem resposta e não sabemos se o endereço foi salvo.';

/** What the service invoice needs, the same rule of the server (`CompanyAddress#isComplete`). */
const isComplete = (address: SavedPlanAddress | null): boolean =>
  !!(address?.street && address.city && address.uf && address.cep);

/** The address that goes on his service invoices: he reads it and changes it, outside the checkout. */
@Component({
  selector: 'app-plan-address',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, Icon, ListGroup, ListRow, PlanAddressSheet],
  host: { class: 'block' },
  template: `
    <app-list-group heading="Nota fiscal" data-plan-address>
      @switch (state()) {
        @case ('ready') {
          <button type="button" appListRow aria-haspopup="dialog" data-address-edit (click)="edit()">
            <app-icon name="home" [size]="24" class="shrink-0" />
            <span class="t"><b>Endereço da nota</b><small>{{ line() ?? 'Você ainda não informou' }}</small></span>
            <span class="v">{{ line() ? 'Editar' : 'Adicionar' }}</span>
          </button>
        }
        @case ('error') {
          <!-- Never an empty form over an address that was not read: saving would erase it. -->
          <button type="button" appListRow data-address-retry (click)="read()">
            <app-icon name="home" [size]="24" class="shrink-0" />
            <span class="t"><b>Endereço da nota</b><small>Não foi possível carregar agora.</small></span>
            <span class="v">Tentar de novo</span>
          </button>
        }
        @default {
          <div appListRow role="status" data-address-loading>
            <app-icon name="home" [size]="24" class="shrink-0" />
            <span class="t"><b>Endereço da nota</b><small>Carregando…</small></span>
          </div>
        }
      }
    </app-list-group>
    <p class="mt-2 mb-0 px-1.5 text-sm/5 text-pretty text-fg-muted">{{ rule }}</p>
    @if (notice(); as notice) {
      <app-alert-banner class="mt-3" [variant]="notice.variant" [message]="notice.text" data-address-notice />
    }
    @if (editing()) {
      <app-plan-address-sheet
        title="Endereço da nota"
        [subtitle]="rule"
        action="Salvar endereço"
        [address]="address()"
        [busy]="saving()"
        [failure]="failure()"
        (sent)="save($event)"
        (closed)="editing.set(false)"
      />
    }
  `,
})
export class PlanAddress {
  /** The server says that the address is not complete. He may give it in the checkout too. */
  readonly missing = input(false);
  /** Now there is an address: the checkout does not have to ask for it. */
  readonly completed = output<void>();

  private readonly api = inject(DriverPlanService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly rule = 'Vale a partir da próxima nota fiscal. As já emitidas não mudam.';
  protected readonly state = signal<'idle' | 'loading' | 'error' | 'ready'>('idle');
  protected readonly address = signal<SavedPlanAddress | null>(null);
  protected readonly line = computed(() => addressLine(this.address()));
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly notice = signal<PlanNotice | null>(null);

  constructor() {
    // The first read, and another when the address came from the checkout.
    effect(() => {
      const missing = this.missing();
      untracked(() => {
        const state = this.state();
        const old = state === 'ready' && !missing && !isComplete(this.address());
        if (state === 'idle' || old) this.read();
      });
    });
  }

  protected edit(): void {
    this.failure.set(null);
    this.notice.set(null);
    this.editing.set(true);
  }

  protected read(done?: () => void): void {
    if (this.state() === 'loading') return;
    this.state.set('loading');
    this.api
      .address()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (address) => {
          this.address.set(address);
          this.state.set('ready');
          done?.();
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.state.set('error');
        },
      });
  }

  protected save(address: DriverPlanAddress): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.failure.set(null);
    this.api
      .changeAddress(address)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.editing.set(false);
          this.address.set(saved);
          this.notice.set({ variant: 'success', text: 'Endereço salvo. A próxima nota já sai com ele.' });
          this.tellIfComplete();
        },
        error: (err: unknown) => {
          this.saving.set(false);
          if (!lostAnswer(err)) {
            this.failure.set(this.apiErrors.messageFor(err, 'Não deu para salvar o endereço. Tente de novo.'));
            return;
          }
          this.apiErrors.claim(err);
          this.editing.set(false);
          this.notice.set({ variant: 'warning', text: UNKNOWN });
          this.read(() => {
            this.notice.set({ variant: 'warning', text: `${UNKNOWN} Confira o que aparece acima.` });
            this.tellIfComplete();
          });
        },
      });
  }

  private tellIfComplete(): void {
    if (isComplete(this.address())) this.completed.emit();
  }
}

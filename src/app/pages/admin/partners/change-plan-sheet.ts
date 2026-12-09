import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import type { AdminPartner } from '../../../types/admin-partner.types';
import { AdminPartnersService } from './admin-partners.service';
import { PartnerPlanRadios } from './partner-plan-radios';
import {
  type PartnerPlanOption,
  currentPlanOption,
  limitChangeLine,
  partnerPlanOptions,
} from './partner-copy';

/**
 * "Trocar plano" (canvas Parceiros 6): qualquer plano, para cima ou para baixo, vale na hora e não
 * cobra nada. Descer abaixo da frota segue a regra do bônus que vence: os carros que ela já tem
 * ficam, só não dá para cadastrar novos acima do limite (decisão do dono, 08/12).
 */
@Component({
  selector: 'app-change-partner-plan-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, PartnerPlanRadios],
  template: `
    <app-bottom-sheet #sheet title="Trocar plano" [busy]="saving()" (closed)="closed.emit()">
      <form
        id="partner-plan-form"
        class="flex flex-col gap-5"
        data-testid="change-plan-sheet"
        novalidate
        (submit)="$event.preventDefault(); submit()"
      >
        <p class="m-0 text-base text-fg-subtle" data-testid="change-plan-sub">
          {{ partner().companyName }} está no {{ partner().planName }}, como parceira. Sobe ou desce para
          qualquer plano, vale na hora e não cobra nada.
        </p>

        @if (plansError(); as err) {
          <app-alert-banner variant="error" [message]="err" />
        } @else {
          <app-partner-plan-radios
            [options]="options()"
            [value]="planCode()"
            [current]="currentCode()"
            [disabled]="saving()"
            (valueChange)="planCode.set($event)"
          />
        }

        <p class="m-0 text-sm text-fg-soft" data-testid="change-plan-note" aria-live="polite">
          @if (limitLine(); as line) {
            {{ line }}
          }
          Se descer para um plano menor que a frota, os carros que ela já tem ficam; só não dá para
          cadastrar novos acima do limite.
        </p>

        @if (error(); as err) {
          <app-alert-banner variant="error" [message]="err" />
        }
      </form>

      <div sheetFooter class="flex flex-col gap-2 lg:flex-row-reverse lg:justify-start lg:gap-3">
        <button
          type="submit"
          form="partner-plan-form"
          data-testid="change-plan-submit"
          class="press w-full lg:w-auto min-h-12 px-5 rounded-full bg-primary-500 text-base font-semibold text-white
                 hover:bg-primary-600 transition-colors disabled:opacity-60
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="!canSubmit()"
        >{{ submitLabel() }}</button>
        <button
          type="button"
          data-testid="change-plan-cancel"
          class="press w-full lg:w-auto min-h-12 px-5 rounded-full border border-edge-field text-base font-semibold text-fg
                 hover:bg-canvas transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="saving()"
          (click)="sheet.requestClose()"
        >Cancelar</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class ChangePartnerPlanSheet implements OnInit {
  private readonly service = inject(AdminPartnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet = viewChild.required<BottomSheet>('sheet');

  readonly partner = input.required<AdminPartner>();
  readonly closed = output<void>();
  readonly changed = output<AdminPartner>();

  protected readonly options = signal<PartnerPlanOption[]>([]);
  protected readonly plansError = signal<string | null>(null);
  protected readonly planCode = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly current = computed(() => currentPlanOption(this.options(), this.partner()));
  protected readonly currentCode = computed(() => this.current()?.code ?? '');
  private readonly chosen = computed(() => this.options().find((o) => o.code === this.planCode()) ?? null);

  protected readonly limitLine = computed(() => {
    const to = this.chosen();
    if (!to || to.code === this.currentCode()) return null;
    return limitChangeLine(this.partner().vehicleLimit ?? this.current()?.vehicleLimit ?? null, to.vehicleLimit);
  });

  protected readonly canSubmit = computed(
    () => this.planCode() !== '' && this.planCode() !== this.currentCode() && !this.saving(),
  );

  protected readonly submitLabel = computed(() => {
    if (this.saving()) return 'Salvando…';
    const to = this.chosen();
    return to && to.code !== this.currentCode() ? `Trocar para o ${to.name}` : 'Trocar plano';
  });

  ngOnInit(): void {
    this.service
      .plans()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plans) => {
          this.options.set(partnerPlanOptions(plans));
          this.planCode.set(this.currentCode());
        },
        error: (err: unknown) =>
          this.plansError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os planos.')),
      });
  }

  protected submit(): void {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    this.service
      .changePlan(this.partner().companyId, this.planCode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (partner) => {
          this.saving.set(false);
          this.changed.emit(partner);
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível trocar o plano.'));
        },
      });
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { ApiErrorService } from '../../../services/api-error.service';
import type { AdminPartner } from '../../../types/admin-partner.types';
import { AdminPartnersService } from './admin-partners.service';
import { partnerLinkLabel } from './partner-copy';

/**
 * "Remover parceiro?" (canvas Parceiros 7). Decisões do dono (08/12): vira cliente normal, com 7 dias
 * para escolher um plano e pagar, depois bloqueia como qualquer assinatura vencida; e o link para de
 * dar os 30% para novas locadoras.
 */
@Component({
  selector: 'app-remove-partner-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfirmDialog, AlertBanner],
  template: `
    <app-confirm-dialog
      [open]="true"
      title="Remover parceiro?"
      [message]="message()"
      confirmLabel="Remover parceiro"
      variant="danger"
      [busy]="removing()"
      (confirmed)="remove()"
      (cancelled)="cancel()"
    >
      <ul class="m-0 flex list-none flex-col gap-3 px-4 pb-3 sm:px-6" data-testid="remove-partner-what">
        <li class="flex items-start gap-3 text-sm text-fg-soft">
          <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-sunken text-fg-muted" aria-hidden="true">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18M3 12h18M3 17h10" /></svg>
          </span>
          <span>Sai do plano parceiro ({{ partner().planName }}) agora e passa a ver os planos em <b class="text-fg">Assinatura</b>.</span>
        </li>
        <li class="flex items-start gap-3 text-sm text-fg-soft">
          <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-sunken text-fg-muted" aria-hidden="true">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>
          </span>
          <span>O link <b class="text-fg break-all">{{ linkLabel() }}</b> para de dar os 30% de desconto.</span>
        </li>
      </ul>
      @if (error(); as err) {
        <div class="px-4 pb-3 sm:px-6"><app-alert-banner variant="error" [message]="err" /></div>
      }
    </app-confirm-dialog>
  `,
})
export class RemovePartnerDialog {
  private readonly service = inject(AdminPartnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly partner = input.required<AdminPartner>();
  readonly closed = output<void>();
  readonly removed = output<void>();

  protected readonly removing = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly message = computed(
    () =>
      `${this.partner().companyName} vira cliente normal: 7 dias para escolher um plano e pagar. ` +
      'Depois disso, o acesso fica bloqueado, como em qualquer assinatura vencida.',
  );
  protected readonly linkLabel = computed(() => partnerLinkLabel(this.partner().link));

  protected cancel(): void {
    if (this.removing()) return;
    this.closed.emit();
  }

  protected remove(): void {
    if (this.removing()) return;
    this.removing.set(true);
    this.error.set(null);
    this.service
      .remove(this.partner().companyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.removing.set(false);
          this.removed.emit();
        },
        error: (err: unknown) => {
          this.removing.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível remover o parceiro.'));
        },
      });
  }
}

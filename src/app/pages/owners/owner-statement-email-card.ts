import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { SwitchRow } from '../../components/access-row/switch-row';
import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerStatementEmailService } from '../../services/owner-statement-email.service';
import { recordRights } from '../../services/record-rights';
import { ROUTE_ACCESS } from '../../services/route-access';
import { OwnerStatementEmailOwner } from '../../types/owner-statement-email.types';

/**
 * "Prestação de contas por e-mail" no detalhe do proprietário: a chave do proprietário (o
 * opt-out do back, mostrado ao contrário: ligada = recebe), o aviso quando falta e-mail no
 * cadastro e quando a chave da empresa está desligada. Se a leitura falha (back sem a rota), o
 * cartão não aparece.
 */
@Component({
  selector: 'app-owner-statement-email-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, SwitchRow],
  template: `
      @if (state(); as s) {
        <div data-owner-statement-email>
          @if (can.change()) {
            <app-switch-row
              label="Prestação de contas por e-mail"
              [hint]="detail()"
              [checked]="!s.optedOut"
              [disabled]="saving()"
              (checkedChange)="toggle()"
            />
          } @else {
            <p class="text-base text-fg" data-owner-statement-email-read>
              Prestação de contas por e-mail<span class="block text-sm text-fg-subtle text-pretty">{{ detail() }}</span>
            </p>
          }
          @if (!s.hasEmail && can.change()) {
            <p class="text-sm text-fg-muted text-pretty" data-owner-statement-email-no-email>
              Sem e-mail no cadastro, a prestação de contas não tem para onde ir.
              <a class="inline-flex min-h-11 items-center font-semibold text-fg underline" [routerLink]="['/proprietarios', ownerId(), 'editar']">Cadastrar e-mail</a>
            </p>
          }
          @if (!s.companyEnabled) {
            <p class="text-sm text-fg-muted text-pretty" data-owner-statement-email-company-off>
              O envio automático está desligado nas
              @if (opensSettings()) {
                <a class="inline-flex min-h-11 items-center font-semibold text-fg underline" routerLink="/configuracoes">Configurações da empresa</a>.
              } @else { Configurações da empresa. }
              @if (can.change()) { Dá para enviar cada período pelo extrato. }
            </p>
          }
        </div>
      }
  `,
})
export class OwnerStatementEmailCard implements OnInit {
  private readonly service = inject(OwnerStatementEmailService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ownerId = input.required<string>();

  /** `null` enquanto não leu (ou se a leitura falhou): o cartão não aparece. */
  protected readonly state = signal<OwnerStatementEmailOwner | null>(null);
  readonly shown = computed(() => this.state() !== null);
  protected readonly saving = signal(false);
  protected readonly can = recordRights('PAYOUTS');
  private readonly access = inject(AccessService);
  protected readonly opensSettings = computed(() => this.access.admits(ROUTE_ACCESS.settings));

  protected readonly detail = computed(() => {
    const s = this.state();
    if (!s) return '';
    if (s.optedOut) return 'Pediu para não receber. Nem o envio automático nem o manual saem.';
    if (!s.hasEmail) return 'Recebe assim que tiver e-mail no cadastro.';
    return s.companyEnabled
      ? 'Recebe o extrato ao fim de cada período de repasse.'
      : 'Recebe quando você enviar pelo extrato do período.';
  });

  ngOnInit(): void {
    this.service
      .owner(this.ownerId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.state.set(s),
        error: () => this.state.set(null),
      });
  }

  protected toggle(): void {
    const current = this.state();
    if (!current || this.saving()) return;
    const optedOut = !current.optedOut;
    // Otimista: a chave muda na hora e volta se o back recusar.
    this.state.set({ ...current, optedOut });
    this.saving.set(true);
    this.service
      .updateOptOut(this.ownerId(), optedOut)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.state.set(s);
          this.saving.set(false);
          this.notifications.success(
            s.optedOut
              ? 'O proprietário não vai mais receber a prestação de contas por e-mail.'
              : 'O proprietário volta a receber a prestação de contas por e-mail.',
          );
        },
        error: (err: unknown) => {
          this.state.set(current);
          this.saving.set(false);
          this.notifications.error(
            this.apiErrors.messageFor(err, 'Não foi possível salvar. Tente de novo.'),
          );
        },
      });
  }
}

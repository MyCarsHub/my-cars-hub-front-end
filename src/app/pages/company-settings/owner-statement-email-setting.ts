import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { SwitchRow } from '../../components/access-row/switch-row';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { UiNext } from '../../services/ui-next.service';
import { OwnerStatementEmailService } from '../../services/owner-statement-email.service';

/**
 * "Proprietários" nas Configurações da empresa: a chave "Enviar prestação de contas por e-mail
 * ao proprietário". Ligada, cada período encerrado sai por e-mail para os proprietários com
 * e-mail no cadastro que não pediram para parar. Se a leitura falha (back sem a rota), o cartão
 * não aparece: a página fica como antes.
 */
@Component({
  selector: 'app-owner-statement-email-setting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchRow],
  styleUrls: ['../../components/core/create-card/create-card.css'],
  template: `
    @if (enabled() !== null || pending()) {
      <section
        class="rc-card"
        aria-labelledby="company-owner-email-title"
        data-owner-statement-email-setting
      >
        <h2 class="rc-ch" id="company-owner-email-title">Proprietários</h2>
        <div class="rc-cb">
          @if (enabled() === null) {
            <span class="block h-14 animate-pulse rounded-inner bg-placeholder-fill" aria-hidden="true"></span>
          } @else {
            <app-switch-row
              label="Enviar prestação de contas por e-mail ao proprietário"
              hint="Ao fim de cada período de repasse, o proprietário recebe o extrato dos carros dele, com o nome do motorista. Quem pediu para não receber fica de fora."
              [checked]="enabled()!" (checkedChange)="toggle()" [disabled]="saving()"
            />
          }
        </div>
      </section>
    }
  `,
})
export class OwnerStatementEmailSetting implements OnInit {
  private readonly service = inject(OwnerStatementEmailService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly next = inject(UiNext).on();

  /** `null` enquanto não leu (ou se a leitura falhou): o cartão não aparece. */
  protected readonly enabled = signal<boolean | null>(null);
  protected readonly saving = signal(false);
  private readonly reading = signal(true);
  /** Visual novo: o cartão guarda o lugar enquanto lê, sem a chave; hoje ele só aparece lido. */
  protected readonly pending = computed(() => this.next && this.reading());

  ngOnInit(): void {
    this.service
      .settings()
      .pipe(
        finalize(() => this.reading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (s) => this.enabled.set(!!s.enabled),
        error: () => this.enabled.set(null),
      });
  }

  protected toggle(): void {
    const current = this.enabled();
    if (current === null || this.saving()) return;
    const next = !current;
    // Otimista: a chave muda na hora e volta se o back recusar.
    this.enabled.set(next);
    this.saving.set(true);
    this.service
      .updateSettings(next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.enabled.set(!!s.enabled);
          this.saving.set(false);
          this.notifications.success(
            s.enabled
              ? 'Prestação de contas por e-mail ligada.'
              : 'Prestação de contas por e-mail desligada.',
          );
        },
        error: (err: unknown) => {
          this.enabled.set(current);
          this.saving.set(false);
          this.notifications.error(
            this.apiErrors.messageFor(err, 'Não foi possível salvar. Tente de novo.'),
          );
        },
      });
  }
}

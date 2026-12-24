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
          <div class="flex items-center justify-between gap-4">
            <div class="min-w-0">
              <p id="owner-statement-email-label" class="text-sm font-semibold text-fg text-pretty">
                Enviar prestação de contas por e-mail ao proprietário
              </p>
              <p
                id="owner-statement-email-hint"
                class="mt-0.5 text-[13px] text-fg-subtle text-pretty"
              >
                Ao fim de cada período de repasse, o proprietário recebe o extrato dos carros dele,
                com o nome do motorista. Quem pediu para não receber fica de fora.
              </p>
            </div>
            @if (enabled() === null) {
              <span class="h-6.5 w-13 shrink-0 animate-pulse rounded-full bg-placeholder-fill" aria-hidden="true"></span>
            } @else {
            <button
              type="button"
              role="switch"
              data-owner-statement-email-switch
              [attr.aria-checked]="enabled()"
              aria-labelledby="owner-statement-email-label"
              aria-describedby="owner-statement-email-hint"
              [attr.aria-disabled]="saving() ? 'true' : null"
              [attr.aria-busy]="saving() ? 'true' : null"
              (click)="toggle()"
              class="flex h-11 w-13 shrink-0 items-center justify-center rounded-full
                     aria-disabled:cursor-wait aria-disabled:opacity-60
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              <span
                class="relative block h-6.5 w-11 rounded-full transition-colors motion-reduce:transition-none"
                [class.bg-primary-500]="enabled()"
                [class.bg-neutral-300]="!enabled()"
                [class.dark:bg-neutral-600]="!enabled()"
                aria-hidden="true"
              >
                <span
                  class="absolute top-[3px] left-[3px] h-5 w-5 rounded-full bg-surface shadow
                         transition-transform motion-reduce:transition-none"
                  [style.transform]="enabled() ? 'translateX(18px)' : null"
                ></span>
              </span>
            </button>
            }
          </div>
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

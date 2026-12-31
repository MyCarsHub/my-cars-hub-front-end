import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { SwitchRow } from '../../components/access-row/switch-row';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { Button } from '../../components/core/button/button';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnerPayoutPeriodsService } from '../../services/owner-payout-periods.service';
import { isAnswerLost } from '../../services/record-write';
import type { PayoutReminderSettings } from '../../types/owner-period.types';

const LOST = 'Não recebemos a confirmação. Recarregue a página para ver se o lembrete mudou.';
const MAX_DAYS = 30;

/**
 * "Lembrete de repasse" nas Configurações, junto da prestação de contas: quantos dias depois do
 * aluguel recebido a empresa quer ser lembrada de repassar. Nasce desligado e sem número sugerido.
 * O lembrete aparece no calendário e na lista de Proprietários, nunca no sino. Num back sem a rota,
 * o cartão não existe.
 */
@Component({
  selector: 'app-payout-reminder-setting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, Button, FieldControl, FormField, SwitchRow],
  host: { class: 'block empty:hidden' },
  styleUrls: ['../../components/core/create-card/create-card.css'],
  template: `
    @if (saved()) {
      <section class="rc-card" aria-labelledby="payout-reminder-title" data-payout-reminder-setting>
        <h2 class="rc-ch" id="payout-reminder-title">Lembrete de repasse</h2>
        <div class="rc-cb">
          <app-switch-row
            label="Lembrar de repassar ao proprietário"
            hint="Aparece no calendário e em Proprietários enquanto o repasse não for marcado."
            [checked]="on()" (checkedChange)="toggle($event)" [disabled]="saving()"
          />
          @if (on()) {
            <form class="flex flex-col gap-3" novalidate (submit)="submit($event)">
              <app-form-field label="Dias depois do aluguel recebido" [required]="true" [hint]="'De 1 a ' + max + '.'" [error]="problem()">
                <input appFieldControl inputmode="numeric" autocomplete="off" maxlength="2" data-payout-reminder-days
                  class="w-full rounded-field border bg-canvas px-4 text-base text-fg tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-400 sm:max-w-40"
                  [disabled]="saving()" [value]="text()" (input)="onDays($event)" />
              </app-form-field>
              @if (changed()) {
                <button type="submit" appButton class="sm:self-start" data-payout-reminder-save
                  [phase]="saving() ? 'busy' : 'idle'">{{ saved()?.enabled ? 'Salvar' : 'Ligar lembrete' }}</button>
              }
            </form>
          }
          @if (error(); as message) {
            <app-alert-banner variant="error" [message]="message" data-payout-reminder-error />
          }
        </div>
      </section>
    }
  `,
})
export class PayoutReminderSetting implements OnInit {
  private readonly service = inject(OwnerPayoutPeriodsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly max = MAX_DAYS;
  /** `null` enquanto não leu, ou se a leitura falhou: o cartão não aparece. */
  protected readonly saved = signal<PayoutReminderSettings | null>(null);
  /** A chave como está na tela: ligada antes de ter os dias, ela só vale depois de salvar. */
  protected readonly on = signal(false);
  protected readonly text = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly submitted = signal(false);

  private readonly days = computed(() => {
    const n = Number(this.text());
    return this.text() && n >= 1 && n <= MAX_DAYS ? n : null;
  });
  protected readonly problem = computed(() => {
    if (this.days() !== null || (!this.text() && !this.submitted())) return null;
    return `Informe de 1 a ${MAX_DAYS} dias.`;
  });
  protected readonly changed = computed(() => {
    const s = this.saved();
    return !!s && (!s.enabled || this.days() !== s.daysAfterRent);
  });

  ngOnInit(): void {
    this.service
      .reminder()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.show(s),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }

  private show(s: PayoutReminderSettings): void {
    this.saved.set(s);
    this.on.set(s.enabled);
    this.text.set(s.daysAfterRent ? String(s.daysAfterRent) : '');
    this.submitted.set(false);
  }

  /** Desligar vale na hora. Ligar também, quando os dias já foram escolhidos um dia. */
  protected toggle(on: boolean): void {
    const s = this.saved();
    if (!s || this.saving()) return;
    this.on.set(on);
    this.error.set(null);
    if (on !== s.enabled && (!on || s.daysAfterRent !== null)) this.save({ enabled: on, daysAfterRent: s.daysAfterRent });
  }

  protected onDays(event: Event): void {
    const field = event.target as HTMLInputElement;
    field.value = field.value.replace(/\D/g, '');
    this.text.set(field.value);
    this.error.set(null);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.submitted.set(true);
    const days = this.days();
    if (days !== null) this.save({ enabled: true, daysAfterRent: days });
  }

  private save(settings: PayoutReminderSettings): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.service
      .saveReminder(settings)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.saving.set(false);
          this.show(s);
          this.notifications.success(s.enabled ? 'Lembrete de repasse ligado.' : 'Lembrete de repasse desligado.');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.on.set(settings.enabled && !this.saved()?.enabled ? true : !!this.saved()?.enabled);
          const message = this.apiErrors.messageFor(err, 'Não foi possível salvar o lembrete.');
          this.error.set(isAnswerLost(err) ? LOST : message);
        },
      });
  }
}

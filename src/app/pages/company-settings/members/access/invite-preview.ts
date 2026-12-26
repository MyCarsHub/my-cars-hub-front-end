import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { SwitchRow } from '../../../../components/access-row/switch-row';
import { Icon } from '../../../../components/core/icon/icon';
import { CarImage } from '../../../../components/vehicles/car-image/car-image';
import { PAPER, PAPER_SOFT } from './access-look';

/** "Assim o convite chega": what the person reads, by which way, and what they need to enter. */
@Component({
  selector: 'app-invite-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CarImage, Icon, NgOptimizedImage, SwitchRow],
  host: { class: 'block' },
  template: `
    <div class="overflow-hidden" [class]="paper" data-invite-preview>
      <div class="px-4 pt-4">
        <img ngSrc="svg/logo-my-cars-hub-complete.svg" width="118" height="28" alt="MyCarsHub" />
        <p class="mt-3 text-2xl leading-tight tracking-tight text-balance">
          {{ company() || 'A sua empresa' }} convidou você
        </p>
        <p class="mt-2 text-sm text-pretty" [class]="soft">{{ line() }}</p>
      </div>
      <app-car-image tone="light" sizes="260px" class="mt-2 -mr-6 ml-auto w-3/4" />
    </div>
    <div class="mt-3 flex min-h-14 items-center gap-3">
      <span class="grid size-10 shrink-0 place-items-center rounded-full bg-fg/[0.08] text-fg">
        <app-icon name="mail" [size]="20" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-base text-fg">Vai por e-mail</span>
        <span class="block truncate text-sm text-fg-subtle">{{
          email() || 'O endereço do cadastro'
        }}</span>
      </span>
      <app-icon name="check" [size]="20" class="mr-3 text-fg" />
    </div>
    <div class="flex items-center gap-3">
      <span class="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-700 text-white">
        <app-icon name="whatsapp" [size]="20" />
      </span>
      <app-switch-row
        class="min-w-0 flex-1"
        label="Mandar no WhatsApp"
        hint="Com a mensagem escrita"
        [(checked)]="whatsApp"
      />
    </div>
    <p class="mt-2 text-sm text-fg-muted text-pretty" data-invite-login>
      A pessoa entra com a conta Google desse mesmo e-mail. Cada um precisa do próprio acesso, sem
      dividir a conta.
    </p>
  `,
})
export class InvitePreview {
  readonly company = input<string | null>(null);
  /** "Ana, você entra como Financeiro: mexe em…" */
  readonly line = input.required<string>();
  readonly email = input('');
  /** Opens WhatsApp with the link when the invite is ready. */
  readonly whatsApp = model.required<boolean>();

  protected readonly paper = PAPER;
  protected readonly soft = PAPER_SOFT;
}

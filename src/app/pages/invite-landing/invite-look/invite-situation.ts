import { NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../components/core/icon/icon';
import { initialOf } from './initial-of';

/** What the scene shows. The paint says how it ended: green it worked, amber wait, blue your turn. */
export type InviteScene =
  | 'cancelled'
  | 'used'
  | 'not-found'
  | 'incomplete'
  | 'wrong-account'
  | 'sign-in'
  | 'offline'
  | 'linked'
  | 'code-gone'
  | 'declined'
  | 'stopped'
  | 'confirm';

const SCENES: Readonly<Record<InviteScene, { paint: string; caption: string }>> = {
  cancelled: { paint: 'iv-grey', caption: 'A empresa cancelou' },
  used: { paint: 'iv-green', caption: 'Já foi aceito antes' },
  'not-found': { paint: 'iv-grey', caption: 'Link que não existe' },
  incomplete: { paint: 'iv-blue', caption: 'Link cortado' },
  'wrong-account': { paint: 'iv-blue', caption: 'Conta Google de outro e-mail' },
  'sign-in': { paint: 'iv-blue', caption: 'Falta entrar com o Google' },
  offline: { paint: 'iv-grey', caption: 'Sem resposta do servidor' },
  linked: { paint: 'iv-green', caption: 'Aceito, mas o painel não abriu' },
  'code-gone': { paint: 'iv-amber', caption: 'O código não vale mais' },
  declined: { paint: 'iv-grey', caption: 'Você recusou' },
  stopped: { paint: 'iv-grey', caption: 'Não dá para seguir por aqui' },
  confirm: { paint: 'iv-white', caption: 'A locadora já preencheu tudo' },
};

/**
 * A whole screen for an invite that stops or waits: the painted scene, what happened (`title` and
 * `text`) and, projected, the way out. The scene is decoration; the words below say it all.
 */
@Component({
  selector: 'app-invite-situation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [NgOptimizedImage, RouterLink, Icon],
  styleUrl: './invite-situation.css',
  host: { class: 'iv-stop' },
  template: `
    <header class="iv-top">
      <a
        routerLink="/"
        class="press inline-flex min-h-11 items-center"
        aria-label="MyCarsHub, início"
      >
        <img
          ngSrc="svg/logo-my-cars-hub-complete-dark.svg"
          width="173"
          height="23"
          priority
          alt=""
        />
      </a>
    </header>
    <main>
      <section class="iv-stc" [attr.aria-labelledby]="titleId()">
        <div class="iv-scene {{ look().paint }}" aria-hidden="true">
          <small>{{ look().caption }}</small>
          @switch (scene()) {
            @case ('not-found') {
              <div class="iv-ticket iv-empty">Nenhum convite<br />neste link</div>
              <span class="iv-seal iv-white"><app-icon name="search" [size]="28" /></span>
            }
            @case ('incomplete') {
              <div class="iv-pill">
                <app-icon name="shield" /><span>mycarshub.app.br/convite</span>
              </div>
            }
            @case ('wrong-account') {
              <div class="iv-pills">
                <div class="iv-pill">
                  <app-icon name="mail" /><span>{{ detail() || 'e-mail do convite' }}</span>
                </div>
                <div class="iv-pill iv-off">
                  <app-icon name="user" /><span>outra conta</span><app-icon name="close" />
                </div>
              </div>
            }
            @case ('sign-in') {
              <div class="iv-pill">
                <app-icon name="mail" /><span>{{ detail() || 'e-mail do convite' }}</span>
              </div>
            }
            @case ('offline') {
              <app-icon name="wifi-off" [size]="40" class="scale-[2.2]" />
            }
            @case ('linked') {
              <div class="iv-door">
                <span class="iv-mark">{{ initial() }}</span>
              </div>
            }
            @case ('code-gone') {
              <div class="iv-digits">
                @for (digit of digits; track $index) {
                  <i>{{ digit }}</i>
                }
              </div>
              <span class="iv-seal"><app-icon name="clock" [size]="28" /></span>
            }
            @case ('stopped') {
              <div class="iv-paper"><i></i><i></i><i></i></div>
              <span class="iv-seal iv-red"><app-icon name="shield" [size]="28" /></span>
            }
            @case ('confirm') {
              <div class="iv-pills mt-6">
                @for (item of ready; track item) {
                  <div class="iv-pill iv-done"><app-icon name="check" />{{ item }}</div>
                }
              </div>
            }
            @default {
              <div class="iv-ticket" [class.iv-faded]="scene() !== 'used'">
                <span class="iv-mark">{{ initial() }}</span>
                <span>
                  <b>{{ companyName() }}</b>
                  @if (detail()) {
                    <small>{{ detail() }}</small>
                  }
                </span>
              </div>
              @if (scene() === 'used') {
                <span class="iv-seal"><app-icon name="check" [size]="28" /></span>
              } @else {
                <span class="iv-seal iv-red"><app-icon name="close" [size]="28" /></span>
              }
            }
          }
        </div>
        <div class="iv-stc-body">
          <h1 [id]="titleId()">{{ title() }}</h1>
          <p class="iv-stc-text"><ng-content select="[situationText]" /></p>
          <ng-content />
          <div class="iv-stc-act"><ng-content select="[situationAction]" /></div>
        </div>
      </section>
    </main>
  `,
})
export class InviteSituation {
  readonly scene = input.required<InviteScene>();
  readonly title = input.required<string>();
  readonly companyName = input('');
  /** Second line of the ticket (the access) or the invited e-mail. */
  readonly detail = input('');
  readonly titleId = input('invite-title');

  protected readonly digits = [4, 8, 2, 1, 9, 0] as const;
  protected readonly ready = ['CNH', 'Endereço', 'CPF'] as const;
  protected readonly look = computed(() => SCENES[this.scene()]);
  protected readonly initial = computed(() => initialOf(this.companyName()));
}

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SwitchRow } from '../../../components/access-row/switch-row';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { IconRow } from '../../../components/core/icon-row/icon-row';

const LINK =
  'inline-flex min-h-11 items-center rounded-field underline underline-offset-4 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400';

/** Cartão Contrato: a origem escolhida ao criar, com cadeado; no cadastro, a chave. */
@Component({
  selector: 'app-rf-contract',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, IconRow, RouterLink, SwitchRow],
  host: { class: 'block space-y-3' },
  template: `
    @if (editing()) {
      <app-icon-row
        icon="lock"
        title="Contrato pelo modelo"
        detail="Escolhido quando o aluguel foi criado. Não muda aqui."
        data-testid="contract-locked"
      >
        <span class="flex-none text-base text-fg-soft">{{ on() ? 'Ligado' : 'Desligado' }}</span>
      </app-icon-row>
    } @else {
      <app-switch-row
        label="Gerar o contrato pelo modelo"
        hint="Sai pronto com os dados do motorista e do carro. Desligado, você envia o PDF depois."
        [checked]="on()"
        (checkedChange)="switched.emit($event)"
      />
      @if (on() && !hasTemplate()) {
        <app-alert-banner variant="warning" data-testid="contract-no-template">
          <p>Você ainda não tem um modelo de contrato.</p>
          @if (isOwner()) {
            <a routerLink="/configuracoes/contratos" [class]="link">Criar meu modelo</a>
          } @else {
            <p>Peça ao dono da conta para criar um, ou desligue o contrato pelo modelo.</p>
          }
        </app-alert-banner>
      }
    }
  `,
})
export class ContractRow {
  readonly editing = input(false);
  readonly on = input(false);
  readonly hasTemplate = input(false);
  readonly isOwner = input(false);
  readonly switched = output<boolean>();

  protected readonly link = LINK;
}

/** Cartão Como cobrar: a cobrança automática, com cadeado depois de criada; no cadastro, a chave. */
@Component({
  selector: 'app-rf-billing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, IconRow, RouterLink, SwitchRow],
  host: { class: 'block space-y-3' },
  template: `
    @if (editing()) {
      <app-icon-row icon="lock" title="Cobranças automáticas" [detail]="lockedDetail()" data-testid="billing-locked">
        <span class="flex-none text-base text-fg-soft">{{ on() ? 'Ligado' : 'Desligado' }}</span>
      </app-icon-row>
    } @else {
      <app-switch-row
        label="Cobranças automáticas"
        hint="Pix pela sua conta Asaas. Desligado, você recebe por fora."
        [tip]="on() && connected() ? 'Ao criar, mostramos um resumo das cobranças e você confirma antes de elas irem ao Asaas.' : ''"
        [checked]="on()"
        (checkedChange)="switched.emit($event)"
      />
    }
    @if (!editing() && on() && connected() && isOwner()) {
      <p class="text-base text-fg-muted" data-testid="billing-connected">
        Veja se a conexão está ativa em
        <a routerLink="/configuracoes/integracoes/asaas" [class]="link + ' text-fg'">Integrações</a>.
      </p>
    }
    @if (on() && known() && !connected()) {
      <app-alert-banner variant="warning" data-testid="billing-not-connected">
        <p>Sua conta Asaas não está conectada.</p>
        @if (isOwner()) {
          <a routerLink="/configuracoes/integracoes/asaas" [class]="link">Conectar o Asaas</a>
        } @else {
          <p>Peça ao dono da conta para conectar.</p>
        }
      </app-alert-banner>
    } @else if (!editing() && !on() && known() && !connected() && isOwner()) {
      <p class="text-base text-fg-muted" data-testid="billing-connect-reminder">
        Para a cobrança sair sozinha,
        <a routerLink="/configuracoes/integracoes/asaas" [class]="link + ' text-fg'">conecte o Asaas</a>.
      </p>
    }
  `,
})
export class BillingRow {
  readonly editing = input(false);
  readonly on = input(false);
  /** O estado do Asaas já chegou; antes dele não se sabe se falta conectar. */
  readonly known = input(false);
  readonly connected = input(false);
  readonly isOwner = input(false);
  readonly switched = output<boolean>();

  protected readonly link = LINK;
  protected readonly lockedDetail = computed(() =>
    this.on()
      ? 'Pix pela sua conta Asaas. Não muda depois de criado.'
      : 'Você recebe por fora e marca cada cobrança. Não muda depois de criado.',
  );
}

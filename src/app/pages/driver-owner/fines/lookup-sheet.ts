import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { ddmm } from '../../driver-finance/driver-finance.calc';
import { lastLookupLine, lookupResult } from './lookup-copy';
import { LookupDesk } from './lookup-desk';

/** "Buscar multas do carro": free, or the price first and then his yes. It can be closed while it runs. */
@Component({
  selector: 'app-lookup-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BottomSheet, BrlPipe, Button, LoadFailed, RouterLink],
  template: `
    <app-bottom-sheet title="Buscar multas do carro" subtitle="No país, no estado e nos radares" (closed)="closed.emit()">
      <div class="grid gap-4 text-base/6 text-fg" data-lookup [attr.data-phase]="desk.phase()">
        @if (desk.note(); as note) {
          <app-alert-banner variant="warning" [message]="note" />
        }
        @switch (desk.phase()) {
          @case ('running') {
            <div role="status" class="grid gap-3">
              <p class="m-0 text-2xl tracking-tight">Buscando agora</p>
              <p class="m-0 text-fg-muted">Pode levar 2 minutos. Pode fechar: o resultado aparece na lista.</p>
              <div class="h-2 overflow-hidden rounded-full bg-chip-neutral" aria-hidden="true">
                <i class="block h-full w-1/2 animate-pulse rounded-full bg-primary-500"></i>
              </div>
            </div>
          }
          @case ('waiting') {
            <div role="status" class="grid gap-3" data-lookup-waiting>
              <p class="m-0 text-2xl tracking-tight">Uma busca está em andamento</p>
              <p class="m-0 text-fg-muted">Ela pode levar alguns minutos. O resultado e o valor aparecem aqui. Não precisa buscar de novo.</p>
              <div class="h-2 overflow-hidden rounded-full bg-chip-neutral" aria-hidden="true">
                <i class="block h-full w-1/2 animate-pulse rounded-full bg-primary-500"></i>
              </div>
            </div>
            @if (desk.unread()) {
              <p class="m-0 text-fg-muted" role="status">{{ unreadText }}</p>
            }
          }
          @case ('done') {
            @if (result(); as r) {
              <div role="status" class="grid gap-2">
                @if (desk.replayed()) {
                  <p class="m-0" data-lookup-replayed>Esta é a sua busca de antes, feita há pouco.</p>
                }
                <p class="m-0 text-2xl tracking-tight">{{ r.title }}</p>
                <p class="m-0 text-fg-muted">{{ r.text }}</p>
                @if (r.price; as price) {
                  <p class="m-0 tabular-nums" data-lookup-cost>{{ price }}</p>
                }
              </div>
              @if (r.warning; as warning) {
                <app-alert-banner variant="warning" [message]="warning" />
              }
            }
          }
          @case ('lost') {
            <app-alert-banner
              variant="warning"
              message="Ficamos sem resposta. Não sabemos se a busca terminou nem se ela foi cobrada."
              data-lookup-lost
            />
            <p class="m-0 text-fg-muted">
              Estamos conferindo. O resultado e o valor aparecem aqui. Se ela não começou, avisamos em cerca de um minuto.
            </p>
            @if (desk.unread()) {
              <p class="m-0 text-fg-muted" role="status">{{ unreadText }}</p>
            }
          }
          @case ('confirm') {
            <div class="grid gap-2" data-lookup-confirm>
              <p class="m-0 text-4xl tracking-tight tabular-nums">{{ desk.status()?.nextPriceCents | brl }}</p>
              <p class="m-0">Entra na próxima fatura do seu plano.</p>
              <p class="m-0 text-fg-muted">
                A grátis deste mês já foi usada.{{ freeAgain() }} Se uma base pública não responder, o valor pode ser menor.
              </p>
            </div>
          }
          @default {
            @if (desk.block(); as block) {
              <div class="grid gap-2" data-lookup-block>
                <p class="m-0 text-2xl tracking-tight">{{ block.title }}</p>
                <p class="m-0 text-fg-muted">{{ block.text }}</p>
              </div>
            } @else if (desk.unread()) {
              <app-load-failed message="Não foi possível abrir a busca agora." [canGoBack]="false" (retry)="desk.read()" />
            } @else if (desk.status(); as status) {
              @if (status.nextIsFree) {
                <div class="grid gap-2" data-lookup-free>
                  <p class="m-0 text-4xl tracking-tight">Grátis</p>
                  <p class="m-0">É a grátis deste mês.</p>
                  <p class="m-0 text-fg-muted tabular-nums">Depois dela, cada busca custa {{ status.paidPriceCents | brl }}.</p>
                </div>
              } @else {
                <div class="grid gap-2" data-lookup-paid>
                  <p class="m-0 text-4xl tracking-tight tabular-nums">{{ status.nextPriceCents | brl }}</p>
                  <p class="m-0 text-fg-muted">A grátis deste mês já foi usada.{{ freeAgain() }}</p>
                </div>
              }
              @if (last(); as line) {
                <p class="m-0 text-fg-muted tabular-nums" data-lookup-last>{{ line }}</p>
              }
            } @else {
              <div class="h-24 animate-pulse rounded-card bg-placeholder-fill" role="status" aria-label="Abrindo a busca"></div>
            }
          }
        }
      </div>
      <div sheetFooter class="grid gap-2 pt-3 md:grid-cols-2">
        <button type="button" appButton="neutral" full class="order-last md:order-none" (click)="back()">
          {{ desk.phase() === 'confirm' ? 'Voltar' : 'Fechar' }}
        </button>
        @switch (desk.phase()) {
          @case ('confirm') {
            <button type="button" appButton full data-lookup-yes [disabled]="!desk.armed()" (click)="desk.confirm()">
              Confirmar {{ desk.status()?.nextPriceCents | brl }}
            </button>
          }
          @case ('waiting') {
            <button type="button" appButton full data-lookup-check [phase]="desk.reading() ? 'busy' : 'idle'" (click)="desk.read()">Conferir agora</button>
          }
          @case ('lost') {
            <button type="button" appButton full data-lookup-check [phase]="desk.reading() ? 'busy' : 'idle'" (click)="desk.read()">Conferir agora</button>
          }
          @case ('done') {
            <button type="button" appButton="neutral" full data-lookup-another (click)="desk.another()">Fazer outra busca</button>
          }
          @case ('idle') {
            @if (desk.block(); as block) {
              @if (block.link; as link) {
                <a appButton full [routerLink]="link.route">{{ link.label }}</a>
              } @else if (block.again) {
                <button type="button" appButton full data-lookup-check [phase]="desk.reading() ? 'busy' : 'idle'" (click)="desk.read()">Conferir agora</button>
              }
            } @else if (desk.status()) {
              <button type="button" appButton full data-lookup-go [disabled]="desk.reading()" (click)="desk.ask()">
                {{ desk.status()!.nextIsFree ? 'Buscar grátis' : 'Continuar' }}
              </button>
            }
          }
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class LookupSheet {
  readonly closed = output<void>();
  protected readonly desk = inject(LookupDesk);
  private readonly sheet = viewChild.required(BottomSheet);

  protected readonly unreadText = 'Não deu para conferir agora. Vamos conferir de novo em instantes.';
  protected readonly last = computed(() => {
    const status = this.desk.status();
    return status && lastLookupLine(status);
  });
  protected readonly result = computed(() => {
    const lookup = this.desk.result();
    return lookup && lookupResult(lookup, this.desk.replayed());
  });
  protected readonly freeAgain = computed(() => {
    const day = this.desk.status()?.freeAgainOn;
    return day ? ` A próxima é em ${ddmm(day)}.` : '';
  });

  constructor() {
    this.desk.open();
    inject(DestroyRef).onDestroy(() => this.desk.close());
  }

  protected back(): void {
    if (this.desk.phase() === 'confirm') this.desk.giveUp();
    else this.sheet().requestClose();
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { EaseHeight } from '../../../components/core/ease-height/ease-height';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { ListAddresses } from '../../../components/lists/list-return';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { canTurnOn, leadsThePage, lookupBlock, lookupEmpty } from './fine-lookup-block-state';
import { ADVANCED_QUERY, TURN_ON_QUERY } from './fine-lookup-copy';
import { FineLookupLine } from './fine-lookup-line';
import { FineLookupOffer } from './fine-lookup-offer';
import { FineLookupSheets } from './fine-lookup-sheets';
import { FineLookupSheetsController } from './fine-lookup-sheets.controller';
import { LookupTurnOff } from './fine-lookup-turn-off';
import { FineLookupTurnOnSheet } from './fine-lookup-turn-on-sheet';

/**
 * A busca automática na página Multas, no visual novo: o bloco grande para quem pode ligar, ou uma
 * linha calma com o que se sabe dela (`lookupBlock`). As folhas são as de sempre, do mesmo
 * `FineLookupSheetsController` da página do Buscador. No visual de hoje quem aparece é o
 * `FineLookupCard`.
 */
@Component({
  selector: 'app-fine-lookup-block',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    ConfirmDialog,
    DataListMenuItem,
    EaseHeight,
    FineLookupLine,
    FineLookupOffer,
    FineLookupSheets,
    FineLookupTurnOnSheet,
  ],
  providers: [FineLookupSheetsController],
  host: { class: 'block', '[class.hidden]': "block().kind === 'hidden'" },
  template: `
    @let b = block();
    <div appEaseHeight class="flow-root" data-fine-lookup-block>
      @switch (b.kind) {
        @case ('hidden') {}
        @case ('loading') {
          <app-fine-lookup-offer [settings]="null" />
        }
        @case ('offer') {
          <app-fine-lookup-offer
            [settings]="b.settings"
            [canLookupNow]="c.canLookupNow()"
            (turnOn)="c.openTurnOn()"
            (lookupNow)="c.openLookupNow()"
            (complete)="c.completeRenavam($event)"
          >
            @if (c.usage()) {
              <app-actions-menu label="Opções da busca de multas" class="[&>div>button]:text-inherit!" [menuWidth]="248" [pop]="true">
                <button type="button" dataListMenuItem data-lookup-usage (click)="c.openUsage()">Ver buscas do mês</button>
                <button type="button" dataListMenuItem data-lookup-cap (click)="c.openFrequency(true)">Limite do Buscar agora</button>
              </app-actions-menu>
            }
          </app-fine-lookup-offer>
        }
        @default {
          <app-fine-lookup-line
            [block]="b"
            [usage]="c.usage()"
            [canLookupNow]="c.canLookupNow() && b.kind !== 'failed'"
            (retry)="c.load()"
            (lookupNow)="c.openLookupNow()"
            (complete)="c.completeRenavam($event)"
          >
            @if (b.kind !== 'failed' && (runs() || c.usage())) {
              <app-actions-menu label="Opções da busca automática" [menuWidth]="248" [pop]="true">
                @if (runs()) {
                  <button type="button" dataListMenuItem data-lookup-frequency (click)="c.openFrequency(false)">Mudar frequência ou dia</button>
                }
                @if (c.usage()) {
                  <button type="button" dataListMenuItem data-lookup-usage (click)="c.openUsage()">Ver buscas do mês</button>
                }
                @if (c.canEdit()) {
                  <button type="button" dataListMenuItem data-lookup-cap (click)="c.openFrequency(true)">Limite do Buscar agora</button>
                }
                @if (runs()) {
                  <button type="button" dataListMenuItem="danger" data-lookup-off (click)="off.ask()">Desligar busca automática</button>
                }
              </app-actions-menu>
            }
          </app-fine-lookup-line>
        }
      }

      @if (batch(); as line) {
        <div class="mt-2 flex min-h-13 items-center justify-between gap-2.5 rounded-full bg-surface py-1 pr-1 pl-4 text-sm leading-5 text-fg-muted" role="status" data-lookup-batch>
          <span class="flex min-w-0 items-center gap-2.5">
            @if (c.batchRunner.running()) {
              <span class="size-4 flex-none animate-spin rounded-full border-2 border-surface-strong border-t-fg motion-reduce:animate-none" aria-hidden="true"></span>
            }
            {{ line }}
          </span>
          <button type="button" class="press inline-flex h-11 shrink-0 items-center rounded-full bg-surface-strong px-5 font-medium text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400" aria-haspopup="dialog" (click)="c.openProgress()">Ver</button>
        </div>
      }
    </div>

    <app-fine-lookup-sheets />
    @if (c.sheet() === 'turn-on') {
      @if (c.settings(); as settings) {
        <app-fine-lookup-turn-on-sheet
          [settings]="settings"
          (turnedOn)="onTurnedOn($event)"
          (refreshed)="c.onRefreshed($event)"
          (closed)="onTurnOnClosed()"
        />
      }
    }
    <app-confirm-dialog
      [open]="off.asking()"
      title="Desligar a busca automática?"
      message="Nenhum veículo é conferido sozinho a partir de agora. O que já foi conferido neste mês continua na próxima fatura. Você pode ligar de novo quando quiser."
      confirmLabel="Desligar"
      variant="danger"
      [busy]="off.busy()"
      (confirmed)="turnOff()"
      (cancelled)="off.cancel()"
    />
  `,
})
export class FineLookupBlock {
  protected readonly c = inject(FineLookupSheetsController);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute, { optional: true });
  /** O endereço para onde uma multa aberta volta: sem o pedido de abrir a folha. */
  private readonly addresses = inject(ListAddresses);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Um lote terminou: a lista de multas relê. */
  readonly searched = output<void>();

  readonly block = computed(() => lookupBlock(this.c.settings(), this.c.canEdit()));
  /** O bloco tem a ação laranja da página: "Nova multa" fica neutro. */
  readonly leads = computed(() => leadsThePage(this.block()));
  /** O que a lista sem nenhuma multa pode dizer. */
  readonly empty = computed(() => lookupEmpty(this.block(), this.c.usage()));

  /** O dono tem uma frequência gravada, valendo ou parada: dá para mudar e desligar. */
  protected readonly runs = computed(() => {
    const { kind } = this.block();
    return this.c.canEdit() && (kind === 'on' || kind === 'stopped');
  });
  protected readonly batch = computed(() => this.c.batchLine()?.replace(' · Ver', '') ?? null);
  protected readonly off = new LookupTurnOff((settings) => this.c.onRefreshed(settings));
  private justTurnedOn = false;

  constructor() {
    const query = this.route?.snapshot.queryParamMap;
    const raiseCap = query?.get('limite') === ADVANCED_QUERY.limite;
    const turnOn = query?.get('buscar') === TURN_ON_QUERY.buscar;
    // Sai do endereço logo: voltar para cá, ou recarregar, não abre a folha de novo.
    if (turnOn) afterNextRender(() => this.dropTurnOnQuery());
    this.c.load((settings) => {
      if (raiseCap && this.c.canEdit()) this.c.openFrequency(true);
      else if (turnOn && canTurnOn(settings, this.c.canEdit())) this.c.openTurnOn();
    });
    this.c.batchFinished.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.searched.emit());
  }

  protected onTurnedOn(settings: FineLookupSettings): void {
    this.justTurnedOn = true;
    this.c.onTurnedOn(settings);
  }

  protected onTurnOnClosed(): void {
    this.c.closeSheet();
    if (!this.justTurnedOn) return;
    this.justTurnedOn = false;
    // O botão que abriu a folha já não existe: o foco vai para a linha que tomou o lugar dele.
    afterNextRender(() => this.host.querySelector<HTMLElement>('#lookup-line-title')?.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  protected turnOff(): void {
    const settings = this.c.settings();
    if (settings) this.off.confirm(settings.manualCapCents);
  }

  private dropTurnOnQuery(): void {
    const target = {
      relativeTo: this.route,
      queryParams: { buscar: null },
      queryParamsHandling: 'merge' as const,
    };
    this.addresses.remember(this.router.serializeUrl(this.router.createUrlTree([], target)));
    void this.router.navigate([], { ...target, replaceUrl: true });
  }
}

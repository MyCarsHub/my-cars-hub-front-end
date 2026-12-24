import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { Button } from '../../../components/core/button/button';
import { PaintedSheet } from '../../../components/core/painted-sheet/painted-sheet';
import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { brlFromCents } from '../../../utils/fine-display';
import { DAYS_OF_MONTH, WEEKDAY_OPTIONS } from './fine-lookup-schedule';
import { FREQUENCY_OPTIONS, lookupBill, turnOnNotes } from './fine-lookup-turn-on-copy';
import { FineLookupOnScene } from './fine-lookup-on-scene';
import { LookupTurnOn } from './fine-lookup-turn-on';

/** O certo do botão fica à vista antes de a cena entrar, e a folha sai por baixo dela. */
const CHECK_MS = 520;
const SHEET_LEAVES_MS = 500;

/**
 * Ligar a busca automática (prancha `MultasLigarTela`), numa folha só: escolher a frequência e o
 * dia, confirmar com a conta inteira, e a cena azul com a data da primeira busca. O pedido e o que
 * fazer quando ele falha são do `LookupTurnOn`.
 */
@Component({
  selector: 'app-fine-lookup-turn-on-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FineLookupOnScene, PaintedSheet],
  template: `
    @if (!sheetGone()) {
      <app-painted-sheet
        title="Ligar a busca automática de multas"
        [label]="'Busca ' + chosen().name.toLowerCase()"
        [amountCents]="bill()?.cents ?? null"
        [sub]="bill()?.sub ?? null"
        [busy]="flow.locked()"
        [step]="flow.step()"
        (closed)="onSheetClosed()"
        data-lookup-turn-on
      >
        @if (flow.step() === 'choose') {
          <div class="flex grow flex-col" data-step="choose">
            <fieldset class="m-0 grid min-w-0 gap-1 border-0 p-0" [class.enter-up]="moved()">
              <legend class="sr-only">Frequência</legend>
              @for (option of options(); track option.value) {
                <label
                  class="option press relative flex min-h-14.5 cursor-pointer items-center justify-between gap-3 rounded-[1.375rem] px-4.5 py-2 text-fg
                         has-checked:bg-fg has-checked:text-canvas has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-500"
                >
                  <input
                    type="radio"
                    class="sr-only"
                    name="lookup-frequency"
                    [value]="option.value"
                    [checked]="flow.frequency() === option.value"
                    [attr.data-autofocus]="flow.frequency() === option.value ? '' : null"
                    (change)="flow.choose(option.value)"
                  />
                  <span class="min-w-0">
                    <b class="block text-bar leading-5.5 font-medium">{{ option.name }}</b>
                    <small class="block text-sm leading-4.5 opacity-70">{{ option.times }}</small>
                  </span>
                  <span class="shrink-0 text-bar tabular-nums">{{ option.price }}</span>
                </label>
              }
            </fieldset>

            <fieldset class="m-0 min-w-0 border-0 p-0 pt-3.5" [class.enter-up]="moved()" style="--stagger-i: 1">
              <legend class="float-left mx-1 mb-2 p-0 text-base leading-5.5 text-fg">
                {{ monthly() ? 'Em que dia do mês' : 'Em que dia da semana' }}
              </legend>
              <div
                #days
                class="days clear-both -mx-4.5 flex gap-1 overflow-x-auto overscroll-x-contain px-4.5 py-0.5 md:-mx-6.5 md:px-6.5"
                data-no-drag
              >
                @for (day of dayOptions(); track day.value) {
                  <label
                    class="day press grid h-11 min-w-11 shrink-0 cursor-pointer place-items-center rounded-full text-base text-fg tabular-nums
                           has-checked:bg-fg has-checked:font-bold has-checked:text-canvas
                           has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-primary-500"
                    [class.grow]="!monthly()"
                  >
                    <input
                      type="radio"
                      class="sr-only"
                      name="lookup-day"
                      [value]="day.value"
                      [checked]="day.value === picked()"
                      [attr.aria-label]="day.name"
                      (change)="pick(day.value)"
                    />
                    <span aria-hidden="true">{{ day.short }}</span>
                  </label>
                }
              </div>
            </fieldset>

            <p class="mx-1 mt-2 min-h-9.5 text-sm leading-4.75 text-pretty text-fg-muted" aria-live="polite" data-day-hint
              [class.enter-up]="moved()" style="--stagger-i: 2">{{ flow.hint() }}</p>
            <div class="mt-auto pt-2.5" [class.enter-up]="moved()" style="--stagger-i: 3">
              <button type="button" appButton full data-lookup-next (click)="go('confirm')">Continuar</button>
            </div>
          </div>
        } @else {
          <div
            #confirmStep
            class="flex grow flex-col px-1 pt-1.5 focus:outline-none"
            tabindex="-1"
            role="group"
            aria-label="Confirme antes de ligar"
            data-step="confirm"
          >
            <dl class="enter-up m-0 grid gap-3">
              <div class="flex items-baseline justify-between gap-3.5">
                <dt class="text-bar">Agora</dt>
                <dd class="m-0 text-head leading-9.5 font-light tracking-tight tabular-nums text-fg">{{ nothingNow }}</dd>
              </div>
              <div class="flex flex-wrap items-baseline justify-between gap-x-3.5">
                <dt class="text-bar" data-lookup-plan>{{ flow.plan() }}</dt>
                <dd class="m-0 ml-auto text-right text-bar tabular-nums text-fg" data-lookup-amount>{{ bill()?.amount }}</dd>
              </div>
            </dl>
            @if (bill()?.math; as math) {
              <p class="enter-up mt-1 text-right text-sm leading-4.75 text-fg-muted tabular-nums" style="--stagger-i: 1" data-lookup-math>{{ math }}</p>
            }
            <div aria-live="assertive">
              @if (flow.trouble(); as trouble) {
                <p class="mt-4 rounded-inner bg-rose-50 px-4 py-3 text-sm leading-5.25 text-rose-800 dark:bg-rose-500/16 dark:text-rose-200" data-lookup-trouble>{{ trouble.text }}</p>
              }
            </div>
            @if (!flow.trouble()) {
              <ul class="enter-up m-0 mt-4.5 grid list-none gap-2.25 p-0" style="--stagger-i: 2" data-lookup-notes>
                @for (note of notes(); track note) {
                  <li class="text-sm leading-5.25 text-pretty text-fg-muted">{{ note }}</li>
                }
              </ul>
            }
            <div class="enter-up mt-auto grid gap-0.5 pt-5" style="--stagger-i: 3">
              @if (flow.trouble()?.kind === 'unknown') {
                <button type="button" appButton full data-lookup-check (click)="flow.checkAgain()">Conferir de novo</button>
              } @else {
                <button type="button" appButton full [phase]="flow.phase()" data-lookup-confirm (click)="flow.confirm()">Ligar busca automática</button>
              }
              <button
                type="button"
                class="press min-h-action rounded-button text-base text-fg-muted hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                [attr.aria-disabled]="flow.locked() ? 'true' : null"
                (click)="go('choose')"
              >Voltar</button>
            </div>
          </div>
        }
      </app-painted-sheet>
    }
    @if (scene(); as saved) {
      <app-fine-lookup-on-scene [settings]="saved" (closed)="closed.emit({ unsure: false })" />
    }
  `,
  styles: `
    .option, .day { transition: transform 150ms var(--ease-ios), background-color 220ms var(--ease-ios), color 220ms var(--ease-ios); }
    .days { scrollbar-width: none; }
    .days::-webkit-scrollbar { display: none; }
  `,
})
export class FineLookupTurnOnSheet {
  readonly settings = input.required<FineLookupSettings>();
  /** Está ligada, e esta é a situação que o servidor devolveu. */
  readonly turnedOn = output<FineLookupSettings>();
  readonly refreshed = output<FineLookupSettings>();
  /** `unsure`: fechou sem saber se ligou, e quem abriu relê a situação. */
  readonly closed = output<{ readonly unsure: boolean }>();

  protected readonly nothingNow = brlFromCents(0);
  protected readonly flow = new LookupTurnOn(
    // A entrada só existe depois de criado o componente: lida aqui dentro, na hora do uso.
    computed(() => this.settings()),
    {
      answered: (settings) => this.onAnswered(settings),
      refreshed: (settings) => this.refreshed.emit(settings),
    },
  );
  private readonly sheet = viewChild(PaintedSheet);
  private readonly days = viewChild<ElementRef<HTMLElement>>('days');
  private readonly confirmStep = viewChild<ElementRef<HTMLElement>>('confirmStep');
  private readonly injector = inject(Injector);
  private readonly timers: ReturnType<typeof setTimeout>[] = [];

  /** A primeira abertura sobe com a folha; os passos seguintes entram em cascata. */
  protected readonly moved = signal(false);
  protected readonly sheetGone = signal(false);
  protected readonly scene = signal<FineLookupSettings | null>(null);

  protected readonly monthly = computed(() => this.flow.frequency() === 'MONTHLY');
  protected readonly chosen = computed(
    () => FREQUENCY_OPTIONS.find((option) => option.value === this.flow.frequency()) ?? FREQUENCY_OPTIONS[0],
  );
  protected readonly bill = computed(() => lookupBill(this.settings(), this.flow.frequency()));
  protected readonly options = computed(() =>
    FREQUENCY_OPTIONS.map((option) => {
      const bill = lookupBill(this.settings(), option.value);
      const price = bill ? brlFromCents(bill.cents) : '';
      return { ...option, price: bill && !bill.isTotal ? `${price} cada` : price };
    }),
  );
  protected readonly dayOptions = computed(() =>
    this.monthly()
      ? DAYS_OF_MONTH.map((value) => ({ value, name: `Dia ${value}`, short: String(value) }))
      : WEEKDAY_OPTIONS.map(({ value, label }) => ({ value, name: label, short: label.slice(0, 3) })),
  );
  protected readonly picked = computed(() => (this.monthly() ? this.flow.day() : this.flow.weekday()));
  protected readonly notes = computed(() =>
    turnOnNotes(this.settings(), this.flow.frequency(), this.flow.dayIsGone()),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timers.forEach(clearTimeout));
    // O dia escolhido à vista, sem mexer na rolagem de quem está escolhendo.
    effect(() => {
      this.monthly();
      this.days();
      untracked(() => afterNextRender(() => this.showPicked(), { injector: this.injector }));
    });
  }

  protected pick(value: number): void {
    if (this.monthly()) this.flow.pickDay(value);
    else this.flow.pickWeekday(value);
  }

  protected go(step: 'choose' | 'confirm'): void {
    if (this.flow.locked()) return;
    this.moved.set(true);
    if (step === 'confirm') this.flow.next();
    else this.flow.back();
    afterNextRender(
      () => {
        const target = this.confirmStep()?.nativeElement ?? this.checkedOption();
        target?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected onSheetClosed(): void {
    this.sheetGone.set(true);
    if (!this.scene()) this.closed.emit({ unsure: this.flow.trouble()?.kind === 'unknown' });
  }

  private onAnswered(settings: FineLookupSettings): void {
    this.turnedOn.emit(settings);
    this.after(CHECK_MS, () => {
      this.scene.set(settings);
      this.after(SHEET_LEAVES_MS, () => this.sheet()?.requestClose(true));
    });
  }

  private after(ms: number, run: () => void): void {
    this.timers.push(setTimeout(run, ms));
  }

  private checkedOption(): HTMLElement | null {
    return this.days()?.nativeElement.closest('[data-step]')?.querySelector<HTMLElement>('input:checked') ?? null;
  }

  private showPicked(): void {
    const strip = this.days()?.nativeElement;
    const day = strip?.querySelector<HTMLElement>('input:checked')?.parentElement;
    if (!strip || !day) return;
    strip.scrollLeft = day.offsetLeft + day.offsetWidth / 2 - strip.offsetLeft - strip.clientWidth / 2;
  }
}

import { DestroyRef, Signal, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout } from 'rxjs';

import { ApiErrorService } from '../../../services/api-error.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { isAnswerLost } from '../../../services/record-write';
import { SameSession, injectSameSession } from '../../../services/still-here';
import type { FineLookupFrequency, FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { MAX_DAY_OF_MONTH, schedulePayload, scheduleName } from './fine-lookup-schedule';

/** Sem resposta neste tempo, a tela para de esperar e lê a situação. */
export const TURN_ON_TIMEOUT_MS = 20_000;

/**
 * Por que não deu. `refused`: o servidor recusou. `off`: a resposta se perdeu e a releitura disse
 * que segue desligada. `unknown`: nem a releitura respondeu, então nada se afirma sobre cobrança.
 */
export interface TurnOnTrouble {
  readonly kind: 'refused' | 'off' | 'unknown';
  readonly text: string;
}

export interface TurnOnEvents {
  /** Está ligada: foi o servidor que disse. */
  answered(settings: FineLookupSettings): void;
  /** Não ligou, e esta é a situação relida. */
  refreshed(settings: FineLookupSettings): void;
}

const OFF_TEXT = 'Não foi possível ligar. Nada foi cobrado. Tente de novo.';
const UNKNOWN_TEXT = 'Não conseguimos confirmar se a busca ligou. Confira antes de tentar de novo.';

/**
 * Ligar a busca automática, que é paga. Escolher e avançar não enviam nada; só `confirm()`, no passo
 * que mostra o preço, manda o pedido, uma vez por confirmação. Perdida a resposta, a situação é
 * lida de novo antes de dizer qualquer coisa. Precisa de um contexto de injeção.
 */
export class LookupTurnOn {
  private readonly service = inject(FineLookupSettingsService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  private readonly since = injectSameSession();
  private readonly today = todayInBusinessTz();

  readonly step = signal<'choose' | 'confirm'>('choose');
  readonly frequency = signal<FineLookupFrequency>('MONTHLY');
  /** O dia que o servidor já guardava, ou o último. Reler a situação não apaga a escolha. */
  readonly day = linkedSignal<number | null, number>({
    source: () => this.settings().dayOfMonth ?? null,
    computation: (saved) => saved ?? MAX_DAY_OF_MONTH,
  });
  readonly weekday = linkedSignal<number | null, number>({
    source: () => this.settings().weekday ?? null,
    computation: (saved) => saved ?? 1,
  });
  readonly phase = signal<'idle' | 'busy' | 'done'>('idle');
  readonly trouble = signal<TurnOnTrouble | null>(null);
  readonly locked = computed(() => this.phase() !== 'idle');

  /** "Mensal, todo dia 28". */
  readonly plan = computed(() =>
    scheduleName({
      ...this.settings(),
      frequency: this.frequency(),
      effectiveFrequency: this.frequency(),
      dayOfMonth: this.day(),
      weekday: this.weekday(),
    }),
  );

  /** O dia do mensal já passou, ou é hoje: a busca de hoje já rodou, de madrugada. */
  readonly dayIsGone = computed(
    () => this.frequency() === 'MONTHLY' && this.day() <= Number(this.today.slice(8, 10)),
  );

  readonly hint = computed(() => {
    if (this.frequency() === 'BIWEEKLY') return 'Uma semana sim, outra não, de madrugada. Em alguns meses entra uma 3ª busca.';
    if (this.frequency() === 'WEEKLY') return 'A busca sai de madrugada. No mês de 5 semanas entra uma 5ª busca.';
    if (!this.dayIsGone()) return 'A busca sai de madrugada.';
    const gone = this.day() === Number(this.today.slice(8, 10)) ? 'é hoje' : 'já passou';
    return `O dia ${this.day()} ${gone}: a primeira busca pode sair já na próxima madrugada.`;
  });

  constructor(
    private readonly settings: Signal<FineLookupSettings>,
    private readonly events: TurnOnEvents,
  ) {}

  choose(frequency: FineLookupFrequency): void {
    if (!this.locked()) this.frequency.set(frequency);
  }

  pickDay(day: number): void {
    if (!this.locked()) this.day.set(day);
  }

  pickWeekday(weekday: number): void {
    if (!this.locked()) this.weekday.set(weekday);
  }

  next(): void {
    this.go('confirm');
  }

  back(): void {
    this.go('choose');
  }

  confirm(): void {
    // Sem saber se o pedido anterior ligou, um segundo poderia mudar o que já vale: só conferir.
    if (this.step() !== 'confirm' || this.locked() || this.trouble()?.kind === 'unknown') return;
    this.start();
    const same = this.since();
    const body = {
      frequency: this.frequency(),
      manualCapCents: this.settings().manualCapCents,
      ...schedulePayload(this.frequency(), this.day(), this.weekday()),
    };
    this.service
      .update(body, ownedErrors())
      .pipe(timeout(TURN_ON_TIMEOUT_MS), takeUntilDestroyed(this.life))
      .subscribe({
        next: (saved) => this.read(saved, same),
        error: (err: unknown) => this.failed(err, same),
      });
  }

  /** Só lê a situação: não manda o pedido de novo. */
  checkAgain(): void {
    if (this.locked() || this.trouble()?.kind !== 'unknown') return;
    this.start();
    this.reread(this.since(), null);
  }

  private go(step: 'choose' | 'confirm'): void {
    if (this.locked()) return;
    if (this.trouble()?.kind !== 'unknown') this.trouble.set(null);
    this.step.set(step);
  }

  private start(): void {
    this.trouble.set(null);
    this.phase.set('busy');
  }

  private failed(err: unknown, same: SameSession): void {
    if (!same()) return;
    if (isAnswerLost(err)) {
      this.apiErrors.claim(err);
      this.reread(same, null);
      return;
    }
    const text = this.apiErrors.messageFor(err, 'O servidor não aceitou ligar a busca.');
    this.reread(same, { kind: 'refused', text });
  }

  /** `refusal`: o servidor já disse não, e a releitura só atualiza a página atrás. */
  private reread(same: SameSession, refusal: TurnOnTrouble | null): void {
    this.service
      .get()
      .pipe(timeout(TURN_ON_TIMEOUT_MS), takeUntilDestroyed(this.life))
      .subscribe({
        next: (now) => this.read(now, same, refusal),
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          if (same()) this.stop(refusal ?? { kind: 'unknown', text: UNKNOWN_TEXT });
        },
      });
  }

  private read(now: FineLookupSettings, same: SameSession, refusal: TurnOnTrouble | null = null): void {
    if (!same()) return;
    if (now.effectiveFrequency !== 'NONE') {
      this.phase.set('done');
      this.events.answered(now);
      return;
    }
    this.events.refreshed(now);
    this.stop(refusal ?? { kind: 'off', text: OFF_TEXT });
  }

  private stop(trouble: TurnOnTrouble): void {
    this.trouble.set(trouble);
    this.phase.set('idle');
  }
}

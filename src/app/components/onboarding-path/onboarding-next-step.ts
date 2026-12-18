import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { RouterLink } from '@angular/router';

import { StatusChip } from '../core/status-chip/status-chip';
import { injectAchievementsEnabled } from '../../services/achievements-gate';
import { AchievementsService } from '../../services/achievements.service';
import { OPEN_CHECKLIST_STATE_KEY } from '../achievements/checklist-sheet.store';
import {
  OnboardingPathService,
  OnboardingPathStatus,
  OnboardingPathVehicle,
} from '../../services/onboarding-path.service';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { OnboardingPathBar } from './onboarding-path-bar';
import {
  ONBOARDING_NEXT_STATE_KEY,
  onboardingStepLabel,
  onboardingStepText,
} from './onboarding-path';

export type OnboardingSaved = 'vehicle' | 'driver' | 'rental';

type NextView =
  | {
      readonly kind: 'driver' | 'rental';
      readonly step: 3 | 4;
      readonly title: string;
      readonly description: string | null;
      readonly cta: string;
      readonly link: string;
      readonly query: Record<string, string> | null;
    }
  | { readonly kind: 'done' };

let nextId = 0;

/**
 * Cartão "Próximo passo" que abre no detalhe depois de salvar (pranchas `OnbUnProxCarro`,
 * `OnbUnProxMotorista` e `OnbUnProxAluguel`, canvas de 07/12).
 *
 * - Carro ou motorista salvo, caminho por terminar: o próximo passo que falta (3, cadastrar o
 *   1º motorista; 4, criar o 1º aluguel).
 * - O 1º aluguel da empresa: o cartão de caminho completo.
 * - Qualquer outro caso (caminho já feito, motorista antes do carro, erro de rede): nada.
 *
 * Só aparece quando a navegação veio da tela de cadastro com `onboardingNextState()`, ou quando a
 * própria tela diz que acabou de salvar (`justSaved`, o "Aluguel criado" do Novo aluguel, que não
 * navega): quem abre o detalhe por outro caminho não vê o cartão e não dispara as três consultas.
 */
@Component({
  selector: 'app-onboarding-next-step',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StatusChip, OnboardingPathBar],
  styleUrls: ['../core/create-card/create-card.css', './onboarding-next-step.css'],
  // Sem cartão, o host some de vez: a margem que a tela põe nele não vira um buraco.
  host: { class: 'block', '[class.hidden]': '!view()' },
  template: `
    @if (view(); as v) {
      @switch (v.kind) {
        @case ('done') {
          <section class="rc-card ob-card" [attr.aria-labelledby]="titleId" data-testid="onboarding-done">
            @if (achievements()) {
              <div class="ob-seal">
                <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="Selo Primeiro aluguel">
                  <polygon points="32.00,3.50 56.68,17.75 56.68,46.25 32.00,60.50 7.32,46.25 7.32,17.75"
                    fill="#2563EB" stroke="#2563EB" stroke-width="4" stroke-linejoin="round" />
                  <polygon points="32.00,9.50 51.49,20.75 51.49,43.25 32.00,54.50 12.51,43.25 12.51,20.75"
                    fill="none" stroke="#FFFFFF" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round" />
                  <g transform="translate(17.60 17.60) scale(1.2)" fill="none" stroke="#FFFFFF" stroke-width="1.9"
                    stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                  </g>
                </svg>
                <div class="ob-seal-tx">
                  <span class="ob-eb">Selo conquistado</span>
                  <h2 class="ob-seal-t" [id]="titleId">Primeiro aluguel</h2>
                  <span class="ob-d">Você completou os 4 passos e chegou ao Nível 2: Locadora ativa.</span>
                </div>
              </div>
            } @else {
              <h2 class="ob-seal-t" [id]="titleId">Você completou os 4 passos.</h2>
            }
            <app-onboarding-path-bar
              variant="card"
              [step]="5"
              leading="Comece por aqui"
              trailing="Caminho completo"
              label="Comece por aqui"
              valueText="Os 4 passos prontos"
            />
            @if (achievements()) {
              <!-- #selos: a seção de selos das Configurações rola até ela mesma (ramo dos selos). -->
              <a class="ob-lnk" routerLink="/configuracoes" fragment="selos" data-testid="onboarding-seals"
                >Ver os selos</a
              >
            }
          </section>
        }
        @default {
          <section class="rc-card ob-next" [attr.aria-labelledby]="titleId" data-testid="onboarding-next">
            <div class="ob-hr">
              <h2 class="ob-ch" [id]="titleId">{{ v.title }}</h2>
              <app-status-chip tone="green">{{ savedChip() }}</app-status-chip>
            </div>
            <div class="rc-cb">
              <app-onboarding-path-bar
                variant="card"
                [step]="v.step"
                leading="Comece por aqui"
                [trailing]="stepLabel(v.step)"
                label="Comece por aqui"
                [valueText]="stepText(v.step)"
              />
              @if (v.description) {
                <p class="ob-d">{{ v.description }}</p>
              }
              <a class="ob-btn" [routerLink]="v.link" [queryParams]="v.query" data-testid="onboarding-cta">{{ v.cta }}</a>
              @if (achievements()) {
                <a class="ob-lnk" routerLink="/dashboard" [state]="openStepsState" data-testid="onboarding-steps-link">Ver os 4 passos</a>
              }
            </div>
          </section>
        }
      }
    }
  `,
})
export class OnboardingNextStep {
  /** O que acabou de ser salvo, e por isso a tela em que o cartão aparece. */
  readonly saved = input.required<OnboardingSaved>();
  /** O carro salvo (detalhe do carro): entra na frase do passo 4. */
  readonly savedVehicle = input<OnboardingPathVehicle | null>(null);
  /** O id do carro salvo: "Criar aluguel" já abre com ele escolhido (`?vehicleId=`). */
  readonly savedVehicleId = input<string | null>(null);
  /** O id do motorista salvo: "Criar aluguel" já abre com ele escolhido (`?driverId=`). */
  readonly savedDriverId = input<string | null>(null);
  /** O nome do motorista salvo (detalhe do motorista): entra na frase do passo 4. */
  readonly savedDriverName = input<string | null>(null);
  /** A tela acabou de salvar sem navegar (o "Aluguel criado" do Novo aluguel). */
  readonly justSaved = input(false);

  protected readonly titleId = `ob-next-${++nextId}`;
  /** "Ver os 4 passos": o Dashboard abre a folha dos passos ao chegar (uma vez só). */
  protected readonly openStepsState = { [OPEN_CHECKLIST_STATE_KEY]: true };
  protected readonly stepLabel = onboardingStepLabel;
  protected readonly stepText = onboardingStepText;

  private readonly location = inject(Location);
  /**
   * Veio da tela de cadastro? Lido UMA vez e apagado do `history.state` logo depois: o cartão
   * some quando a pessoa sai da tela e não volta no Voltar nem na recarga (canvas, 07/12).
   */
  private readonly armedByState = isArmed(this.location.getState());
  private readonly armed = computed(() => this.armedByState || this.justSaved());
  private readonly path = inject(OnboardingPathService);

  /**
   * Links "Ver os 4 passos" / "Ver os selos" e o selo do cartão final: a mesma leitura da chave
   * `COMPANY_ACHIEVEMENTS` do checklist e dos selos (desligada também na sessão de suporte).
   */
  protected readonly achievements = injectAchievementsEnabled();

  private readonly status = toSignal(
    toObservable(this.armed).pipe(switchMap((on) => (on ? this.path.status() : of(null)))),
    { initialValue: null },
  );

  private readonly injector = inject(Injector);

  constructor() {
    // Um passo acabou de ser salvo: o checklist do menu ("Passo X de 4") busca de novo. Com a
    // navegação o menu já pediu, e `refresh()` não repete o GET; o "Aluguel criado" não navega.
    effect(() => {
      if (!this.armed() || !this.achievements()) return;
      untracked(() => this.injector.get(AchievementsService).refresh());
    });

    if (!this.armedByState) return;
    afterNextRender(() => {
      const rest: Record<string, unknown> = { ...(this.location.getState() as Record<string, unknown>) };
      delete rest[ONBOARDING_NEXT_STATE_KEY];
      this.location.replaceState(this.location.path(), '', rest);
    });
  }

  protected readonly savedChip = computed(() =>
    this.saved() === 'driver' ? 'Motorista salvo' : 'Carro salvo',
  );

  protected readonly view = computed<NextView | null>(() => {
    const s = this.status();
    if (!s) return null;
    const saved = this.saved();
    if (saved === 'rental') return s.rentals === 1 ? { kind: 'done' } : null;
    // Motorista antes do carro: o canvas não tem cartão para isso, e o gate do 1º carro já conduz.
    if (!s.hasVehicle) return null;
    if (!s.hasDriver) {
      return {
        kind: 'driver',
        step: 3,
        title: 'Próximo: cadastrar o 1º motorista',
        description: 'Com o motorista cadastrado, você já cria o aluguel.',
        cta: 'Cadastrar motorista',
        link: '/motoristas/novo',
        // `?ativacao=1`: the compact 1st-driver form (prancha OnbMotorista, 15/12).
        query: { ativacao: '1' },
      };
    }
    if (s.rentals > 0) return null;
    const vehicleId = saved === 'vehicle' ? this.savedVehicleId() : s.firstVehicleId;
    const driverId = saved === 'driver' ? this.savedDriverId() : s.firstDriverId;
    const query: Record<string, string> = {};
    if (vehicleId) query['vehicleId'] = vehicleId;
    if (driverId) query['driverId'] = driverId;
    return {
      kind: 'rental',
      step: 4,
      title: 'Próximo: criar o 1º aluguel',
      description: this.rentalSentence(s, saved),
      cta: 'Criar aluguel',
      link: '/alugueis/novo',
      // `?ativacao=1`: the short 1st-rental mode (prancha OnbAluguelCurto, 15/12).
      query: { ...query, ativacao: '1' },
    };
  });

  /** "João Pereira e o Fiat Mobi ABC-1D23 já estão cadastrados." Sem um dos dois, sem frase. */
  private rentalSentence(s: OnboardingPathStatus, saved: OnboardingSaved): string | null {
    const driver = saved === 'driver' ? this.savedDriverName() : s.firstDriverName;
    const vehicle = saved === 'vehicle' ? this.savedVehicle() : s.firstVehicle;
    const name = formatPersonName(driver);
    if (!name || !vehicle) return null;
    const car = [formatVehicleLabel(vehicle.brand, vehicle.model), formatPlate(vehicle.plate, { empty: '' })]
      .filter((part) => part.length > 0)
      .join(' ');
    if (!car) return null;
    return `${name} e o ${car} já estão cadastrados.`;
  }
}

function isArmed(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Record<string, unknown>)[ONBOARDING_NEXT_STATE_KEY] === true
  );
}

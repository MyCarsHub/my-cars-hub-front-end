import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';

import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { Button } from '../../components/core/button/button';
import { createProgress } from '../../components/core/step-progress/progress';
import { StepProgress } from '../../components/core/step-progress/step-progress';
import { TrackStep } from '../../components/core/track-step/track-step';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { Icon } from '../../components/core/icon/icon';
import { formatBrl } from '../../utils/add-company-copy';
import type { AddCompany } from './add-company';

const CHOICES = [
  {
    value: 'SELF',
    title: 'Outra locadora minha',
    sub: 'Outra empresa, com outro nome.',
    facts: [['Dono', 'Você'], ['Quem paga', 'Você']],
  },
  {
    value: 'THIRD_PARTY',
    title: 'Locadora de terceiro',
    sub: 'De outra pessoa, e eu administro.',
    facts: [['Dono', 'Quem você convidar'], ['Quem paga', 'O dono ou você'], ['Você fica', 'Gerenciador']],
  },
] as const;

const PAYERS = [
  { value: 'OWNER', title: 'O dono paga', sub: 'Com cartão, quando aceitar o convite. A nota fiscal sai no nome da locadora.' },
  { value: 'ME', title: 'Eu pago', sub: 'Com cartão, agora. A nota fiscal sai no seu nome.' },
] as const;

const OPTION =
  'press flex cursor-pointer items-start gap-3 rounded-card p-card has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-400 ';

/**
 * "Adicionar locadora" no visual novo (canvas "AdicionarLocadora"): tudo numa página, com o recibo
 * branco ao lado e o botão no polegar. Só desenha: os dados, a validação e o envio são os da
 * página (`vm`), com as mesmas chamadas do caminho em passos.
 */
@Component({
  selector: 'app-add-company-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, AlertBanner, Button, FieldControl, FormField, Icon, StepProgress, TrackStep],
  host: { class: 'block min-h-full bg-canvas text-fg' },
  template: `
    @let v = vm();
    <div class="flex items-center justify-between gap-4 px-5 pt-[env(safe-area-inset-top)] md:px-8 lg:px-14">
      <img src="svg/logo-my-cars-hub.svg" alt="MyCarsHub" class="h-6 w-auto my-4" />
      @if (v.phase() === 'steps') {
        <button type="button" data-add-company-cancel [disabled]="v.busy()" (click)="v.cancel()"
          class="press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-sm font-medium">
          Cancelar
        </button>
      }
    </div>

    @if (v.phase() === 'invite-sent') {
      <main class="mx-auto max-w-xl space-y-stack px-4 pb-8 md:px-8" data-testid="add-company-invite-sent">
        <header class="rounded-card bg-brand-blue p-card text-on-brand-blue sm:p-6" role="status">
          <h1 class="text-head font-medium">Esperando o dono aceitar</h1>
          <p class="mt-2 text-base">A {{ v.invite().companyName }} abre quando ele aceitar e pagar o 1º mês.</p>
        </header>
        <ol class="rounded-card bg-surface p-card sm:p-6">
          <li appTrackStep state="done"><b class="font-medium">Convite enviado</b><span class="block text-sm text-fg-muted wrap-break-word">{{ v.invite().email }}</span></li>
          <li appTrackStep state="current" [number]="2"><b class="font-medium">Dono aceita</b><span class="block text-sm text-fg-muted">Ele abre o link do e-mail</span></li>
          <li appTrackStep state="todo" [number]="3"><b class="font-medium">Paga o 1º mês</b><span class="block text-sm text-fg-muted">{{ v.monthly() || 'Com cartão' }}</span></li>
          <li appTrackStep state="todo" [number]="4" last><b class="font-medium">Locadora aberta</b><span class="block text-sm text-fg-muted">Você fica como Gerenciador</span></li>
        </ol>
        @if (v.error(); as message) {
          <app-alert-banner variant="error" [message]="message" />
        }
        <button appButton type="button" full data-testid="ac-go-created" [disabled]="v.busy()" (click)="v.goToCreated()">
          Ir para a {{ v.invite().companyName }}
        </button>
        <button appButton="neutral" type="button" full data-testid="ac-back-previous" [disabled]="v.busy()" (click)="v.backToPrevious()">
          Voltar para a {{ v.previousCompanyName }}
        </button>
      </main>
    } @else {
      <main class="px-4 pb-6 md:px-8 lg:px-14 lg:pb-14">
        <header class="mb-6 px-1">
          <h1 class="text-head font-medium">Adicionar locadora</h1>
          <p class="mt-2 max-w-xl text-base text-fg-muted">
            Você continua com a {{ v.previousCompanyName }} e troca de uma para a outra quando quiser.
          </p>
        </header>
        <app-step-progress label="Progresso da nova locadora" [progress]="progress()" />

        <div class="mt-7 grid gap-9 lg:mt-12 lg:gap-14">
          <section>
            <h2 class="mb-4 text-xl font-medium" id="acb-owner">Que locadora é esta?</h2>
            <div class="grid gap-3 md:grid-cols-2" role="radiogroup" aria-labelledby="acb-owner">
              @for (choice of choices; track choice.value) {
                <label [class]="option(v.ownership() === choice.value)">
                  <input type="radio" name="acb-ownership" class="sr-only" [value]="choice.value"
                    [checked]="v.ownership() === choice.value" (change)="v.chooseOwnership(choice.value)" />
                  <span class="min-w-0 flex-1">
                    <b class="block text-lg font-medium">{{ choice.title }}</b>
                    <span class="block text-sm opacity-80">{{ choice.sub }}</span>
                    <span class="mt-3 block space-y-1 text-sm">
                      @for (fact of choice.facts; track fact[0]) {
                        <span class="flex justify-between gap-3"><span class="opacity-70">{{ fact[0] }}</span><span class="text-right">{{ fact[1] }}</span></span>
                      }
                    </span>
                  </span>
                  @if (v.ownership() === choice.value) {
                    <app-icon name="check" [size]="20" />
                  }
                </label>
              }
            </div>
          </section>

          <form [formGroup]="v.form" (ngSubmit)="submit()" novalidate class="contents">
            @if (v.thirdParty()) {
              <section>
                <h2 class="text-xl font-medium">Quem é o dono?</h2>
                <p class="mb-4 text-sm text-fg-muted">Ele recebe um convite. Ao aceitar, vira o dono e você fica como gerenciador.</p>
                <div class="rounded-card bg-surface p-5 lg:p-7">
                  <app-form-field label="E-mail do dono" controlId="ac-owner-email" [required]="true" [control]="v.form.controls.ownerEmail" [messages]="v.m.email">
                    <input appFieldControl formControlName="ownerEmail" type="email" inputmode="email" autocomplete="off" maxlength="180" [class]="v.inputClass" />
                  </app-form-field>
                </div>
              </section>
              <section>
                <h2 class="mb-4 text-xl font-medium" id="acb-payer">Quem paga a assinatura?</h2>
                <div class="grid gap-3 md:grid-cols-2" role="radiogroup" aria-labelledby="acb-payer">
                  @for (p of payers; track p.value) {
                    <label [class]="option(v.payer() === p.value)">
                      <input type="radio" name="acb-payer" class="sr-only" [value]="p.value" [checked]="v.payer() === p.value"
                        (change)="v.choosePayer(p.value)" />
                      <span class="min-w-0 flex-1">
                        <b class="block text-lg font-medium">{{ p.title }}</b>
                        <span class="block text-sm opacity-80">{{ p.sub }}</span>
                      </span>
                      @if (v.payer() === p.value) {
                        <app-icon name="check" [size]="20" />
                      }
                    </label>
                  }
                </div>
              </section>
            }

            <section>
              <h2 class="text-xl font-medium" id="acb-plan">Plano</h2>
              <p class="mb-4 text-sm text-fg-muted" data-testid="ac-no-trial">
                Sem teste grátis: a locadora abre no 1º pagamento, já com 10% de desconto.
              </p>
              @if (v.pricingLoading()) {
                <p class="text-sm text-fg-subtle" role="status">Carregando planos…</p>
              } @else if (v.pricingError(); as message) {
                <app-alert-banner variant="error" [message]="message" />
                <button appButton="neutral" type="button" class="mt-3" (click)="v.loadPricing()">Tentar de novo</button>
              } @else {
                <div class="grid gap-3 md:grid-cols-3" role="radiogroup" aria-labelledby="acb-plan" data-testid="ac-plans">
                  @for (plan of v.planCards(); track plan.code) {
                    <label [class]="option(v.planCode() === plan.code)">
                      <input type="radio" name="acb-plan" class="sr-only" [value]="plan.code" [checked]="v.planCode() === plan.code"
                        (change)="v.choosePlan(plan.code)" />
                      <span class="min-w-0 flex-1">
                        <b class="block text-lg font-medium">{{ plan.name }}</b>
                        @if (plan.cap) {
                          <span class="block text-sm opacity-80">{{ plan.cap }}</span>
                        }
                        <span class="mt-2 block text-lg tabular-nums">{{ plan.price }}</span>
                        <span class="block text-xs opacity-70">{{ plan.was }}</span>
                      </span>
                    </label>
                  }
                </div>
              }
            </section>

            <div class="grid items-start gap-9 lg:grid-cols-[minmax(0,1fr)_23.75rem] lg:gap-6">
              <section>
                <h2 class="text-xl font-medium">Dados da locadora</h2>
                <p class="mb-4 text-sm text-fg-muted">Vão no cadastro e no contrato.</p>
                <div class="grid grid-cols-2 gap-4 rounded-card bg-surface p-5 lg:grid-cols-6 lg:p-7">
                  <app-form-field class="col-span-2 min-w-0 lg:col-span-6" label="Nome da empresa" controlId="ac-name" [required]="true" [control]="v.form.controls.name" [messages]="v.m.name">
                    <input appFieldControl formControlName="name" type="text" autocomplete="organization" maxlength="200" [class]="v.inputClass" />
                  </app-form-field>
                  <label class="col-span-2 flex min-h-12 items-center justify-between gap-4 lg:col-span-6">
                    <span>A locadora possui CNPJ</span>
                    <input type="checkbox" formControlName="hasCnpj" class="size-6 shrink-0 accent-primary-500" />
                  </label>
                  @if (v.hasCnpj()) {
                    <app-form-field class="col-span-2 min-w-0 lg:col-span-4" label="CNPJ" controlId="ac-cnpj" [required]="true" [control]="v.form.controls.cnpj" [messages]="v.m.cnpj">
                      <input appFieldControl formControlName="cnpj" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="18"
                        (input)="v.onCnpjInput($event)" [class]="v.inputClass + ' uppercase'" />
                    </app-form-field>
                  } @else if (v.needsOwnerCpf()) {
                    <app-form-field class="col-span-2 min-w-0 lg:col-span-4" label="CPF do dono" controlId="ac-owner-cpf" [required]="true" [control]="v.form.controls.ownerCpf"
                      [messages]="v.m.cpf" hint="Sem CNPJ, a locadora fica no CPF do dono.">
                      <input appFieldControl formControlName="ownerCpf" type="text" inputmode="numeric" autocomplete="off" maxlength="14"
                        (input)="v.onCpfInput($event)" [class]="v.inputClass" />
                    </app-form-field>
                  }
                  <app-form-field class="col-span-2 min-w-0" label="CEP" controlId="ac-cep" [required]="true" [hint]="v.cepHint()" [control]="v.form.controls.cep" [messages]="v.m.cep">
                    <input appFieldControl formControlName="cep" type="text" inputmode="numeric" autocomplete="postal-code" maxlength="9"
                      (input)="v.onCepInput($event)" [class]="v.inputClass" />
                  </app-form-field>
                  <app-form-field class="col-span-2 min-w-0 lg:col-span-4" label="Rua" controlId="ac-street" [required]="true" [control]="v.form.controls.street" [messages]="v.m.required">
                    <input appFieldControl formControlName="street" type="text" autocomplete="address-line1" maxlength="180" [class]="v.inputClass" />
                  </app-form-field>
                  <app-form-field class="min-w-0" label="Número" controlId="ac-number" [required]="true" [control]="v.form.controls.number" [messages]="v.m.required">
                    <input appFieldControl formControlName="number" type="text" autocomplete="address-line2" maxlength="20" [class]="v.inputClass" />
                  </app-form-field>
                  <app-form-field class="min-w-0" label="Complemento" controlId="ac-complement" [control]="v.form.controls.complement">
                    <input appFieldControl formControlName="complement" type="text" maxlength="120" [class]="v.inputClass" />
                  </app-form-field>
                  <app-form-field class="col-span-2 min-w-0" label="Bairro" controlId="ac-district" [control]="v.form.controls.district">
                    <input appFieldControl formControlName="district" type="text" maxlength="120" [class]="v.inputClass" />
                  </app-form-field>
                  <app-form-field class="min-w-0 lg:col-span-3" label="Cidade" controlId="ac-city" [required]="true" [control]="v.form.controls.city" [messages]="v.m.required">
                    <input appFieldControl formControlName="city" type="text" autocomplete="address-level2" maxlength="120" [class]="v.inputClass" />
                  </app-form-field>
                  <app-form-field class="min-w-0" label="UF" controlId="ac-uf" [required]="true" [control]="v.form.controls.uf" [messages]="v.m.uf">
                    <input appFieldControl formControlName="uf" type="text" autocomplete="address-level1" maxlength="2" [class]="v.inputClass + ' uppercase'" />
                  </app-form-field>
                </div>
              </section>

              <div class="min-w-0 lg:sticky lg:top-6">
                <section class="theme-paper rounded-card bg-surface p-6 text-fg" data-testid="ac-summary">
                  <p class="text-sm text-fg-muted">Hoje</p>
                  <p class="text-figure font-medium tabular-nums">{{ today() }}</p>
                  @if (receipt(); as s) {
                    <p class="text-sm text-fg-muted">{{ s.later }}</p>
                    <dl class="mt-4 space-y-3 text-sm">
                      <div class="flex justify-between gap-4"><dt class="text-fg-muted">Locadora</dt><dd class="min-w-0 text-right wrap-break-word">{{ s.company || 'Sem nome ainda' }}</dd></div>
                      <div class="flex justify-between gap-4"><dt class="text-fg-muted">Plano</dt><dd class="text-right">{{ s.plan }}</dd></div>
                      <div class="flex justify-between gap-4"><dt class="text-fg-muted">Nota fiscal</dt><dd class="min-w-0 text-right">{{ s.invoice }}</dd></div>
                    </dl>
                  }
                  @if (v.choiceError()) {
                    <p role="alert" class="mt-3 text-sm text-rose-700">Falta escolher uma opção acima.</p>
                  }
                  @if (v.error(); as message) {
                    <app-alert-banner class="mt-4 hidden lg:block" variant="error" [message]="message" />
                  }
                  <button appButton type="submit" full class="mt-6 hidden! lg:inline-flex!" [disabled]="v.busy()">{{ action() }}</button>
                  <p class="mt-4 text-sm text-fg-muted">{{ ownerPays() ? 'O dono informa o cartão' : 'O cartão é informado' }} na página segura da Stripe.</p>
                </section>
              </div>
            </div>

            <div class="sticky bottom-0 z-20 -mx-4 bg-canvas px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:-mx-8 md:px-8 lg:hidden">
              @if (v.choiceError()) {
                <p role="alert" class="mb-2 text-sm text-rose-700 dark:text-rose-300">Falta escolher uma opção.</p>
              }
              @if (v.error(); as message) {
                <app-alert-banner class="mb-2 block" variant="error" [message]="message" />
              }
              <button appButton type="submit" full data-testid="ac-next" [disabled]="v.busy()">{{ action() }}</button>
            </div>
          </form>
        </div>
      </main>
    }
  `,
})
export class AddCompanyBoard {
  readonly vm = input.required<AddCompany>();

  protected readonly choices = CHOICES;
  protected readonly payers = PAYERS;

  /** Três blocos do caminho: a escolha, o plano (com quem paga) e os dados. */
  protected readonly progress = computed(() => {
    const v = this.vm();
    const values = v.values();
    const chosen = v.ownership() !== null && (!v.thirdParty() || (!!values.ownerEmail && !!v.payer()));
    const data = [values.name, values.cep, values.street, values.number, values.city, values.uf].every(Boolean);
    return createProgress([chosen, v.planCode() !== null, data]);
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly injector = inject(Injector);

  protected readonly ownerPays = computed(() => this.vm().thirdParty() && this.vm().payer() === 'OWNER');

  /** O resumo da página, ajustado quando quem paga é o dono: você não é cobrado nem leva a nota. */
  protected readonly receipt = computed(() => {
    const v = this.vm();
    const summary = v.summary();
    if (!summary || !this.ownerPays()) return summary;
    return {
      ...summary,
      // "Depois, R$ x/mês (N% de desconto…)" sem o "Depois": o valor e o desconto são os da página.
      later: `O dono paga ${summary.later.replace('Depois, ', '')}`,
      invoice: 'No nome da locadora.',
    };
  });

  protected readonly today = computed(() => {
    if (this.ownerPays() && this.vm().planCode()) return formatBrl(0);
    const code = this.vm().planCode();
    return this.vm().planCards().find((p) => p.code === code)?.price ?? 'Escolha o plano';
  });

  protected readonly action = computed(() => {
    const v = this.vm();
    if (v.busy()) return 'Aguarde…';
    return v.thirdParty() && v.payer() === 'OWNER' ? 'Enviar convite' : 'Pagar com cartão';
  });

  /** Envia pela página e leva o primeiro campo recusado para o meio da tela, acima da barra. */
  protected submit(): void {
    this.vm().submitAll();
    // As classes de recusado só chegam ao DOM no próximo desenho.
    afterNextRender(
      () => {
        const invalid = this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid.ng-touched[id]');
        invalid?.focus();
        invalid?.scrollIntoView?.({ block: 'center' });
      },
      { injector: this.injector },
    );
  }

  protected option(on: boolean): string {
    return OPTION + (on ? 'bg-white text-black dark:bg-white dark:text-black' : 'bg-surface text-fg');
  }
}

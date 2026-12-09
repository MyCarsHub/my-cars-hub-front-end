import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import type { AdminPartner } from '../../../types/admin-partner.types';
import { AdminPartnersService, type PartnerCandidate } from './admin-partners.service';
import { PartnerPlanRadios } from './partner-plan-radios';
import {
  type PartnerPlanOption,
  PARTNER_CODE_MAX,
  candidateLine,
  normalizePartnerCode,
  partnerCodeError,
  partnerPlanOptions,
  paysByCard,
  previewLinkLabel,
  suggestPartnerCode,
} from './partner-copy';

/** Espera depois da última tecla antes de buscar (a mesma da folha de cupom). */
export const PARTNER_SEARCH_DEBOUNCE_MS = 350;
const MIN_SEARCH_LENGTH = 2;

const FIELD =
  'w-full min-h-12 rounded-xl border border-edge-field bg-surface px-3 text-base text-fg ' +
  'focus:outline-none focus:ring-2 focus:ring-primary-400';

/**
 * "Tornar parceiro" (canvas Parceiros 3 e 4): busca a empresa, escolhe qualquer plano e o código do
 * link, que vem do nome e dá para mudar. Grátis, sem cartão. Folha de baixo no celular, diálogo no
 * computador (`app-bottom-sheet`).
 *
 * Quem já paga um plano vê o aviso de que a cobrança no cartão para no fim do período pago, sem
 * reembolso; a data exata vem na resposta (`pendingStartAt`) e a página a mostra depois.
 */
@Component({
  selector: 'app-make-partner-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner, PartnerPlanRadios],
  template: `
    <app-bottom-sheet #sheet title="Tornar parceiro" [busy]="saving()" (closed)="closed.emit()">
      <form
        id="make-partner-form"
        class="flex flex-col gap-5"
        data-testid="make-partner-sheet"
        novalidate
        (submit)="$event.preventDefault(); submit()"
      >
        <p class="m-0 text-base text-fg-subtle">
          A empresa usa o plano de graça e ganha um link próprio para indicar locadoras.
        </p>

        <!-- Empresa -->
        @if (selected(); as company) {
          <div class="flex flex-col gap-1.5">
            <span class="text-sm text-fg-muted">Empresa</span>
            <div class="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-surface-sunken px-3 py-2" data-testid="partner-company-selected">
              <span class="min-w-0">
                <b class="block text-base font-semibold text-fg break-words">{{ company.name }}</b>
                <small class="block text-xs text-fg-subtle">{{ selectedLine() }}</small>
              </span>
              <button
                type="button"
                data-testid="partner-company-change"
                class="press min-h-11 shrink-0 rounded-lg px-2 text-sm font-semibold text-primary-700 dark:text-primary-300
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                [disabled]="saving()"
                (click)="changeCompany()"
              >Trocar</button>
            </div>
          </div>
        } @else {
          <div class="flex flex-col gap-1.5">
            <label for="mp-search" class="text-sm text-fg-muted">Empresa</label>
            <input
              id="mp-search"
              type="search"
              inputmode="search"
              autocomplete="off"
              placeholder="Nome, CPF ou CNPJ"
              data-testid="partner-company-search"
              [class]="field"
              [value]="query()"
              (input)="onQuery($any($event.target).value)"
            />
            @if (searchError(); as err) {
              <app-alert-banner variant="error" [message]="err" />
            }
            @if (results().length > 0) {
              <ul class="flex flex-col" aria-label="Empresas encontradas">
                @for (company of results(); track company.id) {
                  <li>
                    <button
                      type="button"
                      data-testid="partner-company-option"
                      class="press w-full min-h-12 rounded-xl px-3 py-2 text-left hover:bg-canvas
                             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                      (click)="selectCompany(company)"
                    >
                      <span class="block text-base text-fg break-words">{{ company.name }}</span>
                      <span class="block text-xs text-fg-subtle">{{ lineFor(company) }}</span>
                    </button>
                  </li>
                }
              </ul>
            } @else if (searched() && !searching()) {
              <p class="m-0 text-xs text-fg-subtle" data-testid="partner-company-empty">Nenhuma empresa com esse nome.</p>
            }
          </div>
        }

        @if (cardWarning(); as warn) {
          <app-alert-banner variant="warning" [message]="warn" data-testid="partner-card-warning" />
        }

        <!-- Plano -->
        @if (plansError(); as err) {
          <app-alert-banner variant="error" [message]="err" />
        } @else {
          <app-partner-plan-radios
            [options]="options()"
            [value]="planCode()"
            [disabled]="saving()"
            (valueChange)="planCode.set($event)"
          />
        }

        <!-- Código do link -->
        <div class="flex flex-col gap-1.5">
          <label for="mp-code" class="text-sm text-fg-muted">Código do link</label>
          <input
            id="mp-code"
            type="text"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            data-testid="partner-code"
            [class]="field + ' font-mono font-semibold tracking-wide' + (showCodeError() ? ' border-rose-500!' : '')"
            [maxLength]="codeMax"
            [value]="code()"
            [attr.aria-invalid]="showCodeError() ? true : null"
            aria-describedby="mp-code-hint"
            (input)="onCode($event)"
          />
          <span id="mp-code-hint" class="text-xs" [class]="showCodeError() ? 'text-rose-700 dark:text-rose-300' : 'text-fg-subtle'" data-testid="partner-code-hint">
            @if (showCodeError()) {
              {{ codeError() }}
            } @else {
              {{ linkPreview() }} · veio do nome, dá para mudar. Letras, números, _ ou -.
            }
          </span>
        </div>

        <p class="m-0 flex items-start gap-2 text-sm text-fg-soft">
          <svg class="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <span>Grátis, sem cartão. Nada é cobrado enquanto ela for parceira.</span>
        </p>

        @if (error(); as err) {
          <app-alert-banner variant="error" [message]="err" />
        }
      </form>

      <div sheetFooter class="flex flex-col gap-2 lg:flex-row-reverse lg:justify-start lg:gap-3">
        <button
          type="submit"
          form="make-partner-form"
          data-testid="partner-create-submit"
          class="press w-full lg:w-auto min-h-12 px-5 rounded-full bg-primary-500 text-base font-semibold text-white
                 hover:bg-primary-600 transition-colors disabled:opacity-60
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="!canSubmit()"
        >{{ saving() ? 'Salvando…' : 'Tornar parceiro' }}</button>
        <button
          type="button"
          data-testid="partner-create-cancel"
          class="press w-full lg:w-auto min-h-12 px-5 rounded-full border border-edge-field text-base font-semibold text-fg
                 hover:bg-canvas transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [disabled]="saving()"
          (click)="sheet.requestClose()"
        >Cancelar</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class MakePartnerSheet implements OnInit {
  private readonly service = inject(AdminPartnersService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sheet = viewChild.required<BottomSheet>('sheet');

  readonly closed = output<void>();
  readonly created = output<AdminPartner>();

  protected readonly field = FIELD;
  protected readonly codeMax = PARTNER_CODE_MAX;

  protected readonly query = signal('');
  protected readonly results = signal<PartnerCandidate[]>([]);
  protected readonly searching = signal(false);
  protected readonly searched = signal(false);
  protected readonly searchError = signal<string | null>(null);
  protected readonly selected = signal<PartnerCandidate | null>(null);

  protected readonly options = signal<PartnerPlanOption[]>([]);
  protected readonly plansError = signal<string | null>(null);
  protected readonly planCode = signal('');

  protected readonly code = signal('');
  /** O admin mexeu no código: trocar de empresa não reescreve mais o que ele digitou. */
  private readonly codeTouched = signal(false);

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly queries = new Subject<string>();

  protected readonly codeError = computed(() => partnerCodeError(this.code()));
  protected readonly showCodeError = computed(() => this.codeTouched() && this.codeError() !== null);
  protected readonly linkPreview = computed(() => previewLinkLabel(this.code()));
  protected readonly selectedLine = computed(() => {
    const c = this.selected();
    return c ? candidateLine(c) : '';
  });

  protected readonly cardWarning = computed(() => {
    const c = this.selected();
    if (!c || !paysByCard(c)) return null;
    return (
      `${c.name} já paga um plano. Se for no cartão, a cobrança para no fim do período pago; ` +
      'até lá ela segue no que pagou e, dali em diante, fica no plano parceiro, sem reembolso.'
    );
  });

  protected readonly canSubmit = computed(
    () =>
      this.selected() !== null &&
      this.planCode() !== '' &&
      this.codeError() === null &&
      !this.saving(),
  );

  constructor() {
    this.queries
      .pipe(
        map((term) => term.trim()),
        debounceTime(PARTNER_SEARCH_DEBOUNCE_MS),
        distinctUntilChanged(),
        switchMap((term) => {
          this.searchError.set(null);
          if (term.length < MIN_SEARCH_LENGTH) {
            this.searched.set(false);
            return of<PartnerCandidate[]>([]);
          }
          this.searching.set(true);
          return this.service.searchCompanies(term).pipe(
            catchError((err: unknown) => {
              this.searchError.set(this.apiErrors.messageFor(err, 'Não foi possível buscar as empresas.'));
              return of<PartnerCandidate[]>([]);
            }),
            map((list) => {
              this.searched.set(true);
              return list;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((list) => {
        this.searching.set(false);
        this.results.set(list);
      });
  }

  ngOnInit(): void {
    this.service
      .plans()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plans) => {
          const options = partnerPlanOptions(plans);
          this.options.set(options);
          if (!this.planCode() && options.length > 0) this.planCode.set(options[0].code);
        },
        error: (err: unknown) =>
          this.plansError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os planos.')),
      });
  }

  protected lineFor(company: PartnerCandidate): string {
    return candidateLine(company);
  }

  protected onQuery(value: string): void {
    this.query.set(value ?? '');
    this.queries.next(value ?? '');
  }

  protected selectCompany(company: PartnerCandidate): void {
    this.selected.set(company);
    this.results.set([]);
    this.error.set(null);
    if (!this.codeTouched() || !this.code()) this.code.set(suggestPartnerCode(company.name));
  }

  protected changeCompany(): void {
    this.selected.set(null);
    this.query.set('');
    this.searched.set(false);
    this.queries.next('');
  }

  protected onCode(event: Event): void {
    const input = event.target as HTMLInputElement;
    const next = normalizePartnerCode(input.value);
    // O campo mostra o que vale: minúsculas viram maiúsculas, o resto sai na hora.
    if (input.value !== next) input.value = next;
    this.code.set(next);
    this.codeTouched.set(true);
  }

  protected submit(): void {
    this.codeTouched.set(true);
    const company = this.selected();
    if (!this.canSubmit() || !company) return;
    this.saving.set(true);
    this.error.set(null);
    this.service
      .create({ companyId: company.id, planCode: this.planCode(), code: this.code() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (partner) => {
          this.saving.set(false);
          this.created.emit(partner);
          this.sheet().requestClose(true);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível tornar parceiro.'));
        },
      });
  }
}

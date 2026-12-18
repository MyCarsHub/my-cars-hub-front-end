import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, tap, catchError, finalize, throwError, timeout, map, of } from 'rxjs';
import {
  DriverOnboardingPayload,
  OnboardingData,
  OnboardingState,
  OnboardingStepPayload,
} from './onboarding.types';
import { SessionService } from '../../services/session.service';
import { AcquisitionSourceService } from '../../services/acquisition-source.service';
import { ConversionEventsService } from '../../services/conversion-events.service';
import { ApiErrorService } from '../../services/api-error.service';
import { environment } from '../../../environments/environment';
import { normalizeDocument } from '../../utils/document-mask';

export interface OnboardingFinishResponse {
  message: string;
  token: string;
  companyId: string;
  companyName: string;
  role: string;
}

/** `POST /onboarding/cnpj-availability` — `available` is always true on 200. */
export interface CnpjAvailabilityResponse {
  available: boolean;
}

/** `POST /onboarding/cnpj-lookup` — public Receita data via BrasilAPI (FIX-0948). */
export interface CnpjLookupAddress {
  zip: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
}

/** `found: false` covers "unknown CNPJ" AND "lookup failed": either way the form goes on by hand. */
export interface CnpjLookupResponse {
  found: boolean;
  legalName: string | null;
  tradeName: string | null;
  address: CnpjLookupAddress | null;
  status: string | null;
}

const CNPJ_NOT_FOUND: CnpjLookupResponse = {
  found: false,
  legalName: null,
  tradeName: null,
  address: null,
  status: null,
};

const API_BASE = `${environment.apiUrl}/onboarding`;

const INITIAL_STATE: OnboardingState = {
  step: 1,
  // Load-bearing: onboardingGuard fails closed on !isCompleted — do not flip to true here.
  isCompleted: false,
  data: {},
};

function isInitialState(s: OnboardingState): boolean {
  return s.step === 1 && s.isCompleted === false && Object.keys(s.data).length === 0;
}

const MIN_STEP = 1;
const MAX_STEP = 4;

/**
 * Clamp the step returned by the backend into the valid range [1, MAX_STEP].
 * Defensive against legacy backends that may return step=0 (no-record default)
 * or any out-of-range value: without this, @switch (currentStep()) in the
 * container wouldn't match any case and the step body would render blank.
 */
function normalizeState(s: OnboardingState): OnboardingState {
  const raw = Number(s?.step);
  const step = Number.isFinite(raw) ? Math.min(Math.max(Math.trunc(raw) || MIN_STEP, MIN_STEP), MAX_STEP) : MIN_STEP;
  return {
    step,
    isCompleted: !!s?.isCompleted,
    data: s?.data ?? {},
    googleName: typeof s?.googleName === 'string' ? s.googleName : null,
  };
}

@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly http = inject(HttpClient);
  private readonly sessionService = inject(SessionService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly acquisition = inject(AcquisitionSourceService);
  private readonly conversions = inject(ConversionEventsService);

  /** Local cache of backend state — backend is source of truth */
  private readonly _state = signal<OnboardingState>({ ...INITIAL_STATE });
  readonly loading = signal(false);

  /** True while the advisory CNPJ availability check is in flight. */
  readonly checkingCnpj = signal(false);

  /** Canonical CNPJs already confirmed available — keeps the 5/60s bucket intact. */
  private readonly availableCnpjs = new Set<string>();

  /**
   * Load-failure copy for the container banner. Save/finish failures are NOT written here:
   * the container claims those so it can drop backend `fieldErrors` onto the step form.
   */
  readonly loadError = signal<string | null>(null);

  // ── Derived signals ──────────────────────────────────────────────────────
  readonly state = this._state.asReadonly();
  readonly currentStep = computed(() => this._state().step);
  readonly isCompleted = computed(() => this._state().isCompleted);
  readonly formData = computed(() => this._state().data);
  readonly isFirstStep = computed(() => this._state().step === 1);
  readonly isLastStep = computed(() => this._state().step === 4);
  readonly totalSteps = 4;

  // ── API Calls ─────────────────────────────────────────────────────────────

  /**
   * Fetch current onboarding state from backend.
   * Called on init and on every "Back" click.
   */
  loadState(): Observable<OnboardingState> {
    this.loading.set(true);
    this.loadError.set(null);
    return this.http.get<OnboardingState>(API_BASE).pipe(
      tap((state) => {
        if (state) {
          this._state.set(normalizeState(state));
        }
      }),
      catchError((err: HttpErrorResponse) => {
        // Never trap the user on an empty card. On first-load failure fall back
        // to INITIAL_STATE so the page can render step 1. If state was ALREADY
        // populated by a prior successful load, DO NOT overwrite it — a transient
        // 500 on a Back click must not yank the user back to step 1.
        // 404 = fresh user (no onboarding row yet) — expected, silent.
        const current = this._state();
        const preservePopulated = !isInitialState(current);
        // Always claim: a 404 here is the expected "fresh user" case and must not reach
        // the interceptor safety net as a "Registro não encontrado." toast.
        if (err.status === 404) {
          this.apiErrors.claim(err);
        } else {
          this.loadError.set(
            this.apiErrors.messageFor(
              err,
              'Não conseguimos carregar seu progresso — começando do zero. Tente novamente se precisar.',
            ),
          );
        }
        if (preservePopulated) {
          return of(current);
        }
        const initial: OnboardingState = { ...INITIAL_STATE };
        this._state.set(initial);
        return of(initial);
      }),
      finalize(() => this.loading.set(false)),
    );
  }

  /**
   * Save current step data to backend.
   * Sends the FULL data object merged with new step data.
   * Called on every "Next" click.
   */
  saveStep(step: number, stepData: Partial<OnboardingData>): Observable<OnboardingState> {
    this.loading.set(true);
    this.loadError.set(null);

    // Merge new data with existing — never lose previously saved fields
    const fullData: OnboardingData = {
      ...this._state().data,
      ...stepData,
    };

    const payload: OnboardingStepPayload = { step, data: fullData };

    return this.http.post<OnboardingState>(`${API_BASE}/step`, payload).pipe(
      timeout(15000),
      tap((state) => {
        if (!state) {
          this.advanceStep();
          return;
        }

        const normalized = normalizeState(state);
        const currentStepNumber = normalized.step;
        const previousStepNumber = Number(payload.step);

        this._state.set(normalized);

        if (currentStepNumber === previousStepNumber) {
          this.advanceStep();
        }
      }),
      // The container owns the message: it distributes backend `fieldErrors` onto the
      // step form and only banners what is left. Setting it here too showed it twice.
      finalize(() => this.loading.set(false)),
    );
  }

  /**
   * Advisory check that a CNPJ can still be claimed, so the user is told at the document
   * step instead of at "Finalizar" — where the whole transaction aborts.
   *
   * NOT a guarantee: a database trigger is what actually enforces uniqueness at write
   * time, and someone else may claim the document between this call and `/finish`.
   *
   * POST, not GET, on purpose: the document is PII and must never reach a query string,
   * access log, browser history or `Referer`.
   *
   * The endpoint is rate-limited to 5 requests / 60s per IP, so results are memoised per
   * canonical document — re-clicking "Próximo" with an unchanged value costs nothing.
   * Callers must not invoke this while the local mod-11 check is failing.
   */
  checkCnpjAvailability(cnpj: string): Observable<CnpjAvailabilityResponse> {
    // Always a string — canonical form, letters upper-cased, separators stripped.
    const document = normalizeDocument(cnpj);
    if (this.availableCnpjs.has(document)) {
      return of({ available: true });
    }

    this.checkingCnpj.set(true);
    return this.http
      .post<CnpjAvailabilityResponse>(`${API_BASE}/cnpj-availability`, { cnpj: document })
      .pipe(
        timeout(15000),
        tap(() => this.availableCnpjs.add(document)),
        finalize(() => this.checkingCnpj.set(false)),
      );
  }

  /**
   * Prefill of the CNPJ step: legal name and address from the public Receita data.
   * NEVER errors: any failure (400, 429, timeout, network) degrades to `found: false`,
   * so the user simply fills the form by hand. POST for the same PII reason as above.
   */
  lookupCnpj(cnpj: string): Observable<CnpjLookupResponse> {
    return this.http
      .post<CnpjLookupResponse>(`${API_BASE}/cnpj-lookup`, { cnpj: normalizeDocument(cnpj) })
      .pipe(
        timeout(8000),
        map((r) => (r?.found ? r : CNPJ_NOT_FOUND)),
        catchError(() => of(CNPJ_NOT_FOUND)),
      );
  }

  finish(): Observable<OnboardingFinishResponse | null> {
    this.loading.set(true);
    this.loadError.set(null);
    // Rastreio de canal: a origem guardada desde a primeira visita vai junto; sem
    // origem o corpo continua `{}`. O back limpa os valores e nunca recusa por eles.
    const acquisition = this.acquisition.payload();
    const body = acquisition ? { acquisition } : {};
    return this.http.post<OnboardingFinishResponse>(`${API_BASE}/finish`, body).pipe(
      tap((response) => {
        // A empresa ja tem a origem: o navegador nao precisa guardar mais.
        this.acquisition.clear();
        this._state.update((s) => ({ ...s, isCompleted: true }));
        this.sessionService.setOnboardingCompleted(true);
        // Backend agora retorna JWT já com companyId — elimina race com /auth/me.
        if (response?.token) {
          this.sessionService.setToken(response.token);
        }
        if (response?.companyId) {
          this.sessionService.setItem('selectedCompanyId', response.companyId);
          this.sessionService.setItem('selectedCompanyName', response.companyName ?? '');
          this.sessionService.setItem('selectedRole', response.role ?? 'OWNER');
        }
        // Conversao do GA4: so aqui, no 200 que CRIOU a empresa. O 409 abaixo (ja existia) nao conta.
        this.conversions.signUp('company', response?.companyId ?? null);
      }),
      catchError((err: HttpErrorResponse) => {
        const errorText = typeof err.error === 'string' ? err.error : JSON.stringify(err.error || {});
        if (err.status === 409 || errorText.includes('já finalizado')) {
          // Not a failure for the user: swallow it AND claim it so the safety net stays quiet.
          this.apiErrors.claim(err);
          // Empresa ja existia: a origem nao tem mais onde entrar.
          this.acquisition.clear();
          this._state.update((s) => ({ ...s, isCompleted: true }));
          this.sessionService.setOnboardingCompleted(true);
          return of(null);
        }
        return throwError(() => err);
      }),
      finalize(() => this.loading.set(false)),
    );
  }

  /**
   * Motorista independente: cria o espaço pessoal e devolve um token DRIVER nele. Sem o
   * tratamento de 409 do `finish()` da locadora: aqui 409 quer dizer "você já tem conta de
   * motorista" e a tela precisa mostrar.
   */
  finishDriver(payload: DriverOnboardingPayload): Observable<OnboardingFinishResponse> {
    this.loading.set(true);
    this.loadError.set(null);
    const acquisition = this.acquisition.payload();
    const body = acquisition ? { ...payload, acquisition } : payload;
    return this.http.post<OnboardingFinishResponse>(`${API_BASE}/driver/finish`, body).pipe(
      tap((response) => {
        this.acquisition.clear();
        this.sessionService.setOnboardingCompleted(true);
        this.conversions.signUp('driver', response?.companyId ?? null);
      }),
      finalize(() => this.loading.set(false)),
    );
  }

  /** Advance step locally after successful save */
  advanceStep(): void {
    this._state.update((s) => ({
      ...s,
      step: Math.min(s.step + 1, this.totalSteps),
    }));
  }

  /** Decrement step locally after re-sync with backend */
  goBackStep(): void {
    this._state.update((s) => ({
      ...s,
      step: Math.max(s.step - 1, 1),
    }));
  }

}

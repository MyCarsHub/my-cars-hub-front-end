import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, map, of } from 'rxjs';

import { environment } from '../../environments/environment';
import { CompanyAchievements, DriverCompanyBadge } from '../types/achievements.types';
import { OWNED_HTTP_ERRORS } from './http-errors.context';
import { SessionService } from './session.service';

/**
 * Selos, nível e checklist da locadora (`GET /companies/me/achievements`) e o selo que o
 * motorista vê (`GET /driver/company-badge`).
 *
 * Falha é silenciosa por contrato do dono: a tela esconde os blocos e segue como hoje, sem
 * toast (`OWNED_HTTP_ERRORS` tira o feedback genérico; 401 continua com o interceptor).
 *
 * Um estado só para a empresa ativa: o Dashboard e as Configurações chamam `load()` ao abrir,
 * e o selo do menu lê o mesmo sinal, então o nível do menu acompanha o que a tela acabou de
 * buscar. A empresa dona do valor é guardada: trocar de empresa descarta o valor antigo.
 */
@Injectable({ providedIn: 'root' })
export class AchievementsService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly base = environment.apiUrl;

  private readonly state = signal<{ companyId: string | null; data: CompanyAchievements } | null>(
    null,
  );
  private inFlight: Subscription | null = null;
  private readonly _loading = signal(false);
  /** Uma busca em andamento (a tela segura o que depende da resposta, sem piscar). */
  readonly loading = this._loading.asReadonly();
  private inFlightCompany: string | null = null;

  /** O valor da empresa ativa; `null` enquanto não chegou, depois de falhar ou de outra empresa. */
  current(): CompanyAchievements | null {
    const s = this.state();
    return s && s.companyId === this.session.getCompanyIdFromToken() ? s.data : null;
  }

  /** Busca de novo (cada abertura de tela). Falha zera o valor: os blocos somem. */
  load(): void {
    const companyId = this.session.getCompanyIdFromToken();
    this.inFlight?.unsubscribe();
    this.inFlightCompany = companyId;
    this._loading.set(true);
    this.inFlight = this.fetch().subscribe((data) => {
      this.state.set(data ? { companyId, data } : null);
      this._loading.set(false);
    });
  }

  /**
   * Busca de novo, a menos que já haja uma busca desta empresa em andamento: o Dashboard, as
   * Configurações e o menu (a cada navegação, para o "Passo X de 4" não envelhecer) pedem no
   * mesmo instante, e assim sai no máximo um GET por navegação.
   */
  refresh(): void {
    const busy = !!this.inFlight && !this.inFlight.closed;
    if (busy && this.inFlightCompany === this.session.getCompanyIdFromToken()) return;
    this.load();
  }

  /**
   * Busca só se ainda não há valor desta empresa nem busca em andamento (o selo do menu, que
   * monta junto com o Dashboard e não deve repetir o GET dele).
   */
  ensureLoaded(): void {
    if (this.current()) return;
    const busy = !!this.inFlight && !this.inFlight.closed;
    if (busy && this.inFlightCompany === this.session.getCompanyIdFromToken()) return;
    this.load();
  }

  /** Selo da locadora no painel do motorista; `null` quando a chamada falha. */
  driverBadge(): Observable<DriverCompanyBadge | null> {
    return this.http
      .get<DriverCompanyBadge>(`${this.base}/driver/company-badge`, { context: this.context() })
      .pipe(
        map((badge) => (isBadge(badge) ? badge : null)),
        catchError(() => of(null)),
      );
  }

  private fetch(): Observable<CompanyAchievements | null> {
    return this.http
      .get<CompanyAchievements>(`${this.base}/companies/me/achievements`, {
        context: this.context(),
      })
      .pipe(
        // `reminders` ausente (back-end anterior) = nenhum lembrete, não falha.
        map((body) =>
          isAchievements(body)
            ? { ...body, reminders: Array.isArray(body.reminders) ? body.reminders : [] }
            : null,
        ),
        catchError(() => of(null)),
      );
  }

  private context(): HttpContext {
    return new HttpContext().set(OWNED_HTTP_ERRORS, true);
  }
}

/** Corpo com a forma esperada; outra forma = trata como falha (esconde, nunca quebra a tela). */
function isAchievements(body: unknown): body is CompanyAchievements {
  if (!body || typeof body !== 'object') return false;
  const b = body as Partial<CompanyAchievements>;
  return (
    !!b.level &&
    typeof b.level.code === 'string' &&
    isNextLevel(b.level.next) &&
    !!b.checklist &&
    Array.isArray(b.checklist.steps) &&
    Array.isArray(b.seals)
  );
}

/** `next` é `null` (último nível) ou traz código, nome e a lista do que falta. */
function isNextLevel(next: unknown): boolean {
  if (next === null) return true;
  if (!next || typeof next !== 'object') return false;
  const n = next as { code?: unknown; name?: unknown; missingSeals?: unknown };
  return (
    typeof n.code === 'string' &&
    typeof n.name === 'string' &&
    Array.isArray(n.missingSeals) &&
    n.missingSeals.every((s) => typeof s === 'string')
  );
}

function isBadge(body: unknown): body is DriverCompanyBadge {
  if (!body || typeof body !== 'object') return false;
  const b = body as Partial<DriverCompanyBadge>;
  return typeof b.companyName === 'string' && typeof b.verified === 'boolean';
}

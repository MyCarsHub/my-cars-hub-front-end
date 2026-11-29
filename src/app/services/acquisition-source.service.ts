import { DOCUMENT, Injectable, PLATFORM_ID, effect, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { ConsentDecision, ConsentService } from './consent.service';
import { readTouch } from './acquisition-source';

/**
 * Rastreio de canal: de onde a locadora veio, guardado no navegador desde a
 * primeira visita ate a empresa ser criada (`POST /onboarding/finish`).
 *
 * <h4>Primeiro toque, por 90 dias</h4>
 * A primeira visita com canal grava; as seguintes nao trocam. O codigo de
 * indicacao (`?ref=`) segue a mesma regra, mas SEPARADO do canal: quem chegou
 * pelo Instagram e depois pelo link de um parceiro fica com os dois, e o parceiro
 * nao perde a indicacao. Cada parte vence `TTL_DAYS` depois de vista.
 *
 * <h4>Consentimento</h4>
 * Com "aceitar" (`ConsentService`), a origem fica no `localStorage` e sobrevive
 * a dias entre a visita e o cadastro. Sem decisao ou com "recusar", fica so no
 * `sessionStorage`: morre com a aba, mas sobrevive ao login do Google, que volta
 * na MESMA aba. Recusar ou "rever minha escolha" apaga a copia persistida e deixa
 * so a da aba. A politica de privacidade descreve exatamente isto (secao 8).
 *
 * <h4>Nunca quebra a tela</h4>
 * Todo acesso a storage fica em try/catch: modo privado ou storage bloqueado so
 * fazem a origem se perder, que e o lado seguro do erro.
 */
export const ACQUISITION_KEY = 'acquisitionSource';
export const TTL_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** O que fica guardado. `firstSeenAt` e do canal; `refSeenAt`, do codigo. */
export interface StoredAcquisition {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  firstSeenAt: string | null;
  ref: string | null;
  refSeenAt: string | null;
}

/** Corpo de `acquisition` no `POST /onboarding/finish` (contrato do back). */
export interface AcquisitionPayload {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  ref: string | null;
  firstSeenAt: string | null;
}

type StorageKind = 'local' | 'session';

@Injectable({ providedIn: 'root' })
export class AcquisitionSourceService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly consent = inject(ConsentService);

  constructor() {
    // Mudou o consentimento: move a origem para o storage que a decisao permite.
    effect(() => this.applyConsent(this.consent.decision()));
  }

  /**
   * Le a visita atual (URL e site de origem) e grava o que for primeiro toque.
   * Chamado uma vez no boot (`app.config.ts`); fora do navegador nao faz nada.
   */
  capture(now: Date = new Date()): void {
    if (!this.isBrowser) return;
    const win = this.document.defaultView;
    if (!win) return;
    const current = this.current(now);
    // Tudo vencido: apaga, para nada passar de TTL_DAYS no navegador.
    if (!current) this.clear();
    const touch = readTouch(win.location.href, this.document.referrer ?? '');
    if (!touch) return;

    const next: StoredAcquisition = current ?? {
      source: null,
      medium: null,
      campaign: null,
      firstSeenAt: null,
      ref: null,
      refSeenAt: null,
    };
    let changed = false;
    if (!next.source && touch.source) {
      next.source = touch.source;
      next.medium = touch.medium;
      next.campaign = touch.campaign;
      next.firstSeenAt = now.toISOString();
      changed = true;
    }
    if (!next.ref && touch.ref) {
      next.ref = touch.ref;
      next.refSeenAt = now.toISOString();
      changed = true;
    }
    if (changed) this.save(next);
  }

  /** A origem valida guardada (partes vencidas ja removidas), ou nulo. */
  current(now: Date = new Date()): StoredAcquisition | null {
    const stored = this.read('local') ?? this.read('session');
    return stored ? dropExpired(stored, now) : null;
  }

  /** O que vai no `finish`; nulo quando nao ha origem. */
  payload(now: Date = new Date()): AcquisitionPayload | null {
    const s = this.current(now);
    if (!s) return null;
    return {
      source: s.source,
      medium: s.medium,
      campaign: s.campaign,
      ref: s.ref,
      firstSeenAt: s.firstSeenAt ?? s.refSeenAt,
    };
  }

  /** A empresa foi criada com a origem: o navegador nao precisa mais dela. */
  clear(): void {
    this.remove('local');
    this.remove('session');
  }

  private save(value: StoredAcquisition): void {
    if (this.consent.decision() === 'granted') {
      this.write('local', value);
      this.remove('session');
    } else {
      this.write('session', value);
      this.remove('local');
    }
  }

  private applyConsent(decision: ConsentDecision | null): void {
    if (decision === 'granted') {
      const inTab = this.read('session');
      if (inTab && !this.read('local')) this.write('local', inTab);
      this.remove('session');
      return;
    }
    const persisted = this.read('local');
    if (persisted && !this.read('session')) this.write('session', persisted);
    this.remove('local');
  }

  private storage(kind: StorageKind): Storage | null {
    if (!this.isBrowser) return null;
    try {
      const win = this.document.defaultView;
      return (kind === 'local' ? win?.localStorage : win?.sessionStorage) ?? null;
    } catch {
      return null;
    }
  }

  private read(kind: StorageKind): StoredAcquisition | null {
    try {
      const raw = this.storage(kind)?.getItem(ACQUISITION_KEY);
      return raw ? parseStored(raw) : null;
    } catch {
      return null;
    }
  }

  private write(kind: StorageKind, value: StoredAcquisition): void {
    try {
      this.storage(kind)?.setItem(ACQUISITION_KEY, JSON.stringify(value));
    } catch {
      // Storage cheio ou bloqueado: a origem se perde, a tela segue.
    }
  }

  private remove(kind: StorageKind): void {
    try {
      this.storage(kind)?.removeItem(ACQUISITION_KEY);
    } catch {
      // Ver `write`.
    }
  }
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

/** Aceita so o formato esperado; qualquer outra coisa e tratada como ausente. */
function parseStored(raw: string): StoredAcquisition | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const o = parsed as Record<string, unknown>;
  const value: StoredAcquisition = {
    source: str(o['source']),
    medium: str(o['medium']),
    campaign: str(o['campaign']),
    firstSeenAt: str(o['firstSeenAt']),
    ref: str(o['ref']),
    refSeenAt: str(o['refSeenAt']),
  };
  return value.source || value.ref ? value : null;
}

function expired(seenAt: string | null, now: Date): boolean {
  if (!seenAt) return true;
  const t = Date.parse(seenAt);
  return Number.isNaN(t) || now.getTime() - t > TTL_DAYS * DAY_MS;
}

/** Remove a parte (canal ou codigo) que passou de `TTL_DAYS`; nulo se nada sobra. */
function dropExpired(s: StoredAcquisition, now: Date): StoredAcquisition | null {
  const out = { ...s };
  if (out.source && expired(out.firstSeenAt, now)) {
    out.source = out.medium = out.campaign = out.firstSeenAt = null;
  }
  if (out.ref && expired(out.refSeenAt, now)) {
    out.ref = out.refSeenAt = null;
  }
  return out.source || out.ref ? out : null;
}

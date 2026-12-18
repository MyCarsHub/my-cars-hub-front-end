import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';

import { environment } from '../../environments/environment';
import { CreateInviteResponse } from '../types/invite.types';
import { OwnerAccessState, OwnerAccessStatus } from '../types/owner-access.types';

const API = environment.apiUrl;
const STATES: readonly OwnerAccessState[] = ['NONE', 'INVITED', 'ACTIVE'];

/** Estado desconhecido vira NONE: a tela nunca afirma um acesso que não conseguiu ler. */
export function toOwnerAccessStatus(raw: Partial<OwnerAccessStatus> | null): OwnerAccessStatus {
  const state = STATES.find((s) => s === raw?.state) ?? 'NONE';
  return {
    state,
    email: raw?.email ?? null,
    inviteExpiresAt: raw?.inviteExpiresAt ?? null,
    emailDelivery: raw?.emailDelivery ?? null,
  };
}

/**
 * Convite, reenvio e revogação do acesso do proprietário (lado da locadora). O convite é o de
 * sempre (mesmo link, mesmo e-mail); o papel concedido é `VEHICLE_OWNER`, só leitura.
 */
@Injectable({ providedIn: 'root' })
export class OwnerAccessService {
  private readonly http = inject(HttpClient);

  private url(ownerId: string): string {
    return `${API}/owners/${ownerId}/access`;
  }

  status(ownerId: string): Observable<OwnerAccessStatus> {
    return this.http.get<OwnerAccessStatus>(this.url(ownerId)).pipe(map(toOwnerAccessStatus));
  }

  invite(ownerId: string, email: string): Observable<OwnerAccessStatus> {
    return this.http
      .post<unknown>(`${this.url(ownerId)}/invite`, { email: email.trim() })
      .pipe(switchMap(() => this.status(ownerId)));
  }

  /**
   * O mesmo `POST .../invite`, devolvendo a resposta da criação em vez do estado: ela é o
   * ÚNICO lugar com o link de aceite (`acceptUrl`), que o diálogo de Membros oferece para
   * copiar ou mandar pelo WhatsApp. Um convite pendente do mesmo proprietário é substituído
   * pelo backend (reconvidar com o e-mail corrigido).
   */
  inviteWithLink(ownerId: string, email: string): Observable<CreateInviteResponse> {
    return this.http.post<CreateInviteResponse>(`${this.url(ownerId)}/invite`, {
      email: email.trim(),
    });
  }

  /** Reenvio pela lista de Membros: cancela o pendente e convida de novo, com o link. */
  reinviteWithLink(ownerId: string, email: string): Observable<CreateInviteResponse> {
    return this.revoke(ownerId).pipe(switchMap(() => this.inviteWithLink(ownerId, email)));
  }

  /**
   * Reenviar = cancelar o convite pendente e mandar um novo para o mesmo e-mail. O backend
   * recusa um segundo convite pendente (`INVITE_DUPLICATE`), por isso a ordem.
   */
  resend(ownerId: string, email: string): Observable<OwnerAccessStatus> {
    return this.revoke(ownerId).pipe(switchMap(() => this.invite(ownerId, email)));
  }

  /** Cancela o convite pendente E tira o acesso ativo; idempotente no backend. */
  revoke(ownerId: string): Observable<void> {
    return this.http
      .delete(this.url(ownerId), { responseType: 'text' })
      .pipe(map(() => undefined));
  }
}

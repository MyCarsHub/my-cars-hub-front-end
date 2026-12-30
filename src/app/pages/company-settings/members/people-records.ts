import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { Initials } from '../../../components/core/initials/initials';
import { StatusChip, type StatusChipTone } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  type DataListColumn,
  DataListLeading,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import { formatPersonName } from '../../../utils/display-format';
import { accessRights, isTeam } from './access/access-rights';
import type { PersonTarget } from './access/team-access';
import {
  type ChipTone,
  type InviteRow,
  type MemberRow,
  type PersonRow,
  ROLE_CHANGE_NOTE,
} from './members.model';

const TONE: Record<ChipTone, StatusChipTone> = {
  ok: 'green',
  amber: 'amber',
  rose: 'red',
  neutral: 'neutral',
};

/** The people of the company on a computer, new look: the same list as the Atividade tab. */
@Component({
  selector: 'app-people-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    DatePipe,
    Initials,
    PersonNamePipe,
    RouterLink,
    StatusChip,
  ],
  host: { class: 'block' },
  template: `
    <app-data-list
      [columns]="columns"
      [rows]="rows()"
      [rowId]="rowId"
      ariaLabel="Pessoas da empresa"
      cardsBelow="lg"
      [fit]="true"
      [animateRows]="true"
      [hasActions]="hasActions"
      [actionsLabel]="actionsLabel"
      [menuHeader]="menuHeader"
    >
      <ng-template dataListLeading let-row>
        <app-initials [name]="asPerson(row).name | personName" />
      </ng-template>

      <ng-template dataListCell="person" let-row>
        @let person = asPerson(row);
        <p class="text-base text-fg wrap-anywhere">
          {{ person.name | personName }}
          @if (person.isSelf) {
            <span class="text-fg-muted">(você)</span>
          }
        </p>
        @if (person.member || person.invite?.subtitle) {
          <p data-email class="text-fg-muted wrap-anywhere">{{ person.email }}</p>
        }
        @if (busyId() === person.id) {
          <p role="status" class="text-fg-muted">{{ busyLabel(person) }}</p>
        } @else if (person.member?.lockedReason || person.invite?.lockedReason; as reason) {
          <p data-locked class="mt-0.5 text-xs text-fg-muted">{{ reason }}</p>
        }
      </ng-template>

      <ng-template dataListCell="status" let-row>
        @let person = asPerson(row);
        <span class="inline-flex flex-col items-start gap-1">
          <app-status-chip data-status-chip size="sm" [tone]="tone[person.statusChip.tone]">{{
            person.statusChip.label
          }}</app-status-chip>
          @if (person.invite?.delivery; as delivery) {
            <app-status-chip data-delivery-chip size="sm" [tone]="tone[delivery.tone]">{{
              delivery.label
            }}</app-status-chip>
          }
        </span>
      </ng-template>

      <ng-template dataListCell="date" let-row>
        @let person = asPerson(row);
        <p class="tabular-nums">
          <!-- One above the other on a narrow computer: the width goes to the name. -->
          <span class="max-xl:block">{{ person.invite ? 'Enviado em' : 'Desde' }}</span>
          {{ person.date | date: 'dd/MM/yyyy' }}
        </p>
        @if (person.invite; as invite) {
          <!-- An expired one says so in its chip already. -->
          @if (!invite.expired) {
            <p
              data-validity
              [class]="invite.validity.tone === 'amber' ? 'text-fg' : 'text-fg-muted'"
            >
              {{ invite.validity.label }}
            </p>
          }
          @if (
            invite.canAct && (invite.deliveryFailed || invite.expired) && busyId() !== person.id
          ) {
            <button
              type="button"
              appButton="neutral"
              small
              data-inline-resend
              class="mt-1.5"
              [disabled]="busyId() !== null"
              [attr.aria-label]="'Reenviar convite para ' + invite.title"
              (click)="resend.emit(invite)"
            >
              Reenviar
            </button>
          }
        }
      </ng-template>

      <ng-template dataListActions let-row>
        @let person = asPerson(row);
        @let locked = busyId() !== null;
        @if (person.member; as member) {
          @if (team() && isTeam(member)) {
            @let rights = rightsOf(member, callerRole());
            <button
              type="button"
              dataListMenuItem
              data-see-access
              [disabled]="locked"
              (click)="access.emit({ row: member, start: 'view' })"
            >
              Ver acesso
            </button>
            @if (rights.edit) {
              <button
                type="button"
                dataListMenuItem
                data-edit-access
                [disabled]="locked"
                (click)="access.emit({ row: member, start: 'access' })"
              >
                Mudar permissões
              </button>
            }
            @if (rights.swap) {
              <button
                type="button"
                dataListMenuItem
                data-swap-access
                [disabled]="locked"
                (click)="access.emit({ row: member, start: 'swap' })"
              >
                Trocar perfil
              </button>
            }
          }
          <button
            type="button"
            dataListMenuItem="danger"
            data-remove-member
            [disabled]="locked"
            (click)="remove.emit(member)"
          >
            {{ member.removeLabel }}
          </button>
          @if (!team()) {
            <p class="px-3 pt-1 pb-2 text-xs text-fg-subtle">{{ note }}</p>
          }
        } @else if (person.invite; as invite) {
          <button
            type="button"
            dataListMenuItem
            data-resend-invite
            [disabled]="locked"
            (click)="resend.emit(invite)"
          >
            Reenviar convite
          </button>
          <button
            type="button"
            dataListMenuItem
            data-copy-invite-link
            [disabled]="locked"
            (click)="copyLink.emit(invite)"
          >
            Copiar link
          </button>
          <button
            type="button"
            dataListMenuItem
            data-whatsapp-invite-link
            [disabled]="locked"
            (click)="sendWhatsApp.emit(invite)"
          >
            Enviar pelo WhatsApp
          </button>
          @if (invite.ownerId; as ownerId) {
            <a dataListMenuItem data-open-owner [routerLink]="['/proprietarios', ownerId]"
              >Abrir o proprietário</a
            >
          }
          <button
            type="button"
            dataListMenuItem="danger"
            data-cancel-invite
            [disabled]="locked"
            (click)="cancel.emit(invite)"
          >
            Cancelar convite
          </button>
        }
      </ng-template>
    </app-data-list>
  `,
})
export class PeopleRecords {
  readonly rows = input.required<readonly PersonRow[]>();
  readonly busyId = input<string | null>(null);
  /** `STAFF_ACCESS` on: the access changes here, without removing and inviting again. */
  readonly team = input(false);
  readonly callerRole = input<string | null>(null);
  readonly access = output<PersonTarget>();
  readonly remove = output<MemberRow>();
  readonly resend = output<InviteRow>();
  readonly copyLink = output<InviteRow>();
  readonly sendWhatsApp = output<InviteRow>();
  readonly cancel = output<InviteRow>();

  protected readonly columns: readonly DataListColumn<PersonRow>[] = [
    { key: 'person', header: 'Pessoa', value: (p) => p.name, primary: true },
    { key: 'role', header: 'Perfil', kind: 'status', value: (p) => p.roleLabel, card: 'line' },
    {
      key: 'status',
      header: 'Situação',
      kind: 'status',
      value: (p) => p.statusChip.label,
      card: 'line',
    },
    { key: 'date', header: 'Data', value: (p) => p.date, nowrap: true, card: 'below' },
  ];
  protected readonly tone = TONE;
  protected readonly note = ROLE_CHANGE_NOTE;
  protected readonly isTeam = isTeam;
  protected readonly rightsOf = accessRights;
  protected readonly rowId = (person: PersonRow): string => person.key;
  protected readonly hasActions = (person: PersonRow): boolean =>
    this.busyId() !== person.id && !!(person.member?.canRemove || person.invite?.canAct);
  protected readonly actionsLabel = (person: PersonRow): string =>
    person.invite
      ? `Ações do convite de ${person.invite.title}`
      : `Ações para ${formatPersonName(person.name)}`;
  protected readonly menuHeader = (person: PersonRow): DataListMenuHeader => ({
    heading: formatPersonName(person.name),
    subtitle: person.roleLabel,
  });

  /** The template context does not carry the type of the row. */
  protected readonly asPerson = (row: unknown): PersonRow => row as PersonRow;

  protected busyLabel(person: PersonRow): string {
    if (person.invite) return 'Atualizando…';
    return person.isSelf ? 'Saindo…' : 'Removendo…';
  }
}

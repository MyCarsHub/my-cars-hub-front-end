import { formatDate } from '@angular/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { INVITE_TTL_DAYS, type InviteResponse } from '../../../types/invite.types';
import { toInviteRow, validityChip } from './members.model';

const DAY_MS = 86_400_000;
/** What the server sends: a `LocalDateTime` in UTC, without any zone. */
const serverTime = (ms: number): string => new Date(ms).toISOString().replace('Z', '');

function invite(createdAt: number): InviteResponse {
  return {
    id: 'inv-1',
    email: 'convidada@exemplo.test',
    role: 'MANAGER',
    status: 'PENDING',
    createDate: serverTime(createdAt),
    expiresAt: serverTime(createdAt + INVITE_TTL_DAYS * DAY_MS),
  };
}

describe.each([
  { zone: 'America/Sao_Paulo', offset: 180, sentOn: '27/12/2026' },
  { zone: 'UTC', offset: 0, sentOn: '28/12/2026' },
])('the times of an invite on a device in $zone', ({ zone, offset, sentOn }) => {
  /** 22:30 of the 27th in São Paulo, already the 28th in UTC. */
  const createdAt = Date.UTC(2026, 11, 28, 1, 30);
  afterEach(() => vi.unstubAllEnvs());

  it('a new invite expires in the days it lasts, and was sent on the day of the device', () => {
    vi.stubEnv('TZ', zone);
    // Without this, a runner that ignores the change of zone would pass for nothing.
    expect(new Date(createdAt).getTimezoneOffset()).toBe(offset);

    const now = createdAt + 5_000;
    expect(validityChip(invite(createdAt), now).label).toBe(`Expira em ${INVITE_TTL_DAYS} dias`);
    expect(formatDate(toInviteRow(invite(createdAt), 'OWNER', now).sentAt, 'dd/MM/yyyy', 'en')).toBe(
      sentOn,
    );
  });

  it.each([1_000, 5 * 60_000, 3_600_000])(
    'a device clock %i ms behind the server does not add a day',
    (behind) => {
      vi.stubEnv('TZ', zone);
      expect(validityChip(invite(createdAt), createdAt - behind).label).toBe(
        `Expira em ${INVITE_TTL_DAYS} dias`,
      );
    },
  );

  it('the last hour is still one day away from nothing: "Expira em 1 dia", then "Expira hoje"', () => {
    vi.stubEnv('TZ', zone);
    const end = createdAt + INVITE_TTL_DAYS * DAY_MS;
    expect(validityChip(invite(createdAt), end - 3_600_000).label).toBe('Expira em 1 dia');
    expect(validityChip(invite(createdAt), end).label).toBe('Expira hoje');
  });
});

import type { SessionService } from './session.service';

const encode = (value: object): string =>
  btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** A signed-in driver: invited by a rental company (`RENTAL`) or in his own space (`PERSONAL`). */
export function signInDriver(
  session: SessionService,
  { kind, role = 'DRIVER' }: { kind?: 'RENTAL' | 'PERSONAL'; role?: string } = {},
): void {
  session.setToken(
    `${encode({ alg: 'none' })}.${encode({ sub: 'u1', name: 'Diego Exemplo', role, companyId: 'c1' })}.x`,
  );
  session.setItem('name', 'Diego Exemplo');
  session.setItem('selectedCompanyId', 'c1');
  session.setItem('selectedCompanyName', 'Diego Exemplo');
  session.setItem('selectedRole', role);
  session.setItem(
    'userCompanies',
    JSON.stringify([{ companyId: 'c1', companyName: 'Diego Exemplo', role, kind }]),
  );
  session.setOnboardingCompleted(true);
}

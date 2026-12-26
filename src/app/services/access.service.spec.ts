import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { TEAM_HOME, homeRouteForRole } from '../utils/home-route';
import { companyRoleRank } from './company-role-priority';
import { AccessService } from './access.service';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { ROUTE_ACCESS } from './route-access';
import { STAFF_SETS, jwt, signInStaff } from './staff-access.testing';
import { PERMISSION_ACTS, PERMISSION_AREAS } from './staff-permissions';

const signIn = (claims: Record<string, unknown>) => sessionStorage.setItem('token', jwt(claims));

describe('AccessService: can this person see X, can this person do Y', () => {
  let access: AccessService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    access = TestBed.inject(AccessService);
  });
  afterEach(() => sessionStorage.clear());

  const everything = () =>
    PERMISSION_AREAS.every((area) => access.canSee(area) && access.canChange(area)) &&
    PERMISSION_ACTS.every((act) => access.can(act));
  const something = () =>
    PERMISSION_AREAS.some((area) => access.canSee(area) || access.canChange(area)) ||
    PERMISSION_ACTS.some((act) => access.can(act));

  it('owner, manager and the support session can do everything, as before', () => {
    for (const role of ['OWNER', 'MANAGER']) {
      signIn({ role, companyId: 'c1' });
      expect(everything(), role).toBe(true);
    }
    signIn({ impersonation: true, companyId: 'c1' });
    sessionStorage.setItem(IMPERSONATION_STATE_KEY, '{}');
    expect(everything()).toBe(true);
  });

  it('driver, vehicle owner, unknown role and no session: nothing', () => {
    for (const role of ['DRIVER', 'VEHICLE_OWNER', 'AUDITOR', undefined]) {
      signIn({ role, companyId: 'c1' });
      expect(something(), String(role)).toBe(false);
    }
    sessionStorage.clear();
    expect(something()).toBe(false);
  });

  it('a stored set never counts for another role', () => {
    signInStaff(STAFF_SETS.Financeiro, { companyId: 'c1' });
    signIn({ role: 'DRIVER', companyId: 'c1' });
    expect(something()).toBe(false);
  });

  it('team: the level of each area and the acts of the set', () => {
    signInStaff(STAFF_SETS.Financeiro);
    expect(access.canChange('CHARGES')).toBe(true);
    expect(access.canSee('VEHICLES')).toBe(true);
    expect(access.canChange('VEHICLES')).toBe(false);
    expect(access.canSee('VEHICLES', 'NOTES')).toBe(true);
    expect(access.can('CHARGE_RETRY')).toBe(true);
    expect(access.can('VEHICLE_SELL')).toBe(false);
  });

  it('team without the set, with a broken one or with an unknown key: nothing', () => {
    signInStaff(null);
    expect(something()).toBe(false);
    expect(access.isUnread()).toBe(true);
    sessionStorage.setItem('staffAccess', '{broken');
    expect(something()).toBe(false);
    signInStaff({ ALL: 'MANAGE', CHARGES: 'OWNER', CHARGE_RETRY: 'MANAGE' });
    expect(something()).toBe(false);
  });

  it('the label is the name the owner gave; without it, "Equipe"', () => {
    signInStaff(STAFF_SETS.Oficina, { name: 'Oficina' });
    expect(access.roleLabel('STAFF')).toBe('Oficina');
    expect(access.roleLabel('OWNER')).toBe('Dono');
    signInStaff(null);
    expect(access.roleLabel('STAFF')).toBe('Equipe');
    expect(access.roleLabel('')).toBe('');
  });

  it("home: today's roles did not move; the team and an unknown role have the safe one", () => {
    const homes = ['OWNER', 'MANAGER', 'DRIVER', 'VEHICLE_OWNER', null, '', 'STAFF', 'AUDITOR'];
    expect(homes.map(homeRouteForRole)).toEqual([
      '/dashboard',
      '/dashboard',
      '/meu-painel',
      '/proprietario',
      '/dashboard',
      '/dashboard',
      TEAM_HOME,
      TEAM_HOME,
    ]);
    signInStaff(STAFF_SETS.Administrativo);
    expect(access.home()).toBe('/dashboard');
  });

  it('the login prefers the company where the person is the team over the one where they drive', () => {
    const roles = ['VEHICLE_OWNER', 'DRIVER', 'STAFF', 'MANAGER', 'OWNER', 'X'];
    expect([...roles].sort((a, b) => companyRoleRank(a) - companyRoleRank(b))).toEqual([
      'OWNER',
      'MANAGER',
      'STAFF',
      'DRIVER',
      'VEHICLE_OWNER',
      'X',
    ]);
  });
});

describe('no list of permissions by role in the front end', () => {
  const root = join(process.cwd(), 'src/app');
  const sources = (readdirSync(root, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.ts') && !/\.(spec|testing)\.ts$/.test(file))
    .map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }));

  it('looked at the whole app', () => {
    expect(sources.length).toBeGreaterThan(500);
  });

  const MAPS = [
    'services/action-access.ts',
    'services/route-access.ts',
    'services/staff-permissions.ts',
  ];
  const naming = (keys: readonly string[], of: (text: string) => string = (text) => text) => {
    const quoted = new RegExp(`['"](${keys.join('|')})['"]`);
    return sources.filter(({ text }) => quoted.test(of(text))).map(({ file }) => file);
  };

  it('the separate keys are used only in the maps of the pages and of the actions', () => {
    expect(naming(PERMISSION_ACTS).filter((file) => !MAPS.includes(file))).toEqual([]);
    expect(naming(['CHARGE_DISCOUNT_CANCEL', 'PAYOUTS']).sort()).toEqual(
      expect.arrayContaining(MAPS),
    );
  });

  it('out of the maps, an area is only named to ask about it', () => {
    const ask = /\b(recordRights|rowAmounts|removeIn|canSee|canChange)\([^()]*\)/g;
    const left = naming(['PAYOUTS'], (text) => text.replace(ask, ''));
    expect(left.filter((file) => !MAPS.includes(file))).toEqual([]);
  });

  it('STAFF is never put in a list of roles, and no role has a set of its own', () => {
    const inList = /\[[^\]\n]*['"]STAFF['"][^\]\n]*\]/;
    expect(sources.filter(({ text }) => inList.test(text)).map(({ file }) => file)).toEqual([]);
    for (const { roles } of Object.values(ROUTE_ACCESS)) expect(roles).not.toContain('STAFF');
  });

  it('no route of the company keeps a list of roles of its own', () => {
    const routes = sources.find(({ file }) => file === 'app.routes.ts')!.text;
    const code = routes.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).not.toMatch(/roleGuard\(\[/);
    expect(code.match(/accessGuard\(ROUTE_ACCESS\./g)?.length).toBeGreaterThan(50);
  });
});

import { InjectionToken } from '@angular/core';

import { DRIVER_LANDING_OPEN } from '../landing/driver-landing-open';

/**
 * The login screen has two modes on the same route: sign-up ("Comece seus 14 dias grátis")
 * and log-in ("Entre na sua conta"). Both go through the same Google button; only the copy
 * changes, so the person who came to sign up is not greeted as someone who already has an
 * account.
 *
 * Every sign-up button of the landing sends `?modo=cadastro`; every log-in button sends
 * nothing. No mode means log-in, because `/login` is also where an expired session lands.
 */
export const LOGIN_MODE_PARAM = 'modo';
export const SIGNUP_MODE = 'cadastro';

/** Query params for a sign-up link: `[queryParams]="signupQuery"`. */
export const SIGNUP_QUERY: Readonly<Record<string, string>> = { [LOGIN_MODE_PARAM]: SIGNUP_MODE };

/**
 * Who is signing up. One known value, the driver with his own car (`/motorista-dono`); anything
 * else in the address is ignored and reads as the rental company of always.
 */
export const SIGNUP_PROFILE_PARAM = 'perfil';
export const DRIVER_PROFILE = 'motorista';

/** Carries the driver's choice to `/onboarding`, which then opens his sign-up straight away. */
export const DRIVER_PROFILE_QUERY: Readonly<Record<string, string>> = {
  [SIGNUP_PROFILE_PARAM]: DRIVER_PROFILE,
};

/** The sign-up link of the driver's page. */
export const DRIVER_SIGNUP_QUERY: Readonly<Record<string, string>> = {
  ...SIGNUP_QUERY,
  ...DRIVER_PROFILE_QUERY,
};

/**
 * With the sale of the driver's plan closed, his profile in the address is ignored, so nobody is
 * promised his trial. A token only so that the specs can see both sides of the switch.
 */
export const DRIVER_SIGNUP_OPEN = new InjectionToken<boolean>('DRIVER_SIGNUP_OPEN', {
  factory: () => DRIVER_LANDING_OPEN,
});

/** Holds the profile in this tab while the person is at Google; the login that ends wipes it. */
export const SIGNUP_PROFILE_KEY = 'mch:signup-profile';

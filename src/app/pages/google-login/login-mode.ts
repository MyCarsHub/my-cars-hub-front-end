/**
 * The login screen has two modes on the same route: sign-up ("Comece seus 14 dias grátis")
 * and log-in ("Acesse sua locadora"). Both go through the same Google button; only the copy
 * changes, so the person who came to sign up is not greeted as someone who already has an
 * account (canvas "Onboarding: fluxo revisado (07/12)", OnbFxLoginCadastro / OnbFxLoginEntrar).
 *
 * Every sign-up button of the landing sends `?modo=cadastro`; every log-in button sends
 * nothing. No mode means log-in, because `/login` is also where an expired session lands.
 */
export const LOGIN_MODE_PARAM = 'modo';
export const SIGNUP_MODE = 'cadastro';

/** Query params for a sign-up link: `[queryParams]="signupQuery"`. */
export const SIGNUP_QUERY: Readonly<Record<string, string>> = { [LOGIN_MODE_PARAM]: SIGNUP_MODE };

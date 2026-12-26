import { UserCompanies } from './user-companies';
import type { StaffAccessPayload } from '../services/staff-permissions';
import { Membership, PendingInvite } from './membership.type';

export type UserDocument = {
    type: 'CPF' | 'CNPJ';
    value: string;
};

export type SystemRole = 'USER' | 'PLATFORM_ADMIN';

export type MeResponse = {
    id: string;
    name: string;
    email: string;
    document: UserDocument | null;
    companies: UserCompanies[];
    onboardingCompleted: boolean;
    /**
     * Explicit onboarding-completion flag from the backend (BE PR #30).
     * Nullable to distinguish:
     *  - `true` / `false` — /auth/me served the field, use it verbatim.
     *  - `null` / `undefined` — either the login-step response (no decision
     *    yet) or a pre-#30 backend during a deploy skew; fall back to the
     *    legacy `companies.length > 0` derivation.
     * Replaces the previous derivation-only approach (BUG-15).
     */
    hasCompletedOnboarding?: boolean | null;
    /**
     * Se o usuário já viu o tour guiado das funcionalidades. Independente de
     * `hasCompletedOnboarding` — o wizard de cadastro é obrigatório, o tour é
     * dispensável. Opcional para tolerar um backend anterior ao endpoint:
     * `null`/`undefined` significa "o backend não opinou", e nesse caso
     * `AuthService.writeSession()` preserva o que a sessão já sabe.
     */
    hasSeenTour?: boolean | null;
    systemRole: SystemRole;
    /** Multi-profile fields (backend slice not yet in every environment): all optional. */
    memberships?: Membership[] | null;
    pendingInvites?: PendingInvite[] | null;
    /** Company to open first after login (last used); absent on an older backend. */
    defaultCompanyId?: string | null;
    needsOwnerOnboarding?: boolean | null;
    /**
     * FEAT-0573 — recursos liberados para ESTA conta (ex.: `CHARGES_FLEX`). Aditivo:
     * nulo no login e num backend anterior; nulo/vazio = nada liberado.
     */
    features?: string[] | null;
    /** O acesso da pessoa da equipe (`STAFF`) na empresa do TOKEN; nulo para os outros papéis. */
    access?: StaffAccessPayload | null;
};

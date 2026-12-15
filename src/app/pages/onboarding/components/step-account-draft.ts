import { SessionService } from '../../../services/session.service';

/** Prefixo da chave do rascunho do passo 1, por usuário (v1). */
export const ONBOARDING_DRAFT_PREFIX = 'mch.onboarding.account.v1';

/** O que o passo 1 guarda: os campos como estão na tela (já com máscara). */
export interface StepAccountDraft {
  name: string;
  cpf: string;
  phoneNumber: string;
  companyName: string;
  hasCnpj: boolean;
  cnpj: string;
}

const TEXT_KEYS = ['name', 'cpf', 'phoneNumber', 'companyName', 'cnpj'] as const;

/**
 * Rascunho do passo 1 ("Criar sua conta") no sessionStorage: recarregar a página no meio
 * não apaga o que foi digitado (auditoria 15/12, item 1.4). Some ao fechar a aba, como o
 * rascunho do Novo aluguel, e é apagado quando o passo sai da tela (conta criada).
 */
export class StepAccountDraftStore {
  constructor(private readonly session: SessionService) {}

  private key(): string | null {
    const userId = this.session.getItem('id');
    return userId ? `${ONBOARDING_DRAFT_PREFIX}:${userId}` : null;
  }

  read(): Partial<StepAccountDraft> | null {
    const key = this.key();
    const raw = key ? this.session.getItem(key) : null;
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return null;
      const source = parsed as Record<string, unknown>;
      const out: Partial<StepAccountDraft> = {};
      for (const field of TEXT_KEYS) {
        const value = source[field];
        if (typeof value === 'string' && value.trim() !== '') out[field] = value;
      }
      if (typeof source['hasCnpj'] === 'boolean') out.hasCnpj = source['hasCnpj'];
      return out;
    } catch {
      return null;
    }
  }

  write(draft: StepAccountDraft): void {
    const key = this.key();
    if (key) this.session.setItem(key, JSON.stringify(draft));
  }

  clear(): void {
    const key = this.key();
    if (key) this.session.removeItem(key);
  }
}

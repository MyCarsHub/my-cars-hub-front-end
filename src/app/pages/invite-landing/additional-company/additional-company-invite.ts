import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { Icon } from '../../../components/core/icon/icon';
import { InviteAdditionalCompany } from '../../../types/add-company.types';
import {
  discountWhile,
  formatBrl,
  planCapLabel,
  planDisplayName,
} from '../../../utils/add-company-copy';
import { InviteLegal } from '../invite-look/invite-legal';
import { InviteShell } from '../invite-look/invite-shell';

/** Rows of "Confira a locadora" and "Pagamento"; each optional row renders only when sent. */
export function additionalCompanyView(a: InviteAdditionalCompany) {
  const name = planDisplayName(a.planCode);
  const cap = planCapLabel(a.planCode);
  const doc = a.companyDocumentMasked?.trim() || null;
  const creator = a.creatorName?.trim() || null;
  const place = [a.companyCity?.trim(), a.companyUf?.trim()].filter(Boolean).join('/');
  const percent = a.discountPercent ?? 0;
  return {
    companyName: a.companyName,
    documentLabel: doc && doc.includes('/') ? 'CNPJ' : 'CPF',
    document: doc,
    address: a.companyAddress?.trim() || place || null,
    creatorName: creator,
    creatorInitial: creator ? creator.charAt(0).toUpperCase() : '',
    plan: cap ? `${name} · ${cap}` : name,
    monthly: `${formatBrl(a.discountedPrice)}/mês`,
    today: formatBrl(a.discountedPrice),
    discount: percent > 0 && creator ? discountWhile(percent, creator) : null,
    invoice: doc && doc.includes('/') ? `No nome da locadora: CNPJ ${doc}` : 'No nome da locadora',
  };
}

/**
 * The two screens of an owner invite of a company added through "Adicionar locadora", on
 * `/convite`: "A locadora é sua" (`review`) and "Falta só pagar" (`payment`). Presentation
 * only: accept, decline and checkout stay in `InviteLanding`, which owns the token and the calls.
 */
@Component({
  selector: 'app-additional-company-invite',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage, AlertBanner, Icon, InviteLegal, InviteShell],
  templateUrl: './additional-company-invite.html',
})
export class AdditionalCompanyInvite {
  readonly mode = input.required<'review' | 'payment'>();
  readonly additional = input.required<InviteAdditionalCompany | null>();
  readonly signedInAsInvitee = input(false);
  readonly redirecting = input(false);
  readonly busy = input(false);
  readonly actionError = input<string | null>(null);

  readonly accept = output<void>();
  readonly decline = output<void>();
  readonly payCard = output<void>();
  readonly payLater = output<void>();

  protected readonly view = computed(() => {
    const a = this.additional();
    return a ? additionalCompanyView(a) : null;
  });
  protected readonly ownerPays = computed(() => this.additional()?.payer === 'OWNER');
}

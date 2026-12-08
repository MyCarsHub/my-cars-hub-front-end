import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOTTOM_SHEET_LEAVE_MS } from '../../../components/core/bottom-sheet/bottom-sheet';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { NotificationService } from '../../../services/notification.service';
import type {
  ServiceInvoiceFilter,
  ServiceInvoiceIssueData,
  ServiceInvoiceItem,
  ServiceInvoiceList,
} from '../../../types/admin-service-invoice.types';
import { AdminServiceInvoices } from './admin-service-invoices';
import { AdminServiceInvoicesService } from './admin-service-invoices.service';
import { ServiceInvoiceIssue } from './service-invoice-issue';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import type { AdminCapabilityCode } from '../../../types/admin-roles.types';

const PENDING: ServiceInvoiceItem = {
  paymentId: 'p-1',
  companyId: 'co-1',
  companyName: 'Clube do Manolo',
  documentType: 'CNPJ',
  planName: 'Pro',
  paidAt: '2026-11-10T13:00:00',
  amountCents: 14990,
  invoiceNumber: 'A1B2-0001',
  stripeInvoiceId: 'in_1PEND',
  missingAddress: false,
  status: 'PENDING',
  noteNumber: null,
  sentAt: null,
  sentTo: null,
  source: null,
};

const SENT: ServiceInvoiceItem = {
  ...PENDING,
  paymentId: 'p-2',
  companyId: 'co-2',
  companyName: 'Grão Locadora',
  planName: 'Starter',
  paidAt: '2026-11-03T13:00:00',
  amountCents: 7990,
  stripeInvoiceId: 'in_1GRAO',
  status: 'SENT',
  noteNumber: '13',
  sentAt: '2026-11-05T15:00:00',
  sentTo: 'contato@grao.example',
  source: 'MANUAL',
};

const SUMMARY = { pendingCount: 1, pendingAmountCents: 14990, sentThisMonthCount: 2 };

const ISSUE: ServiceInvoiceIssueData = {
  companyName: 'Clube do Manolo',
  document: '00.000.000/0001-00',
  address: 'Rua A, 10 – Itapevi/SP',
  missingAddress: false,
  serviceDescription: 'Assinatura MyCarsHub – plano Pro – período 10/11 a 10/12',
  amountCents: 14990,
  recipientEmail: 'financeiro@clube.example',
};

function listFor(filter: ServiceInvoiceFilter): ServiceInvoiceList {
  const items = filter === 'PENDING' ? [PENDING] : filter === 'SENT' ? [SENT] : [PENDING, SENT];
  return { summary: SUMMARY, items };
}

const pdf = (): File => new File(['%PDF-1.7'], 'NFSe-15.pdf', { type: 'application/pdf' });

describe('AdminServiceInvoices (Notas fiscais)', () => {
  let api: {
    list: ReturnType<typeof vi.fn>;
    issueData: ReturnType<typeof vi.fn>;
    attach: ReturnType<typeof vi.fn>;
    resend: ReturnType<typeof vi.fn>;
    replacePdf: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    pdfUrl: ReturnType<typeof vi.fn>;
  };
  let preview: { open: ReturnType<typeof vi.fn> };
  let notify: Record<'success' | 'error' | 'warning' | 'info', ReturnType<typeof vi.fn>>;
  /** O Dono por padrão; os testes de só leitura tiram `nota_fiscal.gerir`. */
  let granted: Set<AdminCapabilityCode>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    api = {
      list: vi.fn((filter: ServiceInvoiceFilter) => of(listFor(filter))),
      issueData: vi.fn(() => of(ISSUE)),
      attach: vi.fn(() => of({ ...PENDING, status: 'SENT' })),
      resend: vi.fn(() => of({})),
      replacePdf: vi.fn(() => of({})),
      cancel: vi.fn(() => of({})),
      pdfUrl: vi.fn(() => of({ url: 'https://signed.example/nf.pdf' })),
    };
    preview = { open: vi.fn() };
    granted = new Set<AdminCapabilityCode>(['ver', 'nota_fiscal.gerir']);
    notify = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AdminServiceInvoicesService, useValue: api },
        { provide: DocumentPreviewService, useValue: preview },
        { provide: NotificationService, useValue: notify },
        {
          provide: AdminCapabilitiesService,
          useValue: {
            can: (c: AdminCapabilityCode) => granted.has(c),
            ensureLoaded: () => of(null),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  const render = async (): Promise<{
    fixture: ComponentFixture<AdminServiceInvoices>;
    el: HTMLElement;
  }> => {
    const fixture = TestBed.createComponent(AdminServiceInvoices);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };

  const byTest = (el: HTMLElement, id: string): HTMLElement | null =>
    el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  const squash = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim();

  const settle = async (fixture: ComponentFixture<AdminServiceInvoices>): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  /** Toque na linha (o cartão do celular; o desktop usa a mesma saída `rowActivate`). */
  const tapRow = async (
    fixture: ComponentFixture<AdminServiceInvoices>,
    name: string,
  ): Promise<void> => {
    const el = fixture.nativeElement as HTMLElement;
    const card = Array.from(el.querySelectorAll<HTMLElement>('[data-card]')).find((c) =>
      c.textContent?.includes(name),
    );
    expect(card, name).toBeTruthy();
    card!.click();
    await settle(fixture);
  };

  const openKebab = async (
    fixture: ComponentFixture<AdminServiceInvoices>,
    name: string,
  ): Promise<HTMLElement> => {
    const el = fixture.nativeElement as HTMLElement;
    const trigger = el.querySelector<HTMLButtonElement>(
      `button[aria-label="Ações da nota de ${name}"]`,
    );
    expect(trigger).not.toBeNull();
    trigger!.click();
    await settle(fixture);
    const menu = el.querySelector<HTMLElement>('[role="menu"]');
    expect(menu).not.toBeNull();
    return menu!;
  };

  /** A folha fecha depois da animação de saída. */
  const sheetLeaves = async (fixture: ComponentFixture<AdminServiceInvoices>): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, BOTTOM_SHEET_LEAVE_MS + 20));
    await settle(fixture);
  };

  const chooseFile = async (
    fixture: ComponentFixture<AdminServiceInvoices>,
    file: File,
  ): Promise<void> => {
    const input = byTest(fixture.nativeElement, 'nf-file-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle(fixture);
  };

  it('abre em "Faltam", mostra o resumo e cada filtro pede a lista certa', async () => {
    const { fixture, el } = await render();
    expect(api.list).toHaveBeenCalledWith('PENDING');
    expect(squash(byTest(el, 'nf-kpi-pending')?.textContent)).toContain('R$ 149,90 a emitir');
    expect(squash(byTest(el, 'nf-list')?.textContent)).toContain('Clube do Manolo');
    expect(squash(byTest(el, 'nf-list')?.textContent)).toContain('Falta nota');

    byTest(el, 'nf-tab-sent')!.click();
    await settle(fixture);
    expect(api.list).toHaveBeenLastCalledWith('SENT');
    expect(squash(byTest(el, 'nf-list')?.textContent)).toContain('Grão Locadora');
    expect(squash(byTest(el, 'nf-list')?.textContent)).toContain('Enviada');

    byTest(el, 'nf-tab-all')!.click();
    await settle(fixture);
    expect(api.list).toHaveBeenLastCalledWith('ALL');
  });

  it('linha que falta nota abre a folha com os campos para copiar', async () => {
    const { fixture, el } = await render();
    expect(byTest(el, 'bottom-sheet')).toBeNull();

    await tapRow(fixture, 'Clube do Manolo');

    expect(byTest(el, 'bottom-sheet')).not.toBeNull();
    expect(byTest(el, 'nf-panel')).toBeNull();
    expect(api.issueData).toHaveBeenCalledWith('p-1');
    expect(squash(byTest(el, 'nf-field-document')?.textContent)).toContain('00.000.000/0001-00');
    expect(byTest(el, 'nf-missing-address')).toBeNull();
    for (const key of ['name', 'document', 'address', 'service', 'amount']) {
      expect(byTest(el, `nf-copy-${key}`), key).not.toBeNull();
    }
    const link = byTest(el, 'nf-emissor-link') as HTMLAnchorElement;
    expect(link.href).toBe('https://www.nfse.gov.br/EmissorNacional');
    expect(link.target).toBe('_blank');
    expect(squash(byTest(el, 'nf-recipient')?.textContent)).toBe(
      'Vai para financeiro@clube.example',
    );
  });

  it('sem endereço: chip "Falta endereço", aviso e os dois botões desligados mesmo com o PDF', async () => {
    const noAddress = { ...PENDING, missingAddress: true };
    api.list.mockImplementation(() => of({ summary: SUMMARY, items: [noAddress] }));
    api.issueData.mockReturnValue(of({ ...ISSUE, address: null, missingAddress: true }));
    const { fixture, el } = await render();
    const list = squash(byTest(el, 'nf-list')?.textContent);
    expect(list).toContain('Falta endereço');
    expect(list).not.toContain('Falta nota');

    await tapRow(fixture, 'Clube do Manolo');
    await chooseFile(fixture, pdf());

    expect(squash(byTest(el, 'nf-missing-address')?.textContent)).toContain(
      'A locadora precisa completar o endereço',
    );
    expect(squash(byTest(el, 'nf-field-address')?.textContent)).toContain(
      'Falta no cadastro da empresa',
    );
    expect(byTest(el, 'nf-copy-address')).toBeNull();
    expect((byTest(el, 'nf-send') as HTMLButtonElement).disabled).toBe(true);
    expect((byTest(el, 'nf-save') as HTMLButtonElement).disabled).toBe(true);
    (byTest(el, 'nf-save') as HTMLButtonElement).click();
    expect(api.attach).not.toHaveBeenCalled();
  });

  it('o 409 do servidor (endereço apagado entre a abertura e o envio) mostra a mensagem dele', async () => {
    const message = 'A empresa não tem endereço no cadastro. A nota não pode ser emitida.';
    api.attach.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message } })),
    );
    const { fixture, el } = await render();
    await tapRow(fixture, 'Clube do Manolo');
    await chooseFile(fixture, pdf());
    (byTest(el, 'nf-send') as HTMLButtonElement).click();
    await settle(fixture);
    expect(squash(byTest(el, 'nf-save-error')?.textContent)).toContain(message);
    expect(byTest(el, 'bottom-sheet')).not.toBeNull();
  });

  it('"Enviar para a locadora" anexa com send=true; sem PDF os dois botões ficam desligados', async () => {
    const { fixture, el } = await render();
    await tapRow(fixture, 'Clube do Manolo');
    const send = byTest(el, 'nf-send') as HTMLButtonElement;
    const save = byTest(el, 'nf-save') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(save.disabled).toBe(true);

    const file = pdf();
    await chooseFile(fixture, file);
    const number = byTest(el, 'nf-number') as HTMLInputElement;
    number.value = '15';
    number.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(squash(byTest(el, 'nf-file-name')?.textContent)).toBe('NFSe-15.pdf');

    (byTest(el, 'nf-send') as HTMLButtonElement).click();
    await settle(fixture);

    expect(api.attach).toHaveBeenCalledWith('p-1', { file, noteNumber: '15', send: true });
    expect(notify.success).toHaveBeenCalledWith('Nota enviada para financeiro@clube.example.');
    expect(api.list).toHaveBeenCalledTimes(2);
    await sheetLeaves(fixture);
    expect(byTest(el, 'bottom-sheet')).toBeNull();
  });

  it('"Salvar sem enviar" anexa com send=false', async () => {
    const { fixture, el } = await render();
    await tapRow(fixture, 'Clube do Manolo');
    const file = pdf();
    await chooseFile(fixture, file);

    (byTest(el, 'nf-save') as HTMLButtonElement).click();
    await settle(fixture);

    expect(api.attach).toHaveBeenCalledWith('p-1', { file, noteNumber: '', send: false });
    expect(notify.success).toHaveBeenCalledWith('Nota salva sem enviar.');
    await sheetLeaves(fixture);
    expect(byTest(el, 'bottom-sheet')).toBeNull();
  });

  it('arquivo que não é PDF é recusado antes de subir', async () => {
    const { fixture, el } = await render();
    await tapRow(fixture, 'Clube do Manolo');
    await chooseFile(fixture, new File(['x'], 'nota.png', { type: 'image/png' }));
    expect(byTest(el, 'nf-file-error')).not.toBeNull();
    expect((byTest(el, 'nf-send') as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem e-mail da locadora só dá para salvar', async () => {
    api.issueData.mockReturnValue(of({ ...ISSUE, recipientEmail: null }));
    const { fixture, el } = await render();
    await tapRow(fixture, 'Clube do Manolo');
    await chooseFile(fixture, pdf());
    expect(byTest(el, 'nf-no-recipient')).not.toBeNull();
    expect((byTest(el, 'nf-send') as HTMLButtonElement).disabled).toBe(true);
    expect((byTest(el, 'nf-save') as HTMLButtonElement).disabled).toBe(false);
  });

  it('linha enviada: tocar não abre a folha; o ⋮ tem as cinco ações do canvas', async () => {
    const { fixture, el } = await render();
    byTest(el, 'nf-tab-sent')!.click();
    await settle(fixture);
    await tapRow(fixture, 'Grão Locadora');
    expect(byTest(el, 'bottom-sheet')).toBeNull();

    const menu = await openKebab(fixture, 'Grão Locadora');
    const labels = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((i) =>
      squash(i.querySelector('span > span')?.textContent ?? i.textContent),
    );
    expect(labels).toEqual([
      'Baixar PDF',
      'Reenviar e-mail',
      'Trocar o PDF',
      'Ver fatura (abre o Stripe em nova aba)',
      'Marcar como cancelada',
    ]);
    expect(squash(byTest(menu, 'nf-act-resend')?.textContent)).toContain(
      'Enviada em 05/11 para contato@grao.example',
    );
    const invoice = byTest(menu, 'nf-act-invoice') as HTMLAnchorElement;
    expect(invoice.getAttribute('href')).toBe('https://dashboard.stripe.com/invoices/in_1GRAO');
    expect(invoice.target).toBe('_blank');
    expect(invoice.rel).toContain('noopener');
  });

  it('"Ver fatura" também na que falta nota, e some sem o id da Stripe', async () => {
    const noStripe = { ...SENT, stripeInvoiceId: null };
    api.list.mockImplementation(() => of({ summary: SUMMARY, items: [PENDING, noStripe] }));
    const { fixture } = await render();
    let menu = await openKebab(fixture, 'Clube do Manolo');
    expect((byTest(menu, 'nf-act-invoice') as HTMLAnchorElement).getAttribute('href')).toBe(
      'https://dashboard.stripe.com/invoices/in_1PEND',
    );
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button[aria-label="Ações da nota de Clube do Manolo"]')!
      .click();
    await settle(fixture);
    menu = await openKebab(fixture, 'Grão Locadora');
    expect(byTest(menu, 'nf-act-invoice')).toBeNull();
  });

  it('⋮ da enviada: Baixar PDF abre o visualizador, Reenviar chama o servidor, Trocar o PDF sobe o arquivo', async () => {
    const { fixture, el } = await render();
    byTest(el, 'nf-tab-sent')!.click();
    await settle(fixture);

    let menu = await openKebab(fixture, 'Grão Locadora');
    byTest(menu, 'nf-act-pdf')!.click();
    await settle(fixture);
    expect(preview.open).toHaveBeenCalledTimes(1);
    const request = preview.open.mock.calls[0][0] as { source: () => unknown; fileName: string };
    expect(request.fileName).toContain('nota-fiscal-13');
    request.source();
    expect(api.pdfUrl).toHaveBeenCalledWith('p-2');

    menu = await openKebab(fixture, 'Grão Locadora');
    byTest(menu, 'nf-act-resend')!.click();
    await settle(fixture);
    expect(api.resend).toHaveBeenCalledWith('p-2');
    expect(notify.success).toHaveBeenCalledWith('E-mail enviado para contato@grao.example.');

    menu = await openKebab(fixture, 'Grão Locadora');
    const replaceInput = byTest(el, 'nf-replace-input') as HTMLInputElement;
    const clicked = vi.spyOn(replaceInput, 'click').mockImplementation(() => undefined);
    byTest(menu, 'nf-act-replace')!.click();
    expect(clicked).toHaveBeenCalled();
    const file = pdf();
    Object.defineProperty(replaceInput, 'files', { value: [file], configurable: true });
    replaceInput.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(api.replacePdf).toHaveBeenCalledWith('p-2', file);
  });

  it('⋮ da enviada: "Marcar como cancelada" pede confirmação antes de chamar o servidor', async () => {
    const { fixture, el } = await render();
    byTest(el, 'nf-tab-sent')!.click();
    await settle(fixture);

    const menu = await openKebab(fixture, 'Grão Locadora');
    byTest(menu, 'nf-act-cancel')!.click();
    await settle(fixture);
    expect(api.cancel).not.toHaveBeenCalled();

    const dialog = el.ownerDocument.querySelector<HTMLElement>(
      '[role="dialog"], [role="alertdialog"]',
    );
    expect(squash(dialog?.textContent)).toContain(
      'Cancele a nota nº 13 de Grão Locadora no Emissor Nacional antes.',
    );
    const confirm = Array.from(dialog!.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => squash(b.textContent) === 'Marcar como cancelada',
    );
    confirm!.click();
    await settle(fixture);
    expect(api.cancel).toHaveBeenCalledWith('p-2');
    expect(notify.success).toHaveBeenCalledWith('Nota marcada como cancelada.');
  });

  it('desktop (≥ lg): painel ao lado da lista, vazio até escolher; a linha abre no painel, sem folha', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((q: string) => ({
        matches: q === '(min-width: 1024px)',
        media: q,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const { fixture, el } = await render();
    expect(byTest(el, 'nf-panel')).not.toBeNull();
    expect(byTest(el, 'nf-panel-empty')).not.toBeNull();
    // Nada de dados do Emissor (documento completo, auditado) sem o Dono escolher a linha.
    expect(api.issueData).not.toHaveBeenCalled();

    await tapRow(fixture, 'Clube do Manolo');

    expect(squash(byTest(el, 'nf-panel-title')?.textContent)).toBe('Nota de Clube do Manolo');
    expect(byTest(el, 'bottom-sheet')).toBeNull();
    expect(byTest(el, 'nf-field-document')).not.toBeNull();
  });

  it('pediu para enviar e o servidor devolveu SAVED (e-mail falhou): avisa, não diz "enviada"', async () => {
    api.attach.mockReturnValue(of({ ...PENDING, status: 'SAVED' }));
    const { fixture, el } = await render();
    await tapRow(fixture, 'Clube do Manolo');
    await chooseFile(fixture, pdf());
    (byTest(el, 'nf-send') as HTMLButtonElement).click();
    await settle(fixture);
    expect(notify.warning).toHaveBeenCalledWith(
      'Nota salva, mas o e-mail não saiu. Use Reenviar no menu.',
    );
    expect(notify.success).not.toHaveBeenCalled();
    await sheetLeaves(fixture);
  });

  it('Reenviar com 503 (e-mail falhou) mostra a mensagem do servidor', async () => {
    const message = 'O e-mail não pôde ser enviado agora. Tente de novo em alguns minutos.';
    api.resend.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 503, error: { message } })),
    );
    const { fixture, el } = await render();
    byTest(el, 'nf-tab-sent')!.click();
    await settle(fixture);
    const menu = await openKebab(fixture, 'Grão Locadora');
    byTest(menu, 'nf-act-resend')!.click();
    await settle(fixture);
    expect(notify.error).toHaveBeenCalledWith(message);
    expect(notify.success).not.toHaveBeenCalled();
  });

  describe('sem nota_fiscal.gerir (só leitura)', () => {
    beforeEach(() => {
      granted = new Set<AdminCapabilityCode>(['ver']);
    });

    it('a lista aparece, mas tocar na que falta nota não abre nada', async () => {
      const { fixture, el } = await render();
      expect(squash(byTest(el, 'nf-list')?.textContent)).toContain('Clube do Manolo');
      await tapRow(fixture, 'Clube do Manolo');
      expect(byTest(el, 'bottom-sheet')).toBeNull();
      expect(api.issueData).not.toHaveBeenCalled();
    });

    it('o ⋮ fica só com "Ver fatura"; sem o id da Stripe a linha nem tem ⋮', async () => {
      const noStripe = { ...SENT, companyName: 'Flaza', paymentId: 'p-3', stripeInvoiceId: null };
      api.list.mockImplementation(() => of({ summary: SUMMARY, items: [PENDING, SENT, noStripe] }));
      const { fixture, el } = await render();
      for (const name of ['Clube do Manolo', 'Grão Locadora']) {
        const menu = await openKebab(fixture, name);
        const items = Array.from(menu.querySelectorAll('[role="menuitem"]'));
        expect(
          items.map((i) => i.getAttribute('data-testid')),
          name,
        ).toEqual(['nf-act-invoice']);
        el.querySelector<HTMLButtonElement>(
          `button[aria-label="Ações da nota de ${name}"]`,
        )!.click();
        await settle(fixture);
      }
      expect(el.querySelector('button[aria-label="Ações da nota de Flaza"]')).toBeNull();
    });

    it('desktop: o painel diz que é só leitura', async () => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn((q: string) => ({
          matches: q === '(min-width: 1024px)',
          media: q,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      );
      const { el } = await render();
      expect(byTest(el, 'nf-panel-read-only')).not.toBeNull();
      expect(byTest(el, 'nf-panel-empty')).toBeNull();
    });

    it('a folha/painel de emissão, se aberta, não mostra anexar, enviar nem salvar', async () => {
      const fixture = TestBed.createComponent(ServiceInvoiceIssue);
      fixture.componentRef.setInput('item', PENDING);
      fixture.componentRef.setInput('canManage', false);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(byTest(el, 'nf-field-document')).not.toBeNull();
      for (const id of ['nf-send', 'nf-save', 'nf-file-input', 'nf-number']) {
        expect(byTest(el, id), id).toBeNull();
      }
      expect(byTest(el, 'nf-read-only')).not.toBeNull();
    });
  });
});

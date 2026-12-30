import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DocumentPreviewService } from '../../../components/document-preview/document-preview.service';
import { BillingService } from '../../../services/billing.service';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { BillingInvoice } from '../../../types/billing.types';
import { BillingInvoices } from './billing-invoices';

/**
 * Fatura de 10/12/2026: a cobrança de novembro, ainda nos preços antigos de multas (os novos de
 * `SubscriptionExtraCharges.Kind` valem a partir do mês de 2027-01). A tela só mostra o que veio.
 */
const invoice = (over: Partial<BillingInvoice> = {}): BillingInvoice => ({
  ref: 'in_1',
  number: 'A1-0001',
  createdAt: '2026-12-10T13:00:00',
  amountCents: 13190,
  status: 'PAID',
  cardBrand: 'visa',
  cardLast4: '4242',
  pdfUrl: 'https://stripe.example/in_1.pdf',
  hostedUrl: 'https://stripe.example/in_1',
  serviceInvoiceAvailable: true,
  lines: [
    { kind: 'PLAN', description: 'Plano Pro', quantity: 1, amountCents: 10000 },
    {
      kind: 'FINES_FREQUENCY_BIWEEKLY',
      description: 'Multas automáticas: quinzenal',
      quantity: 10,
      amountCents: 2900,
    },
    { kind: 'FINES_MANUAL_LOOKUP', description: 'Consulta avulsa', quantity: 1, amountCents: 290 },
  ],
  ...over,
});

describe('BillingInvoices (FEAT-0598)', () => {
  let openExternal: ReturnType<typeof vi.fn>;
  let previewOpen: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    openExternal = vi.fn();
    previewOpen = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: ExternalNavigationService, useValue: { openExternal } },
        { provide: DocumentPreviewService, useValue: { open: previewOpen } },
        { provide: BillingService, useValue: { serviceInvoiceUrl: vi.fn() } },
      ],
    });
  });

  const render = (invoices: BillingInvoice[], payable = false) => {
    const fixture = TestBed.createComponent(BillingInvoices);
    fixture.componentRef.setInput('invoices', invoices);
    fixture.componentRef.setInput('loaded', true);
    fixture.componentRef.setInput('description', 'Plano Pro · mensal');
    fixture.componentRef.setInput('payable', payable);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const all = (id: string) =>
      Array.from(el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
    return { fixture, el, q, all };
  };

  it('a row opens the invoice with its Stripe items, the total, Nota fiscal and PDF', () => {
    const { fixture, q, all } = render([invoice()]);
    expect(q('inv-detail')).toBeNull();
    all('inv-row')[0].click();
    fixture.detectChanges();
    const lines = all('inv-line').map((l) => [
      l.querySelector('dt')?.textContent?.trim(),
      l.querySelector('dd')?.textContent?.trim(),
    ]);
    expect(lines).toEqual([
      ['Plano Pro', 'R$ 100,00'],
      ['Multas automáticas: quinzenal, 10 carros conferidos', 'R$ 29,00'],
      ['Consulta avulsa', 'R$ 2,90'],
    ]);
    expect(q('inv-detail')?.textContent).toContain('Total pago');
    expect(q('inv-detail-total')?.textContent?.trim()).toBe('R$ 131,90');
    expect(q('inv-note')).not.toBeNull();

    q('inv-pdf')!.click();
    expect(openExternal).toHaveBeenCalledWith('https://stripe.example/in_1.pdf');
    q('inv-note')!.click();
    expect(previewOpen).toHaveBeenCalledTimes(1);
  });

  it('invoice on the new fines prices: each line shows the Stripe amount', () => {
    const { fixture, q, all } = render([
      invoice({
        ref: 'in_2',
        createdAt: '2027-02-10T13:00:00',
        amountCents: 23290,
        lines: [
          { kind: 'PLAN', description: 'Plano Pro', quantity: 1, amountCents: 10000 },
          {
            kind: 'FINES_FREQUENCY_BIWEEKLY',
            description: 'Multas automáticas: quinzenal',
            quantity: 10,
            amountCents: 12900,
          },
          {
            kind: 'FINES_MANUAL_LOOKUP',
            description: 'Consulta avulsa',
            quantity: 1,
            amountCents: 390,
          },
        ],
      }),
    ]);
    all('inv-row')[0].click();
    fixture.detectChanges();
    expect(all('inv-line').map((l) => l.querySelector('dd')?.textContent?.trim())).toEqual([
      'R$ 100,00',
      'R$ 129,00',
      'R$ 3,90',
    ]);
    expect(q('inv-detail-total')?.textContent?.trim()).toBe('R$ 232,90');
  });

  it('old invoice without lines: total only, and the PDF is still there', () => {
    const { fixture, q, all } = render([
      invoice({ lines: undefined, serviceInvoiceAvailable: false }),
    ]);
    all('inv-row')[0].click();
    fixture.detectChanges();
    expect(all('inv-line')).toHaveLength(0);
    expect(q('inv-detail-total')?.textContent?.trim()).toBe('R$ 131,90');
    expect(q('inv-note')).toBeNull();
    expect(q('inv-pdf')?.textContent?.trim()).toBe('Baixar PDF');
  });

  it.each([
    ['CANCELLED', 'Nota fiscal cancelada'],
    ['NOT_ISSUED', 'Nota fiscal ainda não emitida'],
    [undefined, undefined],
  ])('sem nota para baixar (%s): a folha diz %s', (serviceInvoiceState, said) => {
    const { fixture, q, all } = render([
      invoice({ serviceInvoiceAvailable: false, serviceInvoiceState }),
    ]);
    all('inv-row')[0].click();
    fixture.detectChanges();
    expect(q('inv-note-state')?.textContent?.trim()).toBe(said);
  });

  it('desktop table: "Itens" summarises the lines, falls back to the plan description', () => {
    const { el } = render([invoice(), invoice({ ref: 'in_0', lines: [] })]);
    const cells = Array.from(el.querySelectorAll('[data-testid=invoices-table] tbody tr')).map(
      (tr) => tr.querySelectorAll('td')[1].textContent?.trim(),
    );
    expect(cells).toEqual(['Plano + multas quinzenal + 1 avulsa3 itens', 'Plano Pro · mensal']);
  });

  it('open invoice: "Pagar" only when payable, and the sheet hands it to the page', () => {
    const open = invoice({ status: 'OPEN', ref: 'in_open' });
    const blocked = render([open], false);
    expect(blocked.q('inv-pay')).toBeNull();

    const r = render([open], true);
    const pay = vi.fn();
    r.fixture.componentInstance.pay.subscribe(pay);
    r.all('inv-row')[0].click();
    r.fixture.detectChanges();
    expect(r.q('inv-detail')?.textContent).toContain('Total');
    r.q('inv-detail-pay')!.click();
    r.fixture.detectChanges();
    expect(pay).toHaveBeenCalledTimes(1);
    expect(r.q('inv-detail')).toBeNull();
  });

  it('"Ver todas" lists every invoice and a row there opens its sheet', () => {
    const many = [1, 2, 3, 4].map((n) => invoice({ ref: `in_${n}` }));
    const { fixture, q, all } = render(many);
    expect(all('inv-row')).toHaveLength(3);
    q('invoices-all')!.click();
    fixture.detectChanges();
    expect(all('inv-row')).toHaveLength(7);
    all('inv-row')[6].click();
    fixture.detectChanges();
    expect(all('inv-row')).toHaveLength(3);
    expect(q('inv-detail')).not.toBeNull();
  });

  it('focus goes back to "Ver todas" when the invoice opened from that sheet closes', () => {
    const many = [1, 2, 3, 4].map((n) => invoice({ ref: `in_${n}` }));
    const { fixture, q, all } = render(many);
    const allButton = q('invoices-all')!;
    allButton.click();
    fixture.detectChanges();
    all('inv-row')[6].click();
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { closeDetail(): void }).closeDetail();
    fixture.detectChanges();
    expect(q('inv-detail')).toBeNull();
    expect(document.activeElement).toBe(allButton);
  });

  it('open invoice: the Stripe pay page first, then the PDF; paid: PDF first', () => {
    const open = render([invoice({ status: 'OPEN' })]);
    open.all('inv-row')[0].click();
    open.fixture.detectChanges();
    const openDocs = open.all('inv-hosted').concat(open.all('inv-pdf'));
    expect(openDocs).toHaveLength(2);
    const order = Array.from(
      open.el.querySelectorAll<HTMLElement>('[data-testid="inv-hosted"], [data-testid="inv-pdf"]'),
    ).map((b) => b.dataset['testid']);
    expect(order).toEqual(['inv-hosted', 'inv-pdf']);
    open.q('inv-hosted')!.click();
    expect(openExternal).toHaveBeenLastCalledWith('https://stripe.example/in_1');

    const paid = render([invoice()]);
    paid.all('inv-row')[0].click();
    paid.fixture.detectChanges();
    const paidOrder = Array.from(
      paid.el.querySelectorAll<HTMLElement>('[data-testid="inv-hosted"], [data-testid="inv-pdf"]'),
    ).map((b) => b.dataset['testid']);
    expect(paidOrder).toEqual(['inv-pdf', 'inv-hosted']);
    expect(paid.q('inv-hosted')?.textContent?.trim()).toBe('Ver fatura');
  });

  it('only the pay page: one "Ver fatura" button', () => {
    const r = render([invoice({ status: 'OPEN', pdfUrl: null })]);
    r.all('inv-row')[0].click();
    r.fixture.detectChanges();
    expect(r.q('inv-pdf')).toBeNull();
    expect(r.q('inv-hosted')?.textContent?.trim()).toBe('Ver fatura');
  });

  describe('visual novo (FEAT-0844)', () => {
    beforeEach(() => TestBed.configureTestingModule({ providers: [provideUiNextOn()] }));

    const openMenu = (r: ReturnType<typeof render>, index = 0): HTMLElement[] => {
      r.el.querySelectorAll<HTMLElement>('app-actions-menu button')[index].click();
      r.fixture.detectChanges();
      return Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    };

    it('uma lista só, com a data, como foi paga e o valor; a tabela sai', () => {
      const { q, all } = render([invoice(), invoice({ ref: 'in_0', status: 'OPEN' })]);
      expect(q('invoices-table')).toBeNull();
      const rows = all('inv-row').map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
      expect(rows[0]).toContain('10/12/2026');
      expect(rows[0]).toContain('Paga no Visa 4242');
      expect(rows[0]).toContain('R$ 131,90');
      expect(rows[1]).toContain('Em aberto');
    });

    it('os três pontos guardam Ver itens, recibo, fatura e nota fiscal', () => {
      const r = render([invoice()], true);
      const items = openMenu(r);
      expect(items.map((item) => item.textContent?.trim())).toEqual([
        'Ver itens',
        'Baixar recibo',
        'Ver fatura',
        'Nota fiscal',
      ]);
      items[1].click();
      expect(openExternal).toHaveBeenLastCalledWith('https://stripe.example/in_1.pdf');
    });

    it('a nota fiscal abre no visualizador de documentos', () => {
      const items = openMenu(render([invoice()]));
      items.at(-1)!.click();
      expect(previewOpen).toHaveBeenCalledTimes(1);
    });

    it('fatura em aberto: Pagar vem primeiro e só quando dá para pagar', () => {
      const open = invoice({ status: 'OPEN', serviceInvoiceAvailable: false });
      const r = render([open], true);
      const pay = vi.fn();
      r.fixture.componentInstance.pay.subscribe(pay);
      const items = openMenu(r);
      expect(items[0].textContent?.trim()).toBe('Pagar');
      items[0].click();
      expect(pay).toHaveBeenCalledTimes(1);
      r.fixture.destroy();
      expect(openMenu(render([open], false))[0].textContent?.trim()).toBe('Ver itens');
    });

    it('sem fatura: diz que não há, e "Ver todas" não aparece', () => {
      const { q } = render([]);
      expect(q('invoices-list')?.textContent?.trim()).toBe('Nenhuma fatura ainda.');
      expect(q('invoices-all')).toBeNull();
    });
  });
});

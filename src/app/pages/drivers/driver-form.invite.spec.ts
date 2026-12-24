import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubMedia } from '../../components/core/bottom-sheet/sheet.testing';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverForm } from './driver-form';
import { NotificationService } from '../../services/notification.service';
import { environment } from '../../../environments/environment';
import { openSaved, savedMoment } from '../../components/core/result-sheet/saved-moment.testing';

const API = environment.apiUrl;
const byUrl = (url: string) => (r: { url: string }) => r.url === url;
const DRIVERS = `${API}/drivers`;
const VALID_CPF = '52998224725';

const driverResponse = (extra: Record<string, unknown> = {}) => ({
  id: 'drv-1',
  contact: { email: 'joao@example.com', phone: '11987654321' },
  registrationStatus: 'PENDING_ONBOARDING',
  ...extra,
});

describe.each(LOOKS)('DriverForm - register and invite ($look)', ({ next }) => {
  let harness: RouterTestingHarness;
  let backend: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    // No computador a data é digitada; no celular ela abre o calendário da folha.
    if (next) stubMedia('64rem');
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next),
        provideRouter([
          { path: 'motoristas/novo', component: DriverForm },
          { path: 'motoristas/:id/editar', component: DriverForm },
          { path: 'motoristas/:id', children: [] },
          { path: 'motoristas', children: [] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
    await router.navigateByUrl('/motoristas/novo');
    harness.detectChanges();
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => dom().textContent?.replace(/\s+/g, ' ') ?? '';
  const toasts = () => TestBed.inject(NotificationService).notifications();

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  /** The input a label points to, found by the label text. */
  function labelled(label: string): HTMLInputElement {
    const tag = Array.from(dom().querySelectorAll('label')).find((el) => el.textContent?.trim().startsWith(label));
    const input = tag && dom().querySelector<HTMLInputElement>(`#${tag.htmlFor}`);
    if (!input) throw new Error(`no field labelled ${label}`);
    return input;
  }

  async function type(el: HTMLInputElement | HTMLSelectElement, value: string): Promise<void> {
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    await settle();
  }
  const byId = <T extends HTMLElement>(id: string) => dom().querySelector(`#${id}`) as T;

  async function fillMinimum(email = 'joao@example.com'): Promise<void> {
    await type(labelled('Nome completo'), 'João da Silva');
    if (email) await type(labelled('E-mail'), email);
    await type(byId('motorista-phone'), '11987654321');
    await type(byId('motorista-doc-valor'), VALID_CPF);
  }

  async function fillAddress(): Promise<void> {
    await type(byId('motorista-cep'), '01001-000');
    await type(labelled('Rua'), 'Praça da Sé');
    await type(labelled('Bairro'), 'Sé');
    await type(labelled('Cidade'), 'São Paulo');
    await type(byId('motorista-uf'), 'SP');
  }

  async function fillLicense(): Promise<void> {
    await type(byId('motorista-cnh'), 'A1B2C3D4E5F');
    await type(byId('motorista-categoria'), 'B');
    await type(byId('motorista-vencimento'), '2099-12-31');
  }

  async function submit(): Promise<void> {
    (dom().querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await settle();
  }

  function postBody(): Record<string, unknown> {
    return backend.expectOne((r) => r.method === 'POST' && r.url === DRIVERS).request.body as Record<string, unknown>;
  }

  describe('form', () => {
    it('explains the invite: info banner and the e-mail helper', () => {
      if (next) {
        // The banner became one line under each block it spoke about.
        expect(text()).toContain('O convite para o aplicativo vai para este e-mail.');
        expect(text()).toContain('O motorista também pode completar no primeiro acesso.');
        expect(text()).toContain('A CNH só é pedida na hora de alugar.');
        return;
      }
      expect(dom().querySelector('[data-testid="invite-info"]')?.textContent).toContain(
        'O motorista receberá um convite por e-mail e pode completar o endereço no primeiro acesso. A CNH é necessária para alugar: preencha agora para criar o aluguel sem parar.',
      );
      expect(text()).toContain('O convite de acesso será enviado para este e-mail');
    });

    it('no longer offers the linked-user-id field', () => {
      expect(text()).not.toContain('ID do usuário');
      expect(dom().querySelector('#motorista-user-id')).toBeNull();
    });

    it('requires the contact e-mail: nothing is sent without it', async () => {
      await fillMinimum('');
      await submit();
      backend.expectNone((r) => r.method === 'POST');
      expect(text()).toContain('Informe o e-mail.');
    });

    it('registers with ONLY the minimum when CNH, address and RG are left empty (partial payload, no userId)', async () => {
      await fillMinimum();
      await submit();
      const body = postBody();
      expect(body).toEqual({
        name: 'João da Silva',
        contact: { email: 'joao@example.com', phone: '11987654321' },
        status: 'AVAILABLE',
        document: { type: 'CPF', value: VALID_CPF },
        thirdPartyContacts: [],
      });
      expect('userId' in body).toBe(false);
    });

    it('sends the complete payload (address + CNH + RG) when everything is filled, still without userId', async () => {
      await fillMinimum();
      await type(byId('motorista-rg'), '123456789');
      await fillAddress();
      await fillLicense();
      await submit();
      const body = postBody();
      expect(body['address']).toEqual({
        street: 'Praça da Sé',
        number: null,
        complement: null,
        district: 'Sé',
        cep: '01001-000',
        city: 'São Paulo',
        uf: 'SP',
      });
      expect(body['licenseNumber']).toBe('A1B2C3D4E5F');
      expect(body['licenseCategory']).toBe('B');
      expect(body['licenseExpiry']).toBe('2099-12-31');
      expect(body['rg']).toBe('123456789');
      expect('userId' in body).toBe(false);
    });

    it('keeps each block empty-or-complete: a lone CEP or a lone CNH number blocks the submit', async () => {
      await fillMinimum();
      await type(byId('motorista-cep'), '01001-000');
      await submit();
      backend.expectNone((r) => r.method === 'POST');
      expect(text()).toContain('Informe a rua.');

      await type(byId('motorista-cep'), '');
      await type(byId('motorista-cnh'), 'A1B2C3D4E5F');
      await submit();
      backend.expectNone((r) => r.method === 'POST');
      expect(text()).toContain('Informe a data de vencimento.');
      expect(text()).toContain('Selecione a categoria.');
    });
  });

  /**
   * The `*` and `aria-required` come from the same `required` input of the field, so
   * `aria-required` on the control is the measurable proxy for the visible asterisk.
   */
  describe('required marks of the optional blocks (address, CNH)', () => {
    // The shared date field shows the `*` without `aria-required`.
    const marked = (el: HTMLElement) =>
      el.getAttribute('aria-required') === 'true' ||
      (el instanceof HTMLInputElement && el.type === 'date' && !!el.labels?.[0]?.textContent?.includes('*'));
    const address = () => [
      byId<HTMLInputElement>('motorista-cep'),
      labelled('Rua'),
      labelled('Bairro'),
      labelled('Cidade'),
      byId<HTMLSelectElement>('motorista-uf'),
    ];
    const license = () => [
      byId<HTMLInputElement>('motorista-cnh'),
      byId<HTMLSelectElement>('motorista-categoria'),
      byId<HTMLInputElement>('motorista-vencimento'),
    ];

    it('registering: no mark on an untouched block; the CNH says it is needed to rent', () => {
      expect(address().map(marked)).toEqual([false, false, false, false, false]);
      expect(license().map(marked)).toEqual([false, false, false]);
      const copy = next
        ? 'Opcional. O motorista também pode completar no primeiro acesso.'
        : 'Opcional agora. Se começar, preencha os campos marcados.';
      expect(dom().querySelector('[data-testid="address-optional-hint"]')?.textContent?.trim()).toBe(copy);
      expect(dom().querySelector('[data-testid="cnh-optional-hint"]')).toBeNull();
      expect(dom().querySelector('[data-testid="cnh-required-hint"]')?.textContent?.trim()).toBe(
        next
          ? 'Pode cadastrar sem. A CNH só é pedida na hora de alugar.'
          : 'Necessária para alugar: número, categoria e validade.',
      );
    });

    it('filling only the CEP marks CEP, Rua, Bairro, Cidade and UF; clearing it removes the marks', async () => {
      await type(byId('motorista-cep'), '01001-000');
      expect(address().map(marked)).toEqual([true, true, true, true, true]);
      expect(license().map(marked)).toEqual([false, false, false]);

      await type(byId('motorista-cep'), '');
      expect(address().map(marked)).toEqual([false, false, false, false, false]);
    });

    it('starting the CNH block (any field) marks all three; clearing it removes the marks', async () => {
      await type(byId('motorista-categoria'), 'B');
      expect(license().map(marked)).toEqual([true, true, true]);
      expect(address().map(marked)).toEqual([false, false, false, false, false]);

      await type(byId('motorista-categoria'), '');
      expect(license().map(marked)).toEqual([false, false, false]);

      await type(byId('motorista-cnh'), 'A1B2C3D4E5F');
      expect(license().map(marked)).toEqual([true, true, true]);
      await type(byId('motorista-cnh'), '');
      expect(license().map(marked)).toEqual([false, false, false]);
    });

    it('a started block that blocks the submit shows the mark on every field it names', async () => {
      await fillMinimum();
      await type(byId('motorista-cep'), '01001-000');
      await submit();
      backend.expectNone((r) => r.method === 'POST');
      expect(text()).toContain('Informe a rua.');
      expect(marked(labelled('Rua'))).toBe(true);
    });

    // Trava no aluguel (08/12): editing follows the registering rule — empty blocks are optional.
    it('editing: empty address, CNH and RG are not marked (optional, like registering); no helper line', async () => {
      await router.navigateByUrl('/motoristas/drv-1/editar');
      harness.detectChanges();
      backend.expectOne(byUrl(`${DRIVERS}/drv-1`)).flush(
        driverResponse({
          name: 'João da Silva',
          rg: null,
          document: { type: 'CPF', value: VALID_CPF },
          address: null,
          licenseNumber: null,
          licenseCategory: null,
          licenseExpiry: null,
          status: 'AVAILABLE',
        }),
      );
      await settle();
      expect(address().map(marked)).toEqual([false, false, false, false, false]);
      expect(license().map(marked)).toEqual([false, false, false]);
      expect(marked(byId('motorista-rg'))).toBe(false);
      expect(dom().querySelector('[data-testid="address-optional-hint"]')).toBeNull();
      expect(dom().querySelector('[data-testid="cnh-optional-hint"]')).toBeNull();
    });
  });

  describe('invite outcome', () => {
    async function register(invite: Record<string, unknown> | undefined): Promise<void> {
      await fillMinimum();
      await submit();
      backend
        .expectOne((r) => r.method === 'POST' && r.url === DRIVERS)
        .flush(driverResponse(invite ? { invite } : {}));
      await settle();
    }

    async function openRecord(): Promise<void> {
      openSaved(next);
      await settle();
    }

    it('PENDING: success toast with the e-mail and goes to the driver', async () => {
      await register({ status: 'PENDING', inviteId: 'inv-1', emailDelivery: 'QUEUED' });
      if (next) expect(savedMoment()!.textContent).toMatch(/Convite enviado\s*joao@example\.com/);
      else {
        expect(toasts().map((t) => [t.kind, t.message])).toContainEqual([
          'success',
          'Motorista cadastrado. Convite enviado para joao@example.com.',
        ]);
      }
      await openRecord();
      expect(router.url).toBe('/motoristas/drv-1');
    });

    describe('with the accept link (acceptUrl)', () => {
      const LINK = 'https://mycarshub.app.br/convite/tok_drv42';
      const sentArea = () => dom().querySelector<HTMLElement>('[data-testid="invite-sent"]');

      it('PENDING + acceptUrl: stays on a share panel instead of leaving', async () => {
        await register({ status: 'PENDING', inviteId: 'inv-1', emailDelivery: 'QUEUED', acceptUrl: LINK });

        expect(router.url).toBe('/motoristas/novo');
        // No visual novo o painel já diz isso: o aviso por cima repetia a frase.
        expect(toasts().map((t) => t.message)).toEqual(
          next ? [] : ['Motorista cadastrado. Convite enviado para joao@example.com.'],
        );
        const area = sentArea();
        expect(area?.textContent).toContain('Motorista cadastrado e convite enviado');
        expect(area?.textContent).toContain('Convite enviado para joao@example.com.');
        expect(area?.querySelector<HTMLInputElement>('[data-share-link]')?.value).toBe(LINK);
        expect(area?.querySelector('[data-copy-link]')?.textContent).toContain('Copiar link');
        const wa = area?.querySelector<HTMLAnchorElement>('a[data-whatsapp-link]');
        expect(wa?.getAttribute('href')?.startsWith('https://wa.me/?text=')).toBe(true);
        expect(new URL(wa?.getAttribute('href') ?? '').searchParams.get('text')).toContain(LINK);
        expect(wa?.getAttribute('rel')).toContain('noopener');
        expect(dom().querySelector('form')).toBeNull();
      });

      it('the panel keeps the registration title and names the link once', async () => {
        await register({ status: 'PENDING', inviteId: 'inv-1', acceptUrl: LINK });

        expect(dom().querySelector('h1')?.textContent?.trim()).toBe(next ? 'Novo motorista' : 'Editar motorista');
        expect(sentArea()?.textContent?.match(/Link do convite/g)).toHaveLength(next ? 1 : 2);
        expect(labelled('Link do convite').value).toBe(LINK);
        expect(sentArea()?.querySelector('[role="status"]')?.textContent).toContain(
          'Motorista cadastrado e convite enviado',
        );
      });

      it('Concluir goes where a registration without a link goes, and drops the link', async () => {
        await register({ status: 'PENDING', inviteId: 'inv-1', acceptUrl: LINK });
        expect(dom().innerHTML).toContain('tok_drv42');

        (dom().querySelector('[data-testid="invite-sent-done"]') as HTMLButtonElement).click();
        await settle();

        expect(router.url).toBe('/motoristas/drv-1');
        expect(dom().innerHTML).not.toContain('tok_drv42');
      });

      it('the link is never written to storage', async () => {
        await register({ status: 'PENDING', inviteId: 'inv-1', acceptUrl: LINK });

        const stored = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage });
        expect(stored).not.toContain('tok_drv42');
      });

      it.each([
        ['absent (older backend)', { status: 'PENDING', inviteId: 'inv-1' }],
        ['null', { status: 'PENDING', inviteId: 'inv-1', acceptUrl: null }],
        ['blank', { status: 'PENDING', inviteId: 'inv-1', acceptUrl: '   ' }],
      ])('PENDING with acceptUrl %s keeps today: toast and straight to the driver', async (_name, invite) => {
        await register(invite);

        expect(sentArea()).toBeNull();
        expect(toasts().map((t) => t.message)).toEqual(
          next ? [] : ['Motorista cadastrado. Convite enviado para joao@example.com.'],
        );
        await openRecord();
        expect(router.url).toBe('/motoristas/drv-1');
      });

      it('FAILED never shows a link, even if one came along', async () => {
        await register({ status: 'FAILED', inviteId: 'inv-9', code: 'INVITE_NOT_CREATED', acceptUrl: LINK });
        expect(sentArea()).toBeNull();
        expect(dom().innerHTML).not.toContain('tok_drv42');
        expect(dom().querySelector('[data-testid="resend-invite"]')).not.toBeNull();
      });
    });

    it('FAILED without an invite id: warning with the reason, stays here, points to Membros (no resend)', async () => {
      await register({ status: 'FAILED', code: 'INVITE_DUPLICATE' });
      expect(router.url).toBe('/motoristas/novo');
      expect(dom().querySelector('[role="alert"]')?.textContent).toContain(
        'Motorista cadastrado, mas o convite não foi enviado (já existe um convite pendente para este e-mail).',
      );
      expect(dom().querySelector('h1')?.textContent?.trim()).toBe(next ? 'Novo motorista' : 'Editar motorista');
      expect(dom().querySelector('[data-testid="invite-from-members"]')).not.toBeNull();
      expect(dom().querySelector('[data-testid="resend-invite"]')).toBeNull();
      expect(dom().querySelector('form')).toBeNull();
    });

    it.each([
      ['INVITE_DUPLICATE', 'já existe um convite pendente para este e-mail'],
      ['INVITE_ALREADY_MEMBER', 'esta pessoa já faz parte da empresa'],
      ['INVITE_PENDING_LIMIT_REACHED', 'o limite de convites pendentes da empresa foi atingido'],
      ['INVITE_SUPPORT_SESSION', 'convites não são enviados durante uma sessão de suporte'],
      ['INVITE_RATE_LIMITED', 'muitos convites em pouco tempo, aguarde um minuto'],
      ['SOMETHING_NEW', 'motivo não identificado'],
    ])('refused code %s reads as "%s"', async (code, reason) => {
      await register({ status: 'FAILED', code });
      expect(text()).toContain(`Motorista cadastrado, mas o convite não foi enviado (${reason}).`);
    });

    it('FAILED with an invite id offers "Reenviar convite" through the existing resend endpoint', async () => {
      await register({ status: 'FAILED', inviteId: 'inv-9', code: 'INVITE_NOT_CREATED' });
      (dom().querySelector('[data-testid="resend-invite"]') as HTMLButtonElement).click();
      await settle();
      const req = backend.expectOne(byUrl(`${API}/invites/resend/inv-9`));
      expect(req.request.method).toBe('POST');
      req.flush('', { status: 200, statusText: 'OK' });
      await settle();
      expect(toasts().map((t) => t.message)).toContain('Convite reenviado.');
      expect(router.url).toBe('/motoristas/drv-1');
    });

    it('a failed resend keeps the screen and says why', async () => {
      await register({ status: 'FAILED', inviteId: 'inv-9', code: 'INVITE_NOT_CREATED' });
      (dom().querySelector('[data-testid="resend-invite"]') as HTMLButtonElement).click();
      await settle();
      backend
        .expectOne(byUrl(`${API}/invites/resend/inv-9`))
        .flush({ message: 'Convite não pode ser reenviado.' }, { status: 400, statusText: 'Bad Request' });
      await settle();
      expect(router.url).toBe('/motoristas/novo');
      expect(text()).toContain('Convite não pode ser reenviado.');
    });

    it('NOT_SENT: neutral note, no warning', async () => {
      await register({ status: 'NOT_SENT', code: 'INVITE_ALREADY_MEMBER' });
      if (next) expect(savedMoment()!.textContent).toContain('Nenhum convite foi enviado');
      else {
        expect(toasts().map((t) => [t.kind, t.message])).toContainEqual([
          'info',
          'Motorista cadastrado. Nenhum convite foi enviado: ele já tem acesso a esta empresa.',
        ]);
      }
      await openRecord();
      expect(router.url).toBe('/motoristas/drv-1');
    });

    it('a response without the invite part (older backend) keeps the plain toast', async () => {
      await register(undefined);
      expect(toasts().map((t) => t.message)).toEqual(next ? [] : ['Motorista salvo.']);
      await openRecord();
      expect(router.url).toBe('/motoristas/drv-1');
    });
  });

  describe('edit', () => {
    it('loads a PENDING_ONBOARDING driver (null address/CNH) and the PUT never carries userId', async () => {
      await router.navigateByUrl('/motoristas/drv-1/editar');
      harness.detectChanges();
      backend.expectOne(byUrl(`${DRIVERS}/drv-1`)).flush(
        driverResponse({
          name: 'João da Silva',
          rg: null,
          userId: 'u-1',
          document: { type: 'CPF', value: VALID_CPF },
          address: null,
          licenseNumber: null,
          licenseCategory: null,
          licenseExpiry: null,
          status: 'AVAILABLE',
        }),
      );
      await settle();
      expect(text()).not.toContain('ID do usuário');

      await type(byId('motorista-rg'), '123456789');
      await fillAddress();
      await fillLicense();
      await submit();
      const put = backend.expectOne((r) => r.method === 'PUT' && r.url === `${DRIVERS}/drv-1`);
      expect('userId' in (put.request.body as object)).toBe(false);
      expect((put.request.body as Record<string, unknown>)['licenseNumber']).toBe('A1B2C3D4E5F');
      put.flush(driverResponse({ registrationStatus: 'COMPLETE' }));
    });
  });
});

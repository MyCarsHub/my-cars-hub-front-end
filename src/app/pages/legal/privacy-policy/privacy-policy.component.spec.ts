import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { INVITE_ONBOARDING_TOKEN_KEY } from '../../../services/invite-onboarding-token.store';
import { RETURN_AFTER_LOGIN_KEY } from '../../../services/session.service';
import { THEME_STORAGE_KEY } from '../../../services/theme.service';
import { SIGNUP_PROFILE_KEY } from '../../google-login/login-mode';
import { PENDING_INVITE_TOKEN_KEY } from '../../invites/invite-session';
import { LP_CTA_KEY } from '../../../utils/landing-click';
import { ONBOARDING_DRAFT_PREFIX } from '../../onboarding/components/step-account-draft';
import { CREATE_DRAFT_PREFIX } from '../../rentals/rental-create/create-draft';
import { PrivacyPolicyComponent } from './privacy-policy.component';
import { ADD_COMPANY_RETURN_KEY } from '../../../services/add-company-return-note';
import { ACQUISITION_KEY } from '../../../services/acquisition-source.service';
import { CHECKOUT_PENDING_KEY, CHECKOUT_PLAN_CODE_KEY } from '../../../services/billing.service';
import { ConsentService } from '../../../services/consent.service';

/**
 * A secao 7 da politica AFIRMAVA que o produto nao usa cookies nem Google
 * Analytics. No minuto em que a tag entrou, essa frase virou falsa — num
 * documento que existe exatamente para dizer ao titular o que se faz com os
 * dados dele. Estes testes prendem a versao verdadeira, nas DUAS linguas.
 */
describe('PrivacyPolicyComponent — secao de cookies (GA4)', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        ConsentService,
      ],
    });
    const suffix = lang === 'en' ? '?lang=en' : '';
    const harness = await RouterTestingHarness.create(`/politica-de-privacidade${suffix}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  beforeEach(() => {
    localStorage.clear();
    (window as unknown as { gtag: unknown }).gtag = vi.fn();
  });

  afterEach(() => {
    localStorage.clear();
    delete (window as unknown as { gtag?: unknown }).gtag;
  });

  it('PT: nao afirma mais que nao usa cookies', async () => {
    const text = await visit('pt');

    expect(text).not.toContain('não usa cookies');
    expect(text).not.toContain('não temos Google Analytics');
  });

  it('PT: diz que usa GA4, que grava cookie e que depende de aceite', async () => {
    const text = await visit('pt');

    expect(text).toContain('Google Analytics 4');
    expect(text).toContain('cookie');
    expect(text).toContain('só é gravado se você aceitar');
  });

  it('PT: oferece caminho real de revogacao', async () => {
    const text = await visit('pt');

    expect(text).toContain('rever minha escolha de cookies');
  });

  /** O documento nao pode prometer menos do que o produto faz, nem mais. */
  it('PT: diz que revogar APAGA os cookies ja gravados', async () => {
    const text = await visit('pt');

    expect(text).toContain('apaga os cookies que o Google Analytics já tinha gravado');
  });

  it('EN: nao afirma mais que nao usa cookies', async () => {
    const text = await visit('en');

    expect(text).not.toContain('does not use cookies');
    expect(text).not.toContain('no Google Analytics,');
  });

  it('EN: diz que usa GA4, que grava cookie e que depende de aceite', async () => {
    const text = await visit('en');

    expect(text).toContain('Google Analytics 4');
    expect(text).toContain('cookie');
    expect(text).toContain('is only stored if you accept it');
  });

  it('EN: oferece caminho real de revogacao', async () => {
    const text = await visit('en');

    expect(text).toContain('review my cookie choice');
  });

  it('EN: diz que revogar APAGA os cookies ja gravados', async () => {
    const text = await visit('en');

    expect(text).toContain('deletes the cookies Google Analytics had already stored');
  });

  /** A revogacao tem de ACONTECER, nao so estar escrita. */
  it('PT: descreve a origem guardada, onde, por quanto tempo e para quem', async () => {
    const text = await visit('pt');

    expect(text).toContain('acquisitionSource');
    expect(text).toContain('utm_source');
    expect(text).toContain('?ref=');
    expect(text).toContain('nunca o endereço completo');
    expect(text).toContain('localStorage por até 90 dias');
    expect(text).toContain('sessionStorage e some quando você fecha a aba');
    expect(text).toContain('registrada na empresa enquanto ela existir');
  });

  it('EN: descreve a origem guardada, onde, por quanto tempo e para quem', async () => {
    const text = await visit('en');

    expect(text).toContain('acquisitionSource');
    expect(text).toContain('?ref=');
    expect(text).toContain('never the full address');
    expect(text).toContain('localStorage for up to 90 days');
    expect(text).toContain('sessionStorage and is gone when you close the tab');
    expect(text).toContain('recorded on the company for as long as it exists');
  });

  it('o botao de revogar devolve o consentimento para indeciso', async () => {
    localStorage.setItem('analyticsConsent', 'granted');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        ConsentService,
      ],
    });
    const harness = await RouterTestingHarness.create('/politica-de-privacidade');
    harness.detectChanges();

    const button = (harness.fixture.nativeElement as HTMLElement).querySelector(
      '.legal-inline-button',
    ) as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    button!.click();

    expect(localStorage.getItem('analyticsConsent')).toBeNull();
    expect(TestBed.inject(ConsentService).undecided()).toBe(true);
  });

  /** Ponta a ponta pelo botao da propria politica: o cookie tem de sumir. */
  it('o botao da politica apaga o cookie do GA, provado relendo', async () => {
    document.cookie = '_ga=GA1.1.999; path=/';
    localStorage.setItem('analyticsConsent', 'granted');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        ConsentService,
      ],
    });
    const harness = await RouterTestingHarness.create('/politica-de-privacidade');
    harness.detectChanges();

    (
      (harness.fixture.nativeElement as HTMLElement).querySelector(
        '.legal-inline-button',
      ) as HTMLButtonElement
    ).click();

    expect(document.cookie).not.toContain('_ga=');
  });
});

/**
 * A secao 6 descreve o envio do contrato mascarado a Anthropic. Ela nao pode prometer mais
 * do que o produto faz: desde 17/11 o mascarador cobre nomes e enderecos QUANDO os identifica,
 * mas um nome sem rotulo nem documento ao lado pode passar; e a Anthropic guarda por ate 30 dias. Estes testes prendem as frases que, se sumirem, tornam a politica falsa.
 */
describe('PrivacyPolicyComponent — secao de IA (Ajustar o meu contrato)', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        ConsentService,
      ],
    });
    const suffix = lang === 'en' ? '?lang=en' : '';
    const harness = await RouterTestingHarness.create(`/politica-de-privacidade${suffix}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  it('PT: nomeia a Anthropic, a sede e a transferencia do art. 33', async () => {
    const text = await visit('pt');

    expect(text).toContain('Anthropic, PBC');
    expect(text).toContain('San Francisco');
    expect(text).toContain('art. 33 da LGPD');
  });

  it('PT: diz o que NAO e mascarado, o prazo de 30 dias e que nao treina', async () => {
    const text = await visit('pt');

    expect(text).toContain('mascara, quando os identifica, os nomes de pessoas e de empresas, os endereços');
    expect(text).toContain(
      'Limite do mascaramento: um nome escrito sem rótulo nem documento ao lado pode não ser reconhecido e ir em claro',
    );
    expect(text).not.toContain('Não são mascarados: nomes de pessoas');
    expect(text).toContain('30 dias');
    expect(text).toContain('não é usado para treinar modelos de IA');
  });

  it('PT: diz que o recurso e opcional e como revogar', async () => {
    const text = await visit('pt');

    expect(text).toContain('é opcional');
    expect(text).toContain('sem IA');
    expect(text).toContain('Descartar arquivo');
  });

  it('EN: nomeia a Anthropic, o que nao e mascarado e o prazo', async () => {
    const text = await visit('en');

    expect(text).toContain('Anthropic, PBC');
    expect(text).toContain('masks, when it identifies them, names of people and companies');
    expect(text).toContain(
      'Masking limit: a name written without a label or a document next to it may not be recognized',
    );
    expect(text).not.toContain('Not masked: names of people');
    expect(text).toContain('30 days');
    expect(text).toContain('is not used to train AI models');
    expect(text).toContain('LGPD art. 33');
  });

  it('alteracoes: aviso de mudanca material por e-mail OU video no Instagram, nas duas linguas', async () => {
    expect(await visit('pt')).toContain(
      'avisar por e-mail ou por vídeo de anúncio no Instagram da MyCarsHub',
    );
    expect(await visit('en')).toContain(
      'notify you by email or by an announcement video on the MyCarsHub Instagram',
    );
  });

  it('o indice das duas linguas lista a secao nova', async () => {
    expect(await visit('pt')).toContain('Análise de contrato com IA');
    expect(await visit('en')).toContain('Contract analysis with AI');
  });
});

/**
 * Captura de acessos por hora (admin home v2, B10): a política tem de dizer o que é guardado, o
 * que NÃO é, quem vê e o prazo. Se a frase sumir, a captura passa a não ter aviso.
 */
describe('PrivacyPolicyComponent — uso da plataforma (acessos por hora)', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        ConsentService,
      ],
    });
    const suffix = lang === 'en' ? '?lang=en' : '';
    const harness = await RouterTestingHarness.create(`/politica-de-privacidade${suffix}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  it('PT: contagem sem IP; ações com IP em código e aparelho; visto por conta; os dois prazos', async () => {
    const text = await visit('pt');
    expect(text).toContain('2.5 Uso da plataforma');
    expect(text).toContain('identificador interno do usuário, a hora e quantos minutos');
    // O "sem IP" vale só para a contagem por hora: o registro de ações guarda IP em código e aparelho.
    expect(text).toContain('Nela não guardamos endereço IP');
    expect(text).not.toContain('Não guardamos endereço IP');
    expect(text).toContain('código calculado a partir do endereço IP');
    expect(text).toContain('tipo de aparelho e navegador');
    // Os tops nomeados existem: a política não pode dizer "só agregados".
    expect(text).toContain('vê esses dados por conta e por empresa (quem usou, quanto e em que horas)');
    expect(text).not.toContain('só aparecem, agregados');
    expect(text).toContain('apagada automaticamente 90 dias depois; o registro de ações, depois de 2 anos');
    expect(text).toContain('A contagem de acessos por hora (seção 2.5) é apagada automaticamente após 90 dias, e o registro de ações, após 2 anos');
  });

  it('EN: the same promises', async () => {
    const text = await visit('en');
    expect(text).toContain('2.5 Platform usage');
    expect(text).toContain('It does not keep the IP address');
    expect(text).not.toContain('We do not keep the IP address');
    expect(text).toContain('code computed from the IP address');
    expect(text).toContain('per account and per company (who used it, how much and at what hours)');
    expect(text).not.toContain('shown, aggregated');
    expect(text).toContain('deleted automatically after 90 days; the action log, after 2 years');
    expect(text).toContain('and the action log after 2 years');
  });
});

/**
 * Revisão de 2026-12-12: a política dizia 14 ângulos (o carro passou a 18 com as diagonais
 * da V186), banco no Brasil (o projeto Supabase de produção é us-east-1), e-mail pelo Gmail
 * (produção envia pelo Resend), "não coletamos RG" (o cadastro do motorista tem RG) e não
 * citava a busca de multas nem os proprietários. Estes testes prendem a versão verdadeira.
 */
describe('PrivacyPolicyComponent — revisão de 2026-12-12', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        ConsentService,
      ],
    });
    const suffix = lang === 'en' ? '?lang=en' : '';
    const harness = await RouterTestingHarness.create(`/politica-de-privacidade${suffix}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  it('PT: data da revisão', async () => {
    expect(await visit('pt')).toContain('Última atualização: 2027-01-01');
  });

  it('PT: roteiro de fotos real (carro 18, moto 12 + 2 opcionais)', async () => {
    const text = await visit('pt');
    expect(text).not.toContain('14 ângulos');
    expect(text).toContain('18 fotos obrigatórias para carro');
    expect(text).toContain('12 obrigatórias e 2 opcionais para moto');
  });

  it('PT: busca de multas manda só placa e RENAVAM à Direct Data', async () => {
    const text = await visit('pt');
    expect(text).toContain('Direct Data');
    expect(text).toContain('placa e RENAVAM');
    expect(text).toContain('Nenhum CPF ou CNPJ é enviado');
    // O provedor recebe só PLACA e RENAVAM (DirectDataFineLookupProvider): a UF não vai.
    expect(text).not.toContain('UF da placa');
    expect(text).toContain('Carro sem RENAVAM cadastrado não é consultado');
    expect(text).toContain('um serviço pago');
  });

  it('PT: multa ao motorista (2.8) e extrato do proprietário com chave Pix mascarada', async () => {
    const text = await visit('pt');
    expect(text).toContain('2.8 Multas, inventário e notas');
    expect(text).toContain('estava com o carro na data da infração');
    expect(text).toContain('pela conta Asaas da própria locadora');
    expect(text).toContain('o e-mail leva o nome e a chave Pix mascarada, e nunca o CPF');
    expect(text).toContain('o dinheiro do proprietário nunca passa pelo MyCarsHub');
    expect(text).toContain('as datas do aluguel em andamento');
    expect(text).toContain('a situação da conferência dos itens do carro');
  });

  it('PT e EN: BrasilAPI na lista de provedores, só com o CNPJ (FIX-0948)', async () => {
    const pt = await visit('pt');
    expect(pt).toContain('BrasilAPI');
    expect(pt).toContain('Preencher os dados da empresa a partir do cadastro público de CNPJ');
    const en = await visit('en');
    expect(en).toContain('BrasilAPI');
    expect(en).toContain('Filling in company data from the public CNPJ registry');
  });

  it('PT: proprietários, com a locadora controladora e o MyCarsHub operador', async () => {
    const text = await visit('pt');
    expect(text).toContain('Proprietários de veículos');
    expect(text).toContain('a locadora é a controladora e o MyCarsHub atua como operador');
  });

  it('PT: área do proprietário (2.6) e o que ele vê do motorista (2.2)', async () => {
    const text = await visit('pt');
    expect(text).toContain('Área do proprietário.');
    expect(text).toContain('entra com a conta Google ou com o CPF mais um código enviado ao e-mail do convite');
    expect(text).not.toContain('com Google ou CPF)');
    expect(text).toContain('chave Pix e endereço (opcional)');
    expect(text).toContain('CPF, CNPJ, chave Pix e endereço são criptografados em repouso');
    expect(text).toContain('nome do motorista');
    expect(text).toContain('só aparecem para o proprietário se a locadora ligar essa opção');
  });

  it('EN: owner area (2.6) and what the owner sees of the driver (2.2)', async () => {
    const text = await visit('en');
    expect(text).toContain('Owner area.');
    expect(text).toContain('with their Google account or with their CPF plus a code sent to the invite email');
    expect(text).toContain('Pix key and address are encrypted at rest');
    expect(text).toContain("driver's name");
  });

  it('PT: hospedagem, e-mail e cobrança como estão em produção', async () => {
    const text = await visit('pt');
    expect(text).not.toContain('sa-east-1');
    expect(text).toContain('Estados Unidos (us-east-1)');
    expect(text).toContain('Resend');
    expect(text).not.toContain('Gmail SMTP');
    expect(text).toContain('conta Asaas da própria locadora');
    expect(text).toContain('Assinatura do MyCarsHub');
    expect(text).not.toContain('Não coletamos RG');
  });

  it('PT: localização da foto e Mapbox', async () => {
    const text = await visit('pt');
    expect(text).toContain('Mapbox');
    expect(text).toContain('90 dias depois do fim do aluguel');
  });

  it('EN: the same facts', async () => {
    const text = await visit('en');
    expect(text).toContain('Last updated: 2027-01-01');
    expect(text).not.toContain('14 standardized angles');
    expect(text).toContain('18 required photos for cars');
    expect(text).toContain('12 required and 2 optional for motorcycles');
    expect(text).toContain('Direct Data');
    expect(text).toContain('plate and RENAVAM');
    expect(text).toContain('No CPF or CNPJ is sent');
    expect(text).not.toContain("plate's state");
    expect(text).toContain('A car without a RENAVAM on file is not looked up');
    expect(text).toContain('2.8 Fines, inventory and notes');
    expect(text).toContain('the email carries the name and the masked Pix key, and never the CPF');
    expect(text).toContain('Vehicle owners');
    expect(text).toContain('the rental company is the controller and MyCarsHub acts as processor');
    expect(text).not.toContain('sa-east-1');
    expect(text).toContain('United States (us-east-1)');
    expect(text).toContain('Resend');
    expect(text).not.toContain('Gmail SMTP');
    expect(text).toContain("rental company's own Asaas account");
    expect(text).toContain('Mapbox');
    expect(text).toContain('90 days after the rental ends');
  });
});

describe('PrivacyPolicyComponent — prestação de contas por e-mail ao proprietário', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
        ConsentService,
      ],
    });
    const suffix = lang === 'en' ? '?lang=en' : '';
    const harness = await RouterTestingHarness.create(`/politica-de-privacidade${suffix}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  it('PT: o e-mail leva só o nome do motorista, com ou sem convite, e o proprietário pode pedir para parar', async () => {
    const text = await visit('pt');
    expect(text).toContain('prestação de contas por e-mail');
    expect(text).toContain('só o nome do motorista');
    expect(text).toContain('tenha ele sido convidado para a área do proprietário ou não');
    expect(text).toContain('pedir à locadora para não receber mais esses e-mails');
  });

  it('PT: mantém o endereço do proprietário e o código por e-mail da área do proprietário', async () => {
    const text = await visit('pt');
    expect(text).toContain('chave Pix e endereço (opcional)');
    expect(text).toContain('CPF mais um código enviado ao e-mail do convite');
  });

  it('EN: only the driver name, invited or not, and the owner can ask to stop', async () => {
    const text = await visit('en');
    expect(text).toContain('payout statement by email');
    expect(text).toContain('only the name of the driver');
    expect(text).toContain('whether or not they were invited to the owner area');
    expect(text).toContain('ask the rental company to stop these emails');
  });
});

/**
 * Revisão de 2026-12-23: a política dizia que a Vercel só recebia arquivos estáticos (a chamada
 * `/api/v1` do site passa por ela, ver `vercel.json`), que não havia outra medição além do Google
 * Analytics (ver `utils/vercel-analytics.ts`) e que o CPF do proprietário era obrigatório.
 */
describe('PrivacyPolicyComponent — Vercel e documento do proprietário', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    const suffix = lang === 'en' ? '?lang=en' : '';
    const harness = await RouterTestingHarness.create(`/politica-de-privacidade${suffix}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  it('PT: a Vercel recebe dados em trânsito e conta visitas', async () => {
    const text = await visit('pt');
    expect(text).not.toContain('apenas arquivos estáticos');
    expect(text).toContain('Em trânsito, os dados que o site envia ao backend e recebe dele');
    expect(text).toContain('contagem de visitas (Vercel Web Analytics, seção 8)');
  });

  it('PT: diz que o Vercel Web Analytics não depende do aceite, não grava cookie e o que sai do endereço', async () => {
    const text = await visit('pt');
    expect(text).not.toContain('Além do Google Analytics, não usamos outros trackers');
    expect(text).toContain('não depende da sua escolha de cookies');
    expect(text).toContain('não grava cookie no seu navegador');
    expect(text).toContain('retiramos do endereço da página');
    expect(text).toContain('identificador interno de um cadastro');
    expect(text).toContain('Fora o Google Analytics e o Vercel Web Analytics');
  });

  it('PT e EN: a transferência internacional cita a Vercel e o WhatsApp', async () => {
    expect(await visit('pt')).toContain('(Supabase, Stripe, Google, Resend, Render, Vercel, Mapbox, Anthropic e WhatsApp)');
    expect(await visit('en')).toContain('(Supabase, Stripe, Google, Resend, Render, Vercel, Mapbox, Anthropic and WhatsApp)');
  });

  it('PT: proprietário com CPF ou CNPJ', async () => {
    const text = await visit('pt');
    expect(text).toContain('nome, CPF ou CNPJ, pelo menos um dos dois, telefone');
    expect(text).not.toContain('CPF (obrigatório)');
  });

  it('EN: the same facts', async () => {
    const text = await visit('en');
    expect(text).not.toContain('static assets only');
    expect(text).toContain('In transit, the data the site sends to the backend and receives from it');
    expect(text).toContain('visit counting (Vercel Web Analytics, section 8)');
    expect(text).not.toContain('Apart from Google Analytics, we use no other trackers');
    expect(text).toContain('does not depend on your cookie choice');
    expect(text).toContain('stores no cookie in your browser');
    expect(text).toContain('we remove from the page address');
    expect(text).toContain('internal identifier of a record');
    expect(text).toContain('Other than Google Analytics and Vercel Web Analytics');
    expect(text).toContain('name, CPF or CNPJ, at least one of the two, phone');
    expect(text).not.toContain('CPF (required)');
  });
});

/**
 * As frases corrigidas em 23/12, cada uma conferida no codigo: `public/gtag-init.js`, a V112 do
 * back (RLS sem policy), o cliente do Asaas, o `CepService` e as chaves de storage do app.
 */
describe('PrivacyPolicyComponent — frases conferidas com o código', () => {
  async function visit(lang: 'pt' | 'en'): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'politica-de-privacidade', component: PrivacyPolicyComponent }]),
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    const harness = await RouterTestingHarness.create(`/politica-de-privacidade?lang=${lang}`);
    harness.detectChanges();
    return ((harness.fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  }

  const PT = [
    'o Row Level Security (RLS) bloqueia o acesso direto às tabelas. Quem separa os dados de cada empresa é o nosso servidor',
    'Nome, CPF/CNPJ, e-mail, telefone, endereço, valores e datas do motorista cobrado',
    'O CEP digitado e, como o pedido sai do seu navegador, o endereço IP',
    'No login com Google, nome e e-mail. Só depois do aceite de cookies, os dados de visita do Google Analytics (seção 8)',
    'o Google Analytics nem é carregado: ele não grava nada e nada é enviado a ele',
    'desliga o Google Analytics na hora',
    'Esse registro só a equipe do MyCarsHub vê',
    'vão para as ferramentas de visita: a Vercel e, só se você aceitar os cookies, o Google',
    'podem ter o seu nome, CPF, CNPJ e telefone',
    'Recebe também o idioma, o tamanho da tela, o tempo em cada página e um código aleatório, guardado no cookie, que reconhece este navegador.',
    'Registra ainda quando você começa a preencher um formulário, e pode registrar quando o envia: o identificador e o nome interno do formulário e do primeiro campo usado, o tipo e a posição desse campo, o número de campos e o domínio de destino. O que você digita nos campos e o texto dos botões não são enviados.',
    'campanha do link de chegada, só com cookies aceitos (ga4Campaign)',
  ];
  const EN = [
    "Row Level Security (RLS) blocks direct access to the tables. What separates each company's data is our server",
    'Name, CPF/CNPJ, email, phone, address, amounts and dates of the driver being charged',
    'The postal code typed and, since the request leaves from your browser, the IP address',
    'When signing in with Google, name and email. Only after cookies are accepted, the Google Analytics visit data (section 8)',
    'Google Analytics is not even loaded: it stores nothing and nothing is sent to it',
    'turns Google Analytics off right away',
    'Only the MyCarsHub team sees this record',
    'go to the visit tools: Vercel and, only if you accept cookies, Google',
    'may hold your name, CPF, CNPJ and phone',
    'It also receives the language, the screen size, the time on each page and a random code, kept in the cookie, that recognises this browser.',
    'It also records when you start filling in a form, and may record when you submit it: the identifier and internal name of the form and of the first field used, the type and position of that field, the number of fields and the destination domain. What you type in the fields and the text of the buttons are not sent.',
    'campaign of the arrival link, only with cookies accepted (ga4Campaign)',
  ];
  /** Fornecedores conferidos com o servidor: só entra o que o código envia hoje. */
  const SUPPLIERS = {
    pt: [
      'Os provedores que contratamos tratam os dados conforme os contratos e termos de cada serviço. As consultas públicas e gratuitas (BrasilAPI, ViaCEP e tabela FIPE) recebem só o que está nesta tabela.',
      'Nome e e-mail do signatário e o PDF do contrato, com os dados que estão nele, como CPF e endereço',
      'Acesso de suporte: usado só no navegador da nossa equipe, quando ela entra na conta de uma locadora para ajudar (impersonationAdminToken, impersonation, impersonationAdminContext).',
    ],
    en: [
      'The providers we hire handle the data under the contracts and terms of each service. The free public lookups (BrasilAPI, ViaCEP and the FIPE table) receive only what is in this table.',
      "Signer's name and email and the contract PDF, with the data in it, such as CPF and address",
      "Support access: used only in our team's browser, when it enters a rental company's account to help (impersonationAdminToken, impersonation, impersonationAdminContext).",
    ],
  };
  const FIPE_ROW = {
    pt: ['Tabela FIPE (Parallelum)', 'Só marca, modelo e ano, sem placa nem pessoa', 'Mostrar o valor de referência do veículo', 'Brasil'],
    en: ['FIPE table (Parallelum)', 'Only make, model and year, with no plate or person', "Showing the vehicle's reference value", 'Brazil'],
  };
  /** O botão do detalhe do motorista (`driver-hero.ts`), a mensagem de cobrança (`whatsapp-charge.ts`) e o envio do convite (`invite-share.service.ts`). */
  const WHATSAPP_ROW = {
    pt: [
      'WhatsApp (Meta)',
      'O telefone do motorista, só quando alguém da locadora toca no botão de WhatsApp. Quando a pessoa abre a conversa com a mensagem de cobrança pronta, vão também o primeiro nome do motorista, o que está sendo cobrado, o modelo e a placa do carro, o vencimento, o valor, o link de pagamento, se houver, e o nome da empresa. O link do convite e o nome da empresa, quando alguém envia o convite por lá.',
      'Abrir a conversa',
      'EUA',
    ],
    en: [
      'WhatsApp (Meta)',
      "The driver's phone, only when someone from the rental company taps the WhatsApp button. When that person opens the conversation with the ready payment message, it also carries the driver's first name, what is being charged, the car's model and plate, the due date, the amount, the payment link, if there is one, and the company name. The invite link and the company name, when someone sends the invite through WhatsApp.",
      'Opening the conversation',
      'USA',
    ],
  };
  const GONE = {
    pt: ['obrigados por contrato', 'PDF do contrato + nome', 'garantindo que cada empresa', 'consentimento negado por padrão', 'não é enviada a terceiros', 'authToken'],
    en: ['contractually required', 'Contract PDF + signer', 'ensuring each company', 'consent denied by default', 'it is not sent to third parties', 'authToken'],
  };

  it.each([['pt', PT], ['en', EN]] as const)('%s: diz o que o código faz, e não o que dizia', async (lang, sentences) => {
    const text = await visit(lang);
    for (const sentence of sentences) expect(text).toContain(sentence);
    for (const old of GONE[lang]) expect(text).not.toContain(old);
  });

  it.each(['pt', 'en'] as const)('%s: fornecedores, com a tabela FIPE e o WhatsApp na lista', async (lang) => {
    const text = await visit(lang);
    for (const sentence of SUPPLIERS[lang]) expect(text).toContain(sentence);
    const rows = Array.from(document.querySelectorAll('.legal-table tbody tr'), (row) =>
      Array.from(row.querySelectorAll('td'), (cell) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
    expect(rows).toContainEqual(FIPE_ROW[lang]);
    expect(rows).toContainEqual(WHATSAPP_ROW[lang]);
  });

  it.each(['pt', 'en'] as const)('%s: lista as chaves que o app grava no navegador', async (lang) => {
    const text = await visit(lang);
    for (const key of [
      'token', 'userCompanies', 'selectedCompanyId', 'selectedRole', 'features', 'authMethod',
      'onboardingCompleted', 'tourSeen', RETURN_AFTER_LOGIN_KEY, PENDING_INVITE_TOKEN_KEY,
      INVITE_ONBOARDING_TOKEN_KEY, SIGNUP_PROFILE_KEY, ONBOARDING_DRAFT_PREFIX, CREATE_DRAFT_PREFIX, 'rentalDraft',
      'contractAiDraftId', 'contractAiDecisions', 'contractAiBlocks',
      CHECKOUT_PENDING_KEY, CHECKOUT_PLAN_CODE_KEY, ADD_COMPANY_RETURN_KEY, 'fineLookupBatch',
      'ga4Campaign', LP_CTA_KEY, 'tipsLater', 'mch:paywall-shown', 'mch:past-due-later',
      'rental-detail', 'analyticsConsent', THEME_STORAGE_KEY, 'mch:tips-off',
      'mch:tips-replay', 'firstVehicleSkipped', 'ga4Conversion', ACQUISITION_KEY,
    ]) {
      expect(text, key).toContain(key);
    }
  });

  it.each(['pt', 'en'] as const)('%s: não fala mais do sorteio da página inicial', async (lang) => {
    const text = await visit(lang);
    expect(text).not.toMatch(/mch:lp(?!-cta)/);
    expect(text).not.toMatch(/sorteada|drawn for you/);
    expect(text).not.toMatch(/versão da página inicial|version of the home page/);
  });

  it.each([
    [
      'pt',
      'Na visita ao login, podemos acrescentar de qual página pública do site você veio e em que parte dela clicou.',
      'clique em uma página pública do site (mch:lp-cta)',
    ],
    [
      'en',
      'On the login visit, we may add which public page of the site you came from and which part of it you clicked.',
      'click on a public page of the site (mch:lp-cta)',
    ],
  ] as const)('%s: diz o que a medição do clique faz de verdade', async (lang, sent, stored) => {
    const text = await visit(lang);
    expect(text).toContain(sent);
    expect(text).toContain(stored);
  });

  it.each(['pt', 'en'] as const)('%s: não lista mais o plano escolhido', async (lang) => {
    expect(await visit(lang)).not.toMatch(/planIntent|plano escolhido|chosen plan/);
  });

  it.each([
    [
      'pt',
      'Pode receber também o CPF ou CNPJ e o endereço de quem assina',
      '2.9 Motorista com carro próprio',
      'usado na nota fiscal do plano',
      'continua guardado depois que a conta é excluída',
      'O código do CPF (seção 2.9) fica também depois dela.',
      'o Dono e o Gerenciador veem o histórico da empresa: o que cada pessoa fez e quando',
      'veem dados de motoristas e de aluguéis conforme o acesso que receberam',
    ],
    [
      'en',
      "It may also receive the subscriber's CPF or CNPJ and address",
      '2.9 Drivers with their own car',
      "used on the plan's service invoice",
      'is kept after the account is deleted',
      'The CPF code (section 2.9) is kept after that too.',
      'the Owner and the Manager see the company history: what each person did and when',
      'see driver and rental data according to the access they were given',
    ],
  ] as const)('%s: motorista com carro próprio, Stripe e quem vê o histórico', async (lang, ...facts) => {
    const text = await visit(lang);
    for (const fact of facts) expect(text).toContain(fact);
  });
});

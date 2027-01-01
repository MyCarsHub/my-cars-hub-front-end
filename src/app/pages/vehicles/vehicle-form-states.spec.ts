import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { VehicleForm } from './vehicle-form';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const VEHICLE = {
  id: 'v1',
  plate: 'ABC1D23',
  type: 'CAR',
  brand: 'Fiat',
  model: 'Mobi',
  hodometer: 1000,
  yearManufacture: 2022,
  yearModel: 2022,
};

interface Blocks {
  toggleIpva(): void;
  toggleInsurance(): void;
  toggleFinancing(): void;
}

let fixture: ComponentFixture<VehicleForm>;
afterEach(() => fixture.nativeElement.remove());

function open(id: string | null, query: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideUiNextOn(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap(id ? { id } : {}),
            queryParamMap: convertToParamMap(query),
          },
        },
      },
    ],
  });
  fixture = TestBed.createComponent(VehicleForm);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  fixture.detectChanges();
  return {
    el,
    blocks: fixture.componentInstance as unknown as Blocks,
    refresh: () => fixture.detectChanges(),
    answer: (vehicle: Record<string, unknown> = {}) => {
      TestBed.inject(HttpTestingController)
        .expectOne((r) => r.url.endsWith('/vehicles/v1'))
        .flush({ ...VEHICLE, ...vehicle });
      fixture.detectChanges();
    },
    save: () => {
      el.querySelector('form')?.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    },
    banner: () => el.querySelector('app-alert-banner')?.textContent?.trim() ?? '',
    focused: () =>
      document.activeElement?.closest(
        'app-ipva-installments-fields, app-insurance-form-fields, app-financing-form-fields',
      )?.tagName,
  };
}

describe('VehicleForm: aviso e foco no mesmo problema', () => {
  it('seguro e financiamento incompletos: fala do primeiro da tela e o foco vai para ele', () => {
    const form = open('v1');
    form.answer();
    form.blocks.toggleInsurance();
    form.blocks.toggleFinancing();
    form.refresh();
    form.save();
    expect(form.banner()).toContain('campos do seguro');
    expect(form.focused()).toBe('APP-INSURANCE-FORM-FIELDS');
  });

  it('com o IPVA incompleto também, o primeiro é ele', () => {
    const form = open('v1');
    form.answer();
    form.blocks.toggleIpva();
    form.blocks.toggleFinancing();
    form.refresh();
    form.save();
    expect(form.banner()).toContain('campos do IPVA');
    expect(form.focused()).toBe('APP-IPVA-INSTALLMENTS-FIELDS');
  });
});

describe('VehicleForm: estados da página', () => {
  it('1º carro: sem voltar no topo nem na barra, só o "Pular por enquanto"', () => {
    const { el } = open(null, { ativacao: '1' });
    expect(el.querySelector('app-back-link')).toBeNull();
    expect(TestBed.inject(DockStore).back()).toBeNull();
    expect(TestBed.inject(DockStore).footerBack()).toBe(true);
    expect(el.querySelector('[data-back]')).toBeNull();
    expect(el.querySelector('[data-activation-skip]')).not.toBeNull();
  });

  it('1º carro: a barra de etapas é a do app, em verde, com o passo pelo nome', () => {
    const bar = open(null, { ativacao: '1' }).el.querySelector('app-step-progress')!;
    expect(bar.textContent).toContain('Passo 2 de 2: Cadastrar o 1º carro');
    expect(bar.textContent).toContain('50% concluído');
    expect(bar.classList.contains('rc-evo--list')).toBe(false);
    expect(bar.getAttribute('aria-valuetext')).toBe('Passo 2 de 2: Cadastrar o 1º carro');
  });

  it('enquanto o carro não chega: o esqueleto dos cartões, anunciado e sem "Carregando"', () => {
    const form = open('v1');
    const loading = form.el.querySelector('app-vehicle-form-loading')!;
    expect(loading.getAttribute('aria-busy')).toBe('true');
    expect(loading.querySelectorAll('.animate-pulse').length).toBeGreaterThan(4);
    expect(form.el.textContent).not.toContain('Carregando');
    form.answer();
    expect(form.el.querySelector('app-vehicle-form-loading')).toBeNull();
  });

  it('vendido: aviso pintado, campos e foto apagados e sem ação na foto', () => {
    const form = open('v1');
    form.answer({ sale: { id: 's1', buyerName: 'Maria', saleDate: '2026-08-20' } });
    const notice = form.el.querySelector('app-alert-banner[data-sold-notice]')!;
    expect(notice.textContent).toContain('Veículo vendido em 20/08/2026');
    expect(notice.textContent).toContain('desfaça a venda');
    const board = form.el.querySelector('app-vehicle-form-board')!;
    expect(board.className).toContain(':disabled]:opacity-60');
    const enabled = board.querySelectorAll('input:enabled:not([type="file"]), select:enabled');
    expect(enabled).toHaveLength(0);
    for (const field of board.querySelectorAll<HTMLButtonElement>('.cf-f, .ss-f'))
      expect(field.disabled).toBe(true);
  });

  it('vendido com tudo preenchido: o Resumo não diz que pode alugar', () => {
    const complete = { renavam: '00000000000', chassis: '9BWTESTE000000000', plateUf: 'SP' };
    const pending = (sale?: object) => {
      const form = open('v1');
      form.answer({ ...complete, sale });
      return form.el.querySelector('[data-summary-pending]')!.textContent!;
    };
    expect(pending()).toContain('Nenhum. Pode alugar e buscar multas.');
    fixture.nativeElement.remove();
    TestBed.resetTestingModule();
    const sold = pending({ id: 's1', buyerName: 'Maria', saleDate: '2026-08-20' });
    expect(sold).toContain('Nenhum');
    expect(sold).not.toContain('Pode alugar');
  });

  it('seguro e financiamento abertos: as colunas seguem o cartão, não a janela', () => {
    const form = open('v1');
    form.answer();
    form.blocks.toggleInsurance();
    form.blocks.toggleFinancing();
    form.refresh();
    for (const block of ['app-insurance-form-fields', 'app-financing-form-fields']) {
      const host = form.el.querySelector(block)!;
      expect(host.className).toContain('next:@container');
      expect(host.firstElementChild!.className).toContain('next:grid-cols-1 next:@lg:grid-cols-2');
    }
  });

  it('um fundo só: Marca e Modelo seguem o que o formulário define', () => {
    const el = open(null).el;
    const board = el.querySelector('app-vehicle-form-board')!;
    expect(board.className).toContain('[--field-fill:var(--color-surface-muted)]');
    expect(board.querySelector('app-primary-input input')!.className).toContain('--field-fill');
  });

  it('fora do 1º carro o voltar continua', () => {
    expect(open(null).el.querySelector('app-back-link')).not.toBeNull();
  });

  it('o dono do documento ocupa a linha inteira da grade, qualquer que seja a largura dela', () => {
    const form = open('v1');
    form.answer();
    expect(form.el.querySelector('[data-document-owner]')!.classList).toContain('col-span-full');
  });
});

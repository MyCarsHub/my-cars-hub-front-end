import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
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

function open(next: boolean, id: string | null, query: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [
      ...lookProviders(next),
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

describe.each(LOOKS)('VehicleForm: aviso e foco no mesmo problema ($look)', ({ next }) => {
  it('seguro e financiamento incompletos: fala do primeiro da tela e o foco vai para ele', () => {
    const form = open(next, 'v1');
    form.answer();
    form.blocks.toggleInsurance();
    form.blocks.toggleFinancing();
    form.refresh();
    form.save();
    expect(form.banner()).toContain(next ? 'campos do seguro' : 'campos do financiamento');
    expect(form.focused()).toBe(next ? 'APP-INSURANCE-FORM-FIELDS' : 'APP-FINANCING-FORM-FIELDS');
  });

  it('com o IPVA incompleto também, o primeiro é ele', () => {
    const form = open(next, 'v1');
    form.answer();
    form.blocks.toggleIpva();
    form.blocks.toggleFinancing();
    form.refresh();
    form.save();
    expect(form.banner()).toContain('campos do IPVA');
    expect(form.focused()).toBe('APP-IPVA-INSTALLMENTS-FIELDS');
  });
});

describe('VehicleForm no visual novo', () => {
  it('1º carro: sem voltar no topo nem na barra, só o "Pular por enquanto"', () => {
    const { el } = open(true, null, { ativacao: '1' });
    expect(el.querySelector('app-back-link')).toBeNull();
    expect(TestBed.inject(DockStore).back()).toBeNull();
    expect(TestBed.inject(DockStore).footerBack()).toBe(true);
    expect(el.querySelector('[data-back]')).toBeNull();
    expect(el.querySelector('[data-activation-skip]')).not.toBeNull();
  });

  it('1º carro: a barra de etapas é a do app, em verde, com o passo pelo nome', () => {
    const bar = open(true, null, { ativacao: '1' }).el.querySelector('app-step-progress')!;
    expect(bar.textContent).toContain('Passo 2 de 2: Cadastrar o 1º carro');
    expect(bar.textContent).toContain('50% concluído');
    expect(bar.classList.contains('rc-evo--list')).toBe(false);
    expect(bar.getAttribute('aria-valuetext')).toBe('Passo 2 de 2: Cadastrar o 1º carro');
  });

  it('enquanto o carro não chega: o esqueleto dos cartões, anunciado e sem "Carregando"', () => {
    const form = open(true, 'v1');
    const loading = form.el.querySelector('app-vehicle-form-loading')!;
    expect(loading.getAttribute('aria-busy')).toBe('true');
    expect(loading.querySelectorAll('.animate-pulse').length).toBeGreaterThan(4);
    expect(form.el.textContent).not.toContain('Carregando');
    form.answer();
    expect(form.el.querySelector('app-vehicle-form-loading')).toBeNull();
  });

  it('vendido: aviso pintado, campos e foto apagados e sem ação na foto', () => {
    const form = open(true, 'v1');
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
      const form = open(true, 'v1');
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
    const form = open(true, 'v1');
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
    const el = open(true, null).el;
    const board = el.querySelector('app-vehicle-form-board')!;
    expect(board.className).toContain('[--field-fill:var(--color-surface-muted)]');
    expect(board.querySelector('app-primary-input input')!.className).toContain('--field-fill');
  });

  it('fora do 1º carro o voltar continua', () => {
    expect(open(true, null).el.querySelector('app-back-link')).not.toBeNull();
  });
});

describe.each(LOOKS)('VehicleForm: dono do documento na grade ($look)', ({ next }) => {
  it('ocupa a linha inteira da grade em que está, qualquer que seja a largura dela', () => {
    const form = open(next, 'v1');
    form.answer();
    const classes = form.el.querySelector('[data-document-owner]')!.classList;
    expect(classes.contains('col-span-full')).toBe(next);
    expect(classes.contains('md:col-span-2')).toBe(!next);
  });
});

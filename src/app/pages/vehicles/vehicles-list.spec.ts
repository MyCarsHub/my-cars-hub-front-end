import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { everyTestAsOwner } from '../../services/staff-access.testing';
import type { VehicleListItem } from '../../types/vehicle.types';
import { LISTED_VEHICLE as vehicle, openVehiclesList } from './vehicles-list.testing';

/**
 * As regras da lista de Veículos: o menu de cada carro, o modo Vendidos e os três vazios. A receita
 * da página (ordem, abas, endereço, cartões) é de `lists-recipe.next.spec.ts`.
 */
everyTestAsOwner();
afterEach(() => TestBed.resetTestingModule());

describe('VehiclesList — menu de ações', () => {
  it('expõe Editar e Remover no menu do carro; "Gerenciar" saiu com as abas', () => {
    const labels = openVehiclesList([vehicle])
      .menu()
      .map((el) => el.textContent?.trim());
    expect(labels).not.toContain('Gerenciar');
    expect(labels).toContain('Editar');
    expect(labels).toContain('Remover');
  });

  it('nenhum item leva à aba Gerência; Editar leva à edição', () => {
    const hrefs = openVehiclesList([vehicle])
      .menu()
      .map((el) => el.getAttribute('href'))
      .filter((href) => href !== null);
    expect(hrefs).toEqual(['/veiculos/v-1/editar']);
  });

  it('"Remover" abre a confirmação e NÃO chama o service antes de confirmar', () => {
    const { fixture, menu, service } = openVehiclesList([vehicle]);
    menu()
      .find((el) => el.textContent?.trim() === 'Remover')!
      .click();
    fixture.detectChanges();

    const dialog = document.querySelector('app-confirm-dialog')!;
    expect(dialog.textContent).toContain('ABC-1D23');
    expect(dialog.textContent).toContain('não pode ser desfeita');
    expect(service.remove).not.toHaveBeenCalled();

    [...dialog.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Remover')!
      .click();
    expect(service.remove).toHaveBeenCalledWith('v-1');
  });

  it('erro do servidor mantém o veículo na lista e mostra a mensagem inline, sem toast', () => {
    const { fixture, host, service, notify, cards } = openVehiclesList([vehicle]);
    service.remove.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Veículo possui aluguel ativo.' },
          }),
      ),
    );
    fixture.componentInstance['askDelete'](vehicle);
    fixture.componentInstance['confirmDelete']();
    fixture.detectChanges();

    expect(service.remove).toHaveBeenCalledWith('v-1');
    expect(cards()).toHaveLength(1);
    // Feedback standard: banner inline, nunca toast.
    const banner = host.querySelector('app-alert-banner');
    expect(banner?.textContent).toContain('Veículo possui aluguel ativo.');
    expect(banner?.querySelector('[role="alert"]')).not.toBeNull();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('o carro abre o detalhe por um link com nome acessível', () => {
    const open = openVehiclesList([vehicle]).cards()[0].querySelector('[data-vehicle-open]')!;
    expect(open.getAttribute('href')).toBe('/veiculos/v-1');
    expect(open.getAttribute('aria-label')).toBe('Ver detalhes do veículo ABC-1D23');
  });

  describe('carro em Sinistro', () => {
    const sinistro: VehicleListItem = { ...vehicle, status: 'SINISTRO' };

    it('o chip diz Sinistro em rosa; o registro não ganha cor', () => {
      const [card] = openVehiclesList([sinistro]).cards();
      const chip = card.querySelector('app-status-chip')!;
      expect(chip.textContent?.trim()).toBe('Sinistro');
      expect(chip.className).toContain('bg-rose-100');
      expect(chip.children.length).toBe(0);
      expect(card.className).not.toContain('rose');
    });

    it('Liberar para aluguel volta o carro para AVAILABLE', () => {
      const { menu, service } = openVehiclesList([sinistro]);
      menu()
        .find((el) => el.textContent?.trim() === 'Liberar para aluguel')!
        .click();
      expect(service.updateStatus).toHaveBeenCalledWith('v-1', 'AVAILABLE');
    });

    it('a aba Sinistro pede status=SINISTRO', () => {
      const { tab, asked } = openVehiclesList([sinistro]);
      tab('Sinistro')!.click();
      expect(asked()['status']).toBe('SINISTRO');
    });
  });
});

/**
 * FIX-0264 e FEAT-0072: venda e status são eixos independentes. A lista de todo dia esconde os
 * vendidos; o modo Vendidos zera o status, porque os filtros compõem por AND.
 */
describe('VehiclesList — modo Vendidos (FIX-0264)', () => {
  it('não manda `sold` na listagem operacional e manda `true` no filtro Vendidos', () => {
    const { filter, asked } = openVehiclesList([vehicle]);
    expect(asked()['sold']).toBeUndefined();
    filter('Frota', 'true');
    expect(asked()['sold']).toBe(true);
  });

  it('o chip "Vendido" só no carro vendido, no lugar da situação', () => {
    const sold = { ...vehicle, id: 'v-2', plate: 'XYZ9E88', sold: true };
    const chips = openVehiclesList([vehicle, sold])
      .cards()
      .map((card) => card.querySelector('app-status-chip')!.textContent!.trim());
    expect(chips).toEqual(['Disponível', 'Vendido']);
  });

  it('trocar para Vendidos zera o status e tira as abas; voltar as devolve', () => {
    const { host, tab, filter, asked } = openVehiclesList([vehicle]);
    tab('Disponíveis')!.click();
    expect(asked()['status']).toBe('AVAILABLE');

    filter('Frota', 'true');
    expect(asked()).toMatchObject({ sold: true, status: undefined });
    expect(host.querySelector('app-filter-chip-group')).toBeNull();

    filter('Frota', 'false');
    expect(asked()).toMatchObject({ sold: undefined, status: undefined });
    expect(host.querySelector('app-filter-chip-group')).not.toBeNull();
  });

  it('frota vazia sem filtros fala do primeiro veículo; com filtro, a genérica sem convite', async () => {
    const { records, search } = openVehiclesList([]);
    expect(records()).toContain('Você ainda não cadastrou nenhum veículo.');
    expect(records()).toContain('Cadastrar primeiro veículo');

    await search('Argo');
    expect(records()).toContain('Nenhum veículo encontrado com esses filtros.');
    expect(records()).not.toContain('Você ainda não cadastrou nenhum veículo.');
    expect(records()).not.toContain('Cadastrar primeiro veículo');
  });

  it('modo Vendidos vazio mostra mensagem própria e NÃO oferece "Cadastrar primeiro veículo"', () => {
    const { records, filter } = openVehiclesList([]);
    filter('Frota', 'true');
    expect(records()).toContain('Nenhum veículo vendido ainda.');
    expect(records()).not.toContain('Cadastrar primeiro veículo');
    expect(records()).not.toContain('Nenhum veículo encontrado com esses filtros.');
  });

  it('modo Vendidos vazio COM busca ou tipo ativos usa a mensagem genérica, sem convite', async () => {
    const { records, filter, search } = openVehiclesList([]);
    filter('Frota', 'true');
    const generic = () => {
      expect(records()).toContain('Nenhum veículo encontrado com esses filtros.');
      expect(records()).not.toContain('Nenhum veículo vendido ainda.');
      expect(records()).not.toContain('Cadastrar primeiro veículo');
    };
    // O vazio pode ser culpa do termo, não da ausência de vendas.
    await search('Argo');
    generic();
    await search('');
    filter('Tipo', 'CAR');
    generic();
    filter('Tipo', '');
    expect(records()).toContain('Nenhum veículo vendido ainda.');
  });
});

describe('VehiclesList — filtros e estados', () => {
  it('pede a miniatura ao servidor (includePhoto) na carga da lista', () => {
    expect(openVehiclesList([vehicle]).asked()['includePhoto']).toBe(true);
  });

  it('o botão conta tipo e frota, e NÃO conta a ordem, que só reordena', () => {
    const { host, filter } = openVehiclesList([vehicle]);
    const count = () => host.querySelector('app-filter-button')!.textContent!.match(/\d+/)?.[0];
    expect(count()).toBeUndefined();
    filter('Tipo', 'CAR');
    expect(count()).toBe('1');
    filter('Ordenar', 'plate_desc');
    expect(count()).toBe('1');
    filter('Frota', 'true');
    expect(count()).toBe('2');
  });

  it('"Limpar filtros" recarrega sem filtro nenhum', async () => {
    const { records, button, filter, asked } = openVehiclesList([]);
    filter('Tipo', 'CAR');
    expect(asked()['type']).toBe('CAR');
    button('Limpar filtros')!.click();
    TestBed.tick();
    expect(asked()).toMatchObject({ type: undefined, sort: 'plate_asc', page: 0 });
    expect(records()).toContain('Você ainda não cadastrou nenhum veículo.');
  });

  it('CARREGANDO sem carros: nem o vazio nem um registro', () => {
    const { host, records, cards } = openVehiclesList([], { loading: true });
    expect(host.querySelector('app-data-list [aria-busy="true"]')).not.toBeNull();
    expect(records()).not.toContain('Você ainda não cadastrou');
    expect(cards()).toHaveLength(0);
  });

  it('ERRO: a mensagem com "Tentar", que refaz a mesma carga, e sem o vazio por cima', () => {
    const { records, host, service, asked } = openVehiclesList([], {
      error: 'Não foi possível carregar os veículos.',
    });
    expect(records()).toContain('Não foi possível carregar os veículos.');
    expect(records()).not.toContain('Você ainda não cadastrou');

    service.list.mockClear();
    [...host.querySelectorAll<HTMLElement>('app-data-list button')]
      .find((b) => /^\s*Tentar/.test(b.textContent!))!
      .click();
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(asked()['page']).toBe(0);
  });

  it('a foto do carro na lista; a que não carrega vira o desenho, e um endereço novo é tentado', () => {
    const photo = (host: HTMLElement) => host.querySelector('[data-card] app-vehicle-thumb img');
    const stale = { ...vehicle, photoUrl: 'https://cdn.test/v-1.jpg?token=vencido' };
    const { host, fixture, items } = openVehiclesList([stale]);
    expect(photo(host)?.getAttribute('src')).toBe(stale.photoUrl);

    photo(host)!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(photo(host)?.getAttribute('src') ?? '').not.toContain('cdn.test');

    const fresh = { ...stale, photoUrl: 'https://cdn.test/v-1.jpg?token=novo' };
    items.set([fresh]);
    fixture.detectChanges();
    expect(photo(host)?.getAttribute('src')).toBe(fresh.photoUrl);
  });
});

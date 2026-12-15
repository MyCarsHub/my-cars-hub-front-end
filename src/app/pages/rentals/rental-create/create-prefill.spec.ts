import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VehiclesService } from '../../../services/vehicles.service';
import { DriverListItem, OpenRental } from '../../../types/driver.types';
import { Vehicle, VehicleListItem } from '../../../types/vehicle.types';
import { createRentalForm } from './create-form';
import { followVehicleOdometer, queryChoices, soleChoices } from './create-prefill';

const driver = (id: string, extra: Partial<DriverListItem> = {}) =>
  ({ id, name: id, status: 'AVAILABLE', ...extra }) as DriverListItem;
const car = (id: string, extra: Partial<VehicleListItem> = {}) =>
  ({ id, plate: id, status: 'AVAILABLE', sold: false, ...extra }) as VehicleListItem;
const empty = { driverId: '', vehicleId: '' };

describe('create-prefill — o que o Novo aluguel já traz escolhido (auditoria 15/12)', () => {
  describe('queryChoices (#3)', () => {
    it('lê ?driverId= e ?vehicleId= juntos (cartão "Criar aluguel" do caminho)', () => {
      expect(queryChoices(convertToParamMap({ driverId: 'd-1', vehicleId: 'v-1' }))).toEqual({
        driverId: 'd-1',
        vehicleId: 'v-1',
      });
    });

    it('sem parâmetros (ou sem snapshot): nada', () => {
      expect(queryChoices(convertToParamMap({}))).toEqual({});
      expect(queryChoices(undefined)).toEqual({});
    });
  });

  describe('soleChoices (#3)', () => {
    it('um único motorista e um único carro livres: os dois vêm escolhidos', () => {
      expect(soleChoices(empty, [driver('d-1')], [car('v-1')])).toEqual({ driverId: 'd-1', vehicleId: 'v-1' });
    });

    it('mais de uma opção: ninguém é escolhido no lugar da pessoa', () => {
      expect(soleChoices(empty, [driver('d-1'), driver('d-2')], [car('v-1'), car('v-2')])).toEqual({});
    });

    it('a escolha que já existe (link, rascunho, usuário) nunca é trocada', () => {
      expect(soleChoices({ driverId: 'd-x', vehicleId: 'v-x' }, [driver('d-1')], [car('v-1')])).toEqual({});
    });

    it('suspenso, carro parado, vendido ou já num aluguel aberto não é escolhido sozinho', () => {
      const open = { status: 'ACTIVE', startDate: '2026-12-01', endDate: null } as OpenRental;
      expect(soleChoices(empty, [driver('d-1', { status: 'SUSPENDED' })], [car('v-1', { status: 'MAINTENANCE' })])).toEqual({});
      expect(soleChoices(empty, [driver('d-1', { openRental: open })], [car('v-1', { sold: true })])).toEqual({});
    });
  });

  describe('followVehicleOdometer (#6)', () => {
    let getOne: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      getOne = vi.fn((id: string) => of({ id, hodometer: id === 'v-1' ? 45200 : 1000 } as Vehicle));
      TestBed.configureTestingModule({ providers: [{ provide: VehiclesService, useValue: { getOne } }] });
    });

    function setup() {
      const form = createRentalForm(TestBed.inject(FormBuilder));
      const applied: number[] = [];
      runInInjectionContext(TestBed.inject(Injector), () =>
        followVehicleOdometer(form, (fn) => {
          applied.push(1);
          fn();
        }),
      );
      return { form, applied };
    }

    it('o km da retirada nasce do hodômetro do carro escolhido, com o ponto de milhar', () => {
      const { form, applied } = setup();
      form.controls.vehicleId.setValue('v-1');
      expect(getOne).toHaveBeenCalledWith('v-1');
      expect(form.controls.initialKm.value).toBe('45.200');
      expect(applied.length).toBe(1);
    });

    it('troca de carro: o km acompanha enquanto ninguém digitou', () => {
      const { form } = setup();
      form.controls.vehicleId.setValue('v-1');
      form.controls.vehicleId.setValue('v-2');
      expect(form.controls.initialKm.value).toBe('1.000');
    });

    it('o que o usuário digitou fica, mesmo trocando de carro', () => {
      const { form } = setup();
      form.controls.initialKm.setValue('50.000');
      form.controls.vehicleId.setValue('v-1');
      expect(form.controls.initialKm.value).toBe('50.000');
    });

    it('carro sem hodômetro (opcional) ou com 0: o km não é preenchido (#14)', () => {
      getOne.mockImplementation((id: string) =>
        of({ id, hodometer: id === 'v-1' ? null : 0 } as unknown as Vehicle),
      );
      const { form } = setup();
      form.controls.vehicleId.setValue('v-1');
      expect(form.controls.initialKm.value).toBe('');
      form.controls.vehicleId.setValue('v-2');
      expect(form.controls.initialKm.value).toBe('');
    });

    it('erro ao ler o carro: o campo fica como está, para digitar', () => {
      getOne.mockReturnValue(throwError(() => new Error('500')));
      const { form } = setup();
      form.controls.vehicleId.setValue('v-1');
      expect(form.controls.initialKm.value).toBe('');
    });

    it('a resposta do carro anterior que chega depois não vence a do carro novo', () => {
      const slow = new Subject<Vehicle>();
      getOne.mockImplementation((id: string) =>
        id === 'v-1' ? slow : of({ id, hodometer: 7000 } as Vehicle),
      );
      const { form } = setup();
      form.controls.vehicleId.setValue('v-1');
      form.controls.vehicleId.setValue('v-2');
      slow.next({ id: 'v-1', hodometer: 99999 } as Vehicle);
      expect(form.controls.initialKm.value).toBe('7.000');
    });
  });
});

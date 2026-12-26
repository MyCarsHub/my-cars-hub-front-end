import type { IpvaStatus, VehicleFuel, VehicleTransmission, VehicleType } from './vehicle.types';

/** The one car of a driver in his own space (`/v1/driver/vehicle`). Money in cents, dates `yyyy-MM-dd`. */
export interface OwnCar {
  id: string;
  plate: string;
  type: VehicleType;
  brand: string;
  model: string;
  yearManufacture: number;
  yearModel: number;
  color: string | null;
  fuel: VehicleFuel | null;
  transmission: VehicleTransmission | null;
  hodometer: number | null;
  renavam: string | null;
  chassis: string | null;
  plateUf: string | null;
  licensingExpiration: string | null;
  purchaseDate: string | null;
  purchasePrice: number | null;
  ipvaAmount: number | null;
  ipvaDueDate: string | null;
  ipvaStatus: IpvaStatus | null;
}

/**
 * Body of the POST and of the PUT. In the PUT an absent field is ERASED (except RENAVAM, chassis,
 * state, km and transmission, which are kept), so it always goes complete; `''` erases those three.
 */
export type OwnCarBody = Omit<OwnCar, 'id'>;

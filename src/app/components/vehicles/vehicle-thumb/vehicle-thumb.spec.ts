import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { VehicleThumb, type VehicleThumbSource } from './vehicle-thumb';

function render(vehicle: VehicleThumbSource) {
  const fixture = TestBed.createComponent(VehicleThumb);
  fixture.componentRef.setInput('vehicle', vehicle);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, kind: () => el.getAttribute('data-vehicle-picture') };
}

describe('VehicleThumb', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('the uploaded photo wins', () => {
    const { el, kind } = render({ photoUrl: 'https://x.test/1.jpg', type: 'CAR', model: 'Argo' });
    expect(kind()).toBe('photo');
    expect(el.querySelector('img')!.getAttribute('src')).toBe('https://x.test/1.jpg');
  });

  it('in a list the photo waits to be seen; as the scene itself (eager) it comes at once', () => {
    const { fixture, el } = render({ photoUrl: 'https://x.test/1.jpg' });
    expect(el.querySelector('img')!.getAttribute('loading')).toBe('lazy');
    fixture.componentRef.setInput('eager', true);
    fixture.detectChanges();
    expect(el.querySelector('img')!.getAttribute('loading')).toBe('eager');
  });

  it('the drawn car that is the scene is decoded whole, not at the size it was born with', () => {
    const fixture = TestBed.createComponent(VehicleThumb);
    fixture.componentRef.setInput('vehicle', { type: 'CAR', model: 'Onix' });
    fixture.componentRef.setInput('eager', true);
    fixture.componentRef.setInput('sizes', '216px');
    fixture.detectChanges();
    const img = (fixture.nativeElement as HTMLElement).querySelector('img')!;
    expect(img.getAttribute('decoding')).toBe('sync');
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('sizes')).toBe('216px');
  });

  it('a photo that does not load becomes the drawn car, and a new address is tried again', () => {
    const { fixture, el, kind } = render({ photoUrl: 'https://x.test/old.jpg', type: 'CAR', model: 'Argo' });
    el.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(kind()).toBe('car');
    fixture.componentRef.setInput('vehicle', { photoUrl: 'https://x.test/new.jpg', type: 'CAR', model: 'Argo' });
    fixture.detectChanges();
    expect(kind()).toBe('photo');
  });

  it('no photo and no colour: the drawn car', () => {
    expect(render({ type: 'CAR', model: 'Onix' }).kind()).toBe('car');
  });

  it('a motorcycle has no drawing: the icon', () => {
    expect(render({ type: 'MOTORCYCLE', model: 'CG 160' }).kind()).toBe('icon');
  });
});

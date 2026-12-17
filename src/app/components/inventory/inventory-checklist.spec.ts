import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { InventoryPhoto, VehicleInventoryItem } from '../../types/inventory.types';
import { InventoryDraft } from '../../utils/inventory-view';
import { InventoryChecklist, InventoryPhotoAdd } from './inventory-checklist';
import { invItem } from './inventory.testing';

function mount(draft: InventoryDraft, photos = false, first: Partial<VehicleInventoryItem> = {}) {
  const fixture = TestBed.createComponent(InventoryChecklist);
  const items = [invItem(first), invItem({ itemId: 'i2', name: 'Chave reserva', defaultQuantity: 2, status: null, quantity: null })];
  fixture.componentRef.setInput('items', items);
  fixture.componentRef.setInput('draft', draft);
  fixture.componentRef.setInput('photos', photos);
  const drafts: InventoryDraft[] = [];
  const adds: InventoryPhotoAdd[] = [];
  fixture.componentInstance.draftChange.subscribe((d) => {
    drafts.push(d);
    fixture.componentRef.setInput('draft', d);
    fixture.detectChanges();
  });
  fixture.componentInstance.photoAdd.subscribe((a) => adds.push(a));
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const row = (id: string) => host.querySelector(`[data-item="${id}"]`) as HTMLElement;
  const chip = (id: string, label: string) =>
    Array.from(row(id).querySelectorAll<HTMLButtonElement>('[role=radio]')).find((b) => b.textContent?.trim() === label)!;
  return { fixture, host, row, chip, drafts, adds };
}

describe('InventoryChecklist', () => {
  const draft: InventoryDraft = {
    i1: { status: 'PRESENT', quantity: 1, note: '' },
    i2: { status: null, quantity: 2, note: '' },
  };

  it('três chips por item; o item sem estado diz «Falta conferir» e não mostra quantidade', () => {
    const { row, chip } = mount(draft);
    expect(chip('i1', 'Presente').getAttribute('aria-checked')).toBe('true');
    expect(row('i2').querySelector('[data-inventory-unchecked]')).not.toBeNull();
    expect(row('i2').querySelector('[data-inventory-qty]')).toBeNull();
    expect(row('i2').querySelectorAll('[role=radio]').length).toBe(3);
  });

  it('marcar Faltando zera a quantidade e esconde o contador; Presente volta com a padrão', () => {
    const { row, chip, drafts } = mount(draft);
    chip('i1', 'Faltando').click();
    expect(drafts.at(-1)!['i1']).toEqual({ status: 'MISSING', quantity: 0, note: '' });
    expect(row('i1').querySelector('[data-inventory-qty]')).toBeNull();
    chip('i2', 'Presente').click();
    expect(drafts.at(-1)!['i2']).toEqual({ status: 'PRESENT', quantity: 2, note: '' });
    expect((row('i2').querySelector('[data-inventory-qty]') as HTMLInputElement).value).toBe('2');
  });

  it('o «−» até zero vira Faltando; a observação entra no rascunho', () => {
    const { row, drafts } = mount(draft);
    (row('i1').querySelector('button[aria-label^="Menos um"]') as HTMLButtonElement).click();
    expect(drafts.at(-1)!['i1'].status).toBe('MISSING');
    const note = row('i2').querySelector('[data-inventory-note]') as HTMLInputElement;
    note.value = 'no porta-malas';
    note.dispatchEvent(new Event('change'));
    expect(drafts.at(-1)!['i2'].note).toBe('no porta-malas');
  });

  it('campos com 16px e fotos só quando pedidas', () => {
    const plain = mount(draft);
    plain.host.querySelectorAll('input[type=text], input[type=number]').forEach((i) => expect(i.className).toContain('text-base'));
    expect(plain.host.querySelector('[data-inventory-photos]')).toBeNull();
    TestBed.resetTestingModule();
    const withPhotos = mount(draft, true);
    const input = withPhotos.row('i1').querySelector('[data-inventory-photo-input]') as HTMLInputElement;
    const file = new File(['x'], 'estepe.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    expect(withPhotos.adds).toEqual([{ itemId: 'i1', file }]);
  });

  it('fotos: conta até 5, esconde «+ Foto» no limite e mostra aviso quando a URL assinada veio nula', () => {
    const photo = (id: string, url: string | null): InventoryPhoto => ({ id, url, createdAt: '2026-12-17T12:00:00Z' });
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => photo(id, id === 'c' ? null : `https://x/${id}.jpg`));
    const { row } = mount(draft, true, { photos: five });
    expect(row('i1').querySelector('[data-inventory-photos]')!.textContent).toContain('Fotos 5/5');
    expect(row('i1').querySelector('[data-inventory-photo-input]')).toBeNull();
    expect(row('i1').querySelectorAll('img').length).toBe(4);
    expect(row('i1').querySelectorAll('[data-inventory-photo-missing]').length).toBe(1);
    expect(row('i1').querySelectorAll('[data-inventory-photo-remove]').length).toBe(5);
    expect(row('i2').querySelector('[data-inventory-photo-input]')).not.toBeNull();
  });

  it('erro e «Desfazer» de foto aparecem na linha do item; avisa que a foto salva na hora', () => {
    const { fixture, row } = mount(draft, true);
    fixture.componentRef.setInput('photoErrors', { i2: 'A foto precisa ser JPG, PNG ou WebP.' });
    fixture.componentRef.setInput('undoPhoto', 'i1');
    fixture.detectChanges();
    expect(row('i1').textContent).toContain('As fotos salvam na hora');
    expect(row('i1').querySelector('[data-inventory-photo-undo]')).not.toBeNull();
    expect(row('i1').querySelector('[data-inventory-photo-error]')).toBeNull();
    expect(row('i2').querySelector('[data-inventory-photo-error]')!.textContent).toContain('JPG, PNG ou WebP');
    expect(row('i1').querySelector('[data-inventory-photo-input]')!.getAttribute('accept')).not.toContain('image/*');
  });
});

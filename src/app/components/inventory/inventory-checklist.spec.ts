import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { InventoryDraft } from '../../utils/inventory-view';
import { InventoryChecklist, InventoryPhotoAdd } from './inventory-checklist';
import { invItem } from './inventory.testing';

function mount(draft: InventoryDraft, photos = false) {
  const fixture = TestBed.createComponent(InventoryChecklist);
  const items = [invItem(), invItem({ itemId: 'i2', name: 'Chave reserva', defaultQuantity: 2, status: null, quantity: null })];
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
});

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { renderNext } from '../../../services/ui-next.testing';
import { ContractPaper } from './contract-paper';
import { PaperParagraph } from './contract-paper.model';

describe('ContractPaper', () => {
  function mount(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ContractPaper);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }
  const legend = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('[aria-label="Legenda das cores"] li')).map((li) =>
      li.textContent?.trim(),
    );

  it('vazio: a folha fantasma e o texto, sem legenda nem folha de verdade', () => {
    const { host } = mount({ emptyText: 'O contrato aparece aqui.' });
    expect(host.textContent).toContain('O contrato aparece aqui.');
    expect(host.querySelector('article')).toBeNull();
    expect(legend(host)).toEqual([]);
  });

  it('visual novo: dentro do papel o ícone continua o de hoje, para o texto não quebrar em outro lugar', () => {
    const empty = renderNext(ContractPaper, { emptyText: 'O contrato aparece aqui.' });
    const paper = (host: HTMLElement) =>
      Array.from(host.querySelectorAll<HTMLElement>('.theme-paper app-contract-icon'));
    expect(paper(empty.nativeElement as HTMLElement)).toHaveLength(1);
    expect(paper(empty.nativeElement as HTMLElement)[0].querySelector('app-icon')).toBeNull();

    const paragraphs: PaperParagraph[] = [
      { id: 'p1', role: 'body', segments: [{ kind: 'protected', text: 'CPF', label: 'Protegido' }] },
    ];
    const filled = TestBed.createComponent(ContractPaper);
    filled.componentRef.setInput('paragraphs', paragraphs);
    filled.componentRef.setInput('aiViewAvailable', true);
    filled.detectChanges();
    const host = filled.nativeElement as HTMLElement;
    const [lock] = paper(host);
    expect(lock.querySelector('app-icon')).toBeNull();
    expect(lock.querySelector('svg')?.getAttribute('width')).toBe('12');
    // Fora do papel vale o conjunto novo.
    expect(host.querySelector('app-icon')).not.toBeNull();
  });

  it('a legenda mostra só as cores que estão na folha', () => {
    const paragraphs: PaperParagraph[] = [
      {
        id: 'p1',
        role: 'body',
        segments: [
          { kind: 'text', text: 'LOCATÁRIO: ' },
          { kind: 'field', field: 'driverName', tone: 'ok' },
          { kind: 'text', text: ', CPF ' },
          { kind: 'hidden', label: 'CPF escondido' },
        ],
      },
    ];
    const { fixture, host } = mount({ paragraphs });
    expect(legend(host)).toEqual(['Preenchido sozinho', 'Escondido da IA']);

    fixture.componentRef.setInput('paragraphs', [
      { id: 'p1', role: 'body', segments: [{ kind: 'field', field: 'periodRate', tone: 'doubt' }] },
    ]);
    fixture.detectChanges();
    expect(legend(host)).toEqual(['Pergunta da IA']);
  });

  it('«Local e data»: a cidade da empresa aparece como exemplo e como campo', () => {
    const paragraphs: PaperParagraph[] = [
      {
        id: 'local',
        role: 'body',
        segments: [
          { kind: 'field', field: 'companyCity', tone: 'ok' },
          { kind: 'text', text: ', ' },
          { kind: 'field', field: 'contractDate', tone: 'ok' },
          { kind: 'text', text: '.' },
        ],
      },
    ];
    const { fixture, host } = mount({ paragraphs });
    const p = () => host.querySelector('article p')?.textContent ?? '';
    expect(p()).toMatch(/^São Paulo, /);
    expect(host.querySelector('article p span')?.getAttribute('title')).toBe('Cidade da empresa');
    fixture.componentRef.setInput('mode', 'names');
    fixture.detectChanges();
    expect(p()).toMatch(/^Cidade da empresa, /);
    expect(p()).not.toContain('{{');
  });

  it('o texto do contrato continua só interpolado, sem espaço extra entre os pedaços', () => {
    const paragraphs: PaperParagraph[] = [
      {
        id: 'p1',
        role: 'body',
        segments: [
          { kind: 'field', field: 'vehicleBrand', tone: 'ok' },
          { kind: 'text', text: ', ano 2024.' },
        ],
      },
    ];
    const { host } = mount({ paragraphs, mode: 'names' });
    // Nome em português, sem chaves e sem a chave em inglês.
    expect(host.querySelector('article p')?.textContent).toBe('Marca, ano 2024.');
    expect(host.querySelector('[data-field-code]')).toBeNull();
  });

  it('caminho Word (showCodes): nome em português em destaque e a chave como texto secundário', () => {
    const paragraphs: PaperParagraph[] = [
      {
        id: 'p1',
        role: 'body',
        segments: [
          { kind: 'field', field: 'driverName', tone: 'ok' },
          { kind: 'text', text: ' aluga.' },
        ],
      },
    ];
    const { host } = mount({ paragraphs, mode: 'names', showCodes: true });
    const field = host.querySelector('article p > span');
    expect(field?.textContent).toBe('Nome do motorista{{driverName}}');
    expect(field?.firstChild?.textContent).toBe('Nome do motorista');
    expect(host.querySelector('[data-field-code]')?.textContent).toBe('{{driverName}}');
  });

  it('campo sem exemplo nem rótulo conhecido nunca mostra a chave', () => {
    const paragraphs: PaperParagraph[] = [
      { id: 'p1', role: 'body', segments: [{ kind: 'field', field: 'unknownField', tone: 'ok' }] },
    ];
    for (const mode of ['example', 'names'] as const) {
      const { host } = mount({ paragraphs, mode });
      expect(host.querySelector('article p')?.textContent).toBe('Campo do contrato');
    }
  });

  it('selo da minuta de três partes: rótulo e a frase das partes; sem selo, nada', () => {
    const { fixture, host } = mount({
      draft: { label: 'Minuta em revisão jurídica', detail: 'Contrato com três partes.' },
    });
    expect(host.querySelector('[data-paper-draft]')?.textContent?.trim()).toBe('Minuta em revisão jurídica');
    expect(host.querySelector('[data-paper-draft-detail]')?.textContent?.trim()).toBe('Contrato com três partes.');

    fixture.componentRef.setInput('draft', { label: 'Rascunho, aguardando revisão jurídica', detail: null });
    fixture.detectChanges();
    expect(host.querySelector('[data-paper-draft]')?.textContent).toContain('Rascunho');
    expect(host.querySelector('[data-paper-draft-detail]')).toBeNull();

    fixture.componentRef.setInput('draft', null);
    fixture.detectChanges();
    expect(host.querySelector('[data-paper-draft]')).toBeNull();
  });
});


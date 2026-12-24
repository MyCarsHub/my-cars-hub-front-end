import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { EaseHeight } from '../../core/ease-height/ease-height';
import { DefaultPageLayout } from './default-page-layout';
import { ScreenEntrance } from './screen-entrance';

@Component({
  imports: [DefaultPageLayout],
  template: `
    <app-default-page-layout title="Detalhes" description="Subtitulo.">
      <a pageBack href="/voltar">Voltar</a>
      <span pageBadge>Aprovada</span>
      <p id="corpo">Corpo</p>
    </app-default-page-layout>
  `,
})
class SlotsHost {}

@Component({
  imports: [DefaultPageLayout],
  template: `
    <app-default-page-layout title="Sem slots" description="Nada ao lado.">
      <p id="corpo">Corpo</p>
    </app-default-page-layout>
  `,
})
class PlainHost {}

@Component({
  imports: [DefaultPageLayout],
  template: `
    <app-default-page-layout [title]="title" [description]="description">
      <a pageBack href="/voltar">Voltar</a>
    </app-default-page-layout>
  `,
})
class TitleHost {
  title = '';
  description = '';
}

describe('DefaultPageLayout', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DefaultPageLayout],
    }).compileComponents();
  });

  it('toda página entra pelo `ScreenEntrance`, e o cabeçalho abre a altura macia', () => {
    const fixture = TestBed.createComponent(PlainHost);
    fixture.detectChanges();
    const entrance = fixture.debugElement.query(By.directive(ScreenEntrance));
    expect(entrance).not.toBeNull();
    expect(entrance.nativeElement.querySelector('#corpo')).not.toBeNull();
    expect(fixture.debugElement.query(By.directive(EaseHeight))?.name).toBe('header');
  });

  it('should create', () => {
    const fixture = TestBed.createComponent(DefaultPageLayout);
    expect(fixture.componentInstance).toBeTruthy();
  });

  /**
   * Os dois slots OPCIONAIS da tela de detalhes: o voltar ACIMA do titulo e o chip de
   * situacao AO LADO dele. O conteudo sem seletor continua indo para o corpo.
   */
  describe('slots opcionais', () => {
    it('o voltar fica acima do titulo e o chip no mesmo bloco dele', () => {
      const fixture = TestBed.createComponent(SlotsHost);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const header = host.querySelector('header')!;
      const heading = header.querySelector('h1')!;
      const back = header.querySelector('[pageback]')!;
      const badge = header.querySelector('[pagebadge]')!;

      expect(back).not.toBeNull();
      // O voltar vem ANTES do bloco do titulo, e o chip e irmao do h1.
      expect(
        back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(badge.parentElement).toBe(heading.parentElement);
    });

    it('o corpo sem seletor segue fora do cabecalho', () => {
      const fixture = TestBed.createComponent(SlotsHost);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('header')?.querySelector('#corpo')).toBeNull();
      expect(host.querySelector('#corpo')).not.toBeNull();
    });

    it('sem slots, o cabecalho e so titulo e descricao', () => {
      const fixture = TestBed.createComponent(PlainHost);
      fixture.detectChanges();
      const header = (fixture.nativeElement as HTMLElement).querySelector('header')!;

      expect(header.querySelector('h1')?.textContent?.trim()).toBe('Sem slots');
      expect(header.querySelectorAll('a, span').length).toBe(0);
      expect(header.textContent).toContain('Nada ao lado.');
    });
  });

  /** O detalhe do veículo leva o h1 no cartão do herói: sem título, o layout não deixa h1 vazio. */
  describe('título e descrição opcionais', () => {
    function render(title: string, description: string) {
      const fixture = TestBed.createComponent(TitleHost);
      fixture.componentInstance.title = title;
      fixture.componentInstance.description = description;
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('header') as HTMLElement;
    }

    it('sem título e sem descrição: nem h1 nem linha vazia, e o voltar continua', () => {
      const header = render('', '');
      expect(header.querySelector('h1')).toBeNull();
      expect(header.querySelector('p')).toBeNull();
      expect(header.querySelector('[pageback]')).not.toBeNull();
    });

    it('com título e sem descrição: igual a antes, com a linha vazia que dá o respiro', () => {
      const header = render('Detalhes da apólice', '');
      expect(header.querySelector('h1')?.textContent?.trim()).toBe('Detalhes da apólice');
      const line = header.querySelector('p');
      expect(line).not.toBeNull();
      expect(line?.className).toContain('mt-1.5');
      expect(line?.textContent?.trim()).toBe('');
    });

    it('com os dois: h1 e descrição', () => {
      const header = render('Vistorias', 'Fotos do carro.');
      expect(header.querySelector('h1')?.textContent?.trim()).toBe('Vistorias');
      expect(header.querySelector('p')?.textContent?.trim()).toBe('Fotos do carro.');
    });
  });
});

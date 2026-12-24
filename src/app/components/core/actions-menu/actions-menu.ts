import { DOCUMENT, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  TemplateRef,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { UiNext } from '../../../services/ui-next.service';
import { ClickOutsideDirective } from '../../../utils/directives/click-outside.directive';
import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { DockStore } from '../dock/dock.store';
import { raise } from '../bottom-sheet/top-layer';
import { PopupMotion } from '../popup-motion/popup-motion';
import { type Tint, namedTint, photoTint } from '../../../utils/photo-tint';
import { enterParts } from './cover-motion';
import { holdPicture } from './hold-picture';
import { MenuCover } from './menu-cover';
import { MENU_BESIDE, MENU_IN_COVER, MENU_IN_SHEET, MENU_PAINTED, MENU_TODAY } from './menu-look';
import { MENU_START, placeMenu } from './menu-position';

/** Daqui para cima o menu abre ao lado do botão; abaixo, na folha (o `lg` do Tailwind). */
const DESKTOP = '(min-width: 64rem)';
/** Largura mínima no visual novo: letra maior e ícone na frente. */
const NEXT_MENU_WIDTH = 276;
/** Com capa: do tablet para cima já é o painel ao lado do botão, na largura da prancha. */
const COVER_BESIDE = '(min-width: 48rem)';
const COVER_WIDTH = 316;
const ITEM = '[role="menuitem"]';
const ROW = '[data-row], [data-card]';

/** O menu com capa: a foto do registro no topo e a cor dela pintando o painel. */
export interface MenuCoverSource {
  /** Endereço da foto. Sem ela (ou se não der para ler) vale a cor do cadastro. */
  readonly photo?: string | null;
  /** A cor do registro, texto livre ("Prata"). */
  readonly color?: string | null;
}

/**
 * Menu de ações ("kebab") para linhas de listagem.
 *
 * O painel é renderizado com `position: fixed` e coordenadas calculadas a partir
 * do retângulo do gatilho. Isso é proposital: os containers das listagens têm
 * `overflow-hidden` (`app-page-card`) e `overflow-x-auto` (wrapper da tabela),
 * que recortam qualquer popover `absolute` e ainda geram scroll horizontal.
 * `fixed` escapa desses contextos de recorte (nenhum ancestral usa `transform`).
 *
 * O painel é clampado à viewport (nunca ultrapassa as bordas → sem scroll
 * horizontal), inverte para cima quando não há espaço abaixo (última linha da
 * lista) e limita a altura com scroll interno.
 *
 * O painel é `flex flex-col` de propósito, e NÃO um bloco comum: `<button>` é
 * `display: inline-block` por padrão e o compilador do Angular remove o
 * whitespace entre os itens projetados, então item sem classe de display ficava
 * SEM oportunidade de quebra de linha e se alinhava lado a lado, estourando a
 * largura do painel (scrollbar horizontal + itens fora da vista). O container
 * de coluna blockifica todo item projetado, então o consumidor não precisa
 * lembrar de pôr `flex`/`block` em cada `<button>`. O `[&>*]:shrink-0` vem
 * junto porque item de flex encolhe por padrão: sem ele, um menu mais alto que
 * o `max-height` espremeria os itens em vez de rolar.
 *
 * Teclado (WAI-ARIA menu button): setas navegam, Home/End vão às pontas,
 * Escape fecha e devolve o foco ao gatilho, Tab fecha.
 *
 * No visual novo, abaixo de 1024px o menu abre na `app-bottom-sheet`, com o registro no topo
 * (`heading`, `subtitle`, `photo`; sem eles, o `label`). Escolher um item fecha o menu mesmo que o
 * handler do item chame `stopPropagation()`.
 *
 * Com `cover` (só no visual novo; pranchas `FolhaAcoes` e `LuxoAcoes`): no celular, a foto cresce da
 * linha e a cor dela toma a tela (`app-menu-cover`); do tablet para cima, o painel nasce dos pontos,
 * ou do ponteiro com o botão direito na linha. As ações redondas são `menuRound`, antes dos itens.
 *
 * @example
 * ```html
 * <app-actions-menu label="Mais ações">
 *   <button type="button" role="menuitem" (click)="edit()">Editar</button>
 * </app-actions-menu>
 * ```
 */
@Component({
  selector: 'app-actions-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, ClickOutsideDirective, MenuCover, NgTemplateOutlet, PopupMotion],
  templateUrl: './actions-menu.html',
  // `pop` (opt-in): o painel cresce a partir do canto do gatilho, estilo iOS. Só transform/opacity.
  // No visual novo quem move é o `appPopupMotion`: nasce do botão, também virado para cima, e volta.
  styles: `
    .menu-pop {
      transform-origin: top right;
      animation: am-pop 160ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
    }
    @keyframes am-pop {
      from {
        opacity: 0;
        transform: scale(0.95);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .menu-pop {
        animation: none;
      }
    }
  `,
  host: {
    class: 'inline-flex',
    '(click)': 'onHostClick($event)',
    '(keydown)': 'onHostKeydown($event)',
  },
})
export class ActionsMenu {
  private static instanceCounter = 0;

  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Rótulo acessível do gatilho (ícone-only). */
  readonly label = input('Mais ações');
  /** Largura desejada do painel; é reduzida se a viewport for mais estreita. */
  readonly menuWidth = input(224);
  /** Painel abre crescendo do canto do gatilho (menu do topo de um detalhe). Desligado por padrão. */
  readonly pop = input(false);

  /** Visual novo: de quem são as ações. Vai no topo da folha; sem título, a folha usa o `label`. */
  readonly heading = input<string | null>(null);
  readonly subtitle = input<string | null>(null);
  /** Endereço da foto do registro (o carro, por exemplo). */
  readonly photo = input<string | null>(null);
  /** O endereço que não abriu (assinatura vencida): sem foto em vez de um quadro quebrado. */
  protected readonly brokenPhoto = signal<string | null>(null);
  protected readonly shownPhoto = computed(() =>
    this.photo() === this.brokenPhoto() ? null : this.photo(),
  );

  /** Visual novo: o menu com capa. */
  readonly cover = input<MenuCoverSource | null>(null);
  /** O desenho da foto na capa; recebe `large: true`. O mesmo que a linha usa. */
  readonly coverPicture = input<TemplateRef<unknown> | null>(null);
  readonly coverRow = input<unknown>(null);
  protected readonly covered = computed(() => (this.next() ? this.cover() : null));
  /** Começa na cor do cadastro e passa para a da foto quando ela é lida. */
  private readonly tint = linkedSignal<Tint>(() => namedTint(this.cover()?.color));
  protected readonly tin = computed(() => shade(this.tint(), 33));
  protected readonly tin2 = computed(() => shade(this.tint(), 17));
  private tintRead: string | null = null;
  protected readonly thumb = (): HTMLElement | null =>
    this.host.closest(ROW)?.querySelector<HTMLElement>('[data-row-picture] > *') ?? null;

  /**
   * É o menu da PÁGINA (o do título de um detalhe). No celular do visual novo ele abre pelos 3 pontos
   * da barra de baixo, e o botão daqui some.
   */
  readonly page = input(false, { transform: booleanAttribute });
  /** Visual novo: ao lado do X de um painel, os pontos têm a mesma tinta dele. */
  readonly strong = input(false, { transform: booleanAttribute });
  private readonly dock = inject(DockStore);
  protected readonly inDock = computed(() => this.page() && this.dock.head() === 'detail');
  /** O da página é um botão cheio, com os pontos claros; o de uma linha são só os pontos. */
  protected readonly face = computed(() => {
    if (!this.next()) return 'text-fg-subtle';
    if (this.page()) return 'bg-surface text-fg';
    return this.strong() ? 'text-fg' : 'text-fg-subtle';
  });
  /** O botão da barra que abriu o menu: é a ele que o foco volta. */
  private opener: HTMLElement | null = null;

  private readonly triggerRef = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly menuRef = viewChild<ElementRef<HTMLElement>>('menu');
  private readonly paintedRef = viewChild<ElementRef<HTMLElement>>('paintedPanel');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly menuId = `actions-menu-${++ActionsMenu.instanceCounter}`;
  protected readonly triggerId = `${this.menuId}-trigger`;

  protected readonly next = inject(UiNext).on;
  protected readonly inSheet = MENU_IN_SHEET;
  protected readonly look = computed(() => (this.next() ? MENU_BESIDE : MENU_TODAY));

  protected readonly inCover = MENU_IN_COVER;
  protected readonly painted = MENU_PAINTED;

  protected readonly open = signal(false);
  /** Para quem só busca o que falta quando a pessoa abre o menu. */
  readonly opened = this.open.asReadonly();
  /** O ponto do botão direito; sem ele, o painel se prende aos pontos. */
  private at: DOMRect | null = null;
  /** Decidido ao abrir: girar o aparelho não troca um menu aberto. */
  protected readonly sheet = signal(false);
  /** Só torna o painel visível depois de medido, para não piscar na posição errada. */
  protected readonly positioned = signal(false);
  protected readonly position = signal(MENU_START);

  /**
   * Scroll/resize invalidam as coordenadas fixas do painel: fecha. Scroll de
   * dentro do próprio painel (lista longa) é ignorado.
   */
  private readonly onViewportChange = (event: Event): void => {
    if (!this.open() || this.sheet()) return;
    const menu = this.menuRef()?.nativeElement;
    const target = event.target as Node | null;
    if (event.type === 'scroll' && menu && target && menu.contains(target)) return;
    this.close(false);
  };

  constructor() {
    effect((onCleanup) => {
      if (!this.page()) return;
      const offer = {
        label: this.label,
        run: (from?: HTMLElement) => {
          this.opener = from ?? null;
          this.show();
        },
      };
      onCleanup(this.dock.take(offer, 'menu'));
    });
    effect(() => {
      const menu = this.menuRef();
      if (!this.open() || this.sheet() || !menu) return;
      const painted = this.paintedRef()?.nativeElement;
      // Uma vez por abertura: o registro relido com o menu aberto não refaz a entrada nem o foco.
      untracked(() => {
        if (painted?.parentElement) raise(painted.parentElement);
        this.reposition(painted ?? menu.nativeElement);
        if (painted) {
          holdPicture(this.thumb(), painted);
          enterParts(this.parts(painted));
        }
        this.positioned.set(true);
        // O navegador ignora o foco num painel escondido, e a ligação do template só chega depois:
        // sem isto as setas e o Esc não respondiam no computador.
        if (this.next()) (painted?.parentElement ?? menu.nativeElement).style.visibility = 'visible';
        this.focusItemAt(0);
      });
    });

    if (this.isBrowser) {
      const view = this.document.defaultView;
      view?.addEventListener('scroll', this.onViewportChange, true);
      view?.addEventListener('resize', this.onViewportChange);
      this.host.addEventListener('click', this.closeAfterItem, { capture: true });
      effect((onCleanup) => {
        const row = this.covered() ? this.host.closest(ROW) : null;
        row?.addEventListener('contextmenu', this.onRightClick);
        onCleanup(() => row?.removeEventListener('contextmenu', this.onRightClick));
      });
      this.destroyRef.onDestroy(() => {
        view?.removeEventListener('scroll', this.onViewportChange, true);
        view?.removeEventListener('resize', this.onViewportChange);
      });
    }
  }

  protected toggle(): void {
    if (this.open()) {
      this.close(true);
      return;
    }
    this.show();
  }

  private show(): void {
    this.positioned.set(false);
    const beside = this.covered() ? COVER_BESIDE : DESKTOP;
    this.sheet.set(this.next() && !this.document.defaultView?.matchMedia?.(beside).matches);
    void this.readTint();
    // A folha devolve o foco a quem o tinha, e no iPhone tocar num botão não o foca.
    if (this.sheet()) this.owner().focus({ preventScroll: true });
    this.open.set(true);
  }

  protected close(focusTrigger: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    this.positioned.set(false);
    if (focusTrigger) this.owner().focus();
    this.opener = null;
    this.at = null;
  }

  private async readTint(): Promise<void> {
    const photo = this.covered()?.photo ?? null;
    if (!photo || photo === this.tintRead) return;
    this.tintRead = photo;
    const tint = await photoTint(photo, this.document);
    if (tint && this.cover()?.photo === photo) this.tint.set(tint);
  }

  /** Num link da linha, o botão direito continua sendo o do navegador (abrir em outra aba). */
  private readonly onRightClick = (event: Event): void => {
    const { target, clientX, clientY } = event as MouseEvent;
    const beside = this.document.defaultView?.matchMedia?.(COVER_BESIDE).matches;
    if (!beside || (target instanceof Element && target.closest('a, input, [role="menu"]'))) return;
    event.preventDefault();
    this.close(false);
    this.at = new DOMRect(clientX, clientY, 0, 0);
    this.show();
  };

  private owner(): HTMLElement {
    return this.opener ?? this.triggerRef().nativeElement;
  }

  /**
   * Clique fora: devolve o foco ao gatilho só se ele estaria "perdido" (corpo da
   * página ou dentro do painel); não rouba o foco do controle que o usuário clicou.
   */
  protected closeOutside(): void {
    if (!this.open() || this.sheet()) return;
    const active = this.document.activeElement;
    const menu = this.menuRef()?.nativeElement;
    const lost = !active || active === this.document.body || !!menu?.contains(active);
    this.close(lost);
  }

  protected onTriggerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!this.open()) {
      this.show();
      return;
    }
    this.moveFocus(event.key === 'ArrowDown' ? 1 : -1);
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.close(true);
        break;
      case 'Tab':
        event.preventDefault();
        this.close(true);
        break;
      case 'ArrowDown':
        event.preventDefault();
        this.moveFocus(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.moveFocus(-1);
        break;
      case 'Home':
        event.preventDefault();
        this.focusItemAt(0);
        break;
      case 'End':
        event.preventDefault();
        this.focusItemAt(this.items().length - 1);
        break;
      default:
        break;
    }
  }

  /** Fecha ao acionar um item (o item já executou sua própria ação). */
  protected onMenuClick(event: Event): void {
    if (this.itemOf(event)) this.close(true);
  }

  /**
   * Visual novo: na descida do clique, pendura o fechamento no próprio item. Ele roda depois do
   * handler da tela e antes de um `stopPropagation()` dele fazer efeito, que só vale para os pais.
   */
  private readonly closeAfterItem = (event: Event): void => {
    if (!this.next() || !this.open()) return;
    this.itemOf(event)?.addEventListener('click', () => this.close(true), { once: true });
  };

  private itemOf(event: Event): HTMLElement | null {
    const item = (event.target as HTMLElement | null)?.closest<HTMLElement>(ITEM) ?? null;
    return this.next() && item?.matches(':disabled, [aria-disabled="true"]') ? null : item;
  }

  /** Impede que o clique vaze para a linha/card clicável que envolve o menu. */
  protected onHostClick(event: Event): void {
    event.stopPropagation();
  }

  /** Idem para teclado: Enter/Espaço num item não deve abrir o detalhe da linha. */
  protected onHostKeydown(event: KeyboardEvent): void {
    // Com o foco no X da folha, o Esc e o Tab são da pilha de popups, que escuta no documento.
    const forStack = this.sheet() && this.open() && !event.defaultPrevented;
    if (forStack && (event.key === 'Escape' || event.key === 'Tab')) return;
    event.stopPropagation();
  }

  private items(): HTMLElement[] {
    const menu = this.menuRef()?.nativeElement;
    if (!menu) return [];
    return Array.from(
      menu.querySelectorAll<HTMLElement>(`${ITEM}:not([disabled]):not([aria-disabled="true"])`),
    );
  }

  private parts(painted: HTMLElement): HTMLElement[] {
    return Array.from(painted.querySelectorAll<HTMLElement>(`[data-round], ${ITEM}`));
  }

  private focusItemAt(index: number): void {
    const items = this.items();
    if (items.length === 0) return;
    const clamped = Math.min(Math.max(index, 0), items.length - 1);
    items[clamped].focus({ preventScroll: true });
  }

  private moveFocus(delta: number): void {
    const items = this.items();
    if (items.length === 0) return;
    const current = items.indexOf(this.document.activeElement as HTMLElement);
    const next = current === -1 ? 0 : (current + delta + items.length) % items.length;
    items[next].focus({ preventScroll: true });
  }

  private reposition(menu: HTMLElement): void {
    const view = this.isBrowser ? this.document.defaultView : null;
    if (!view) return;
    const anchor = this.at ?? this.triggerRef().nativeElement.getBoundingClientRect();
    const least = this.covered() ? COVER_WIDTH : NEXT_MENU_WIDTH;
    const width = this.next() ? Math.max(this.menuWidth(), least) : this.menuWidth();
    this.position.set(placeMenu(anchor, { width, height: menu.scrollHeight }, view));
  }
}

const shade = ({ hue, saturation }: Tint, light: number): string =>
  `hsl(${hue} ${saturation}% ${light}%)`;

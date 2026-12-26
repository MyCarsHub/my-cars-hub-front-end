import {
  DestroyRef,
  Directive,
  ElementRef,
  Injectable,
  Signal,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

import type { IconName } from '../icon/icon-set';

/** Quanto a barra ocupa embaixo da tela: respiro, 62px de barra e a área segura do iPhone. */
export const DOCK_SPACE = 'calc(4.625rem + max(0.75rem, env(safe-area-inset-bottom)))';

/** A ação de uma página que não é uma rota (abrir uma folha). */
export interface DockOffer {
  readonly label: () => string;
  /** O desenho da ação na barra do detalhe. */
  readonly icon?: () => IconName;
  /** Ação de só olhar (abrir um documento): o botão da barra é o claro, não o laranja. */
  readonly quiet?: () => boolean;
  /** A ação laranja da página é outra: o botão redondo da barra fica neutro. */
  readonly neutral?: () => boolean;
  /** `from` é o botão da barra: é a ele que o foco volta. */
  run(from?: HTMLElement): void;
}

/**
 * O que a página mostra no topo do celular, no visual novo: `place`, o título com o sino e a conta;
 * `detail`, só o título (voltar, agir e os 3 pontos ficam na barra); `form`, o voltar, o título e a
 * conta, porque a barra não está na tela. `null`: computador ou visual de hoje.
 */
export type PhoneHead = 'place' | 'detail' | 'form' | null;

function latest(offers: Signal<readonly DockOffer[]>): Signal<DockOffer | null> {
  return computed(() => offers().at(-1) ?? null);
}

/** O que a página aberta e a barra de baixo combinam entre si. */
@Injectable({ providedIn: 'root' })
export class DockStore {
  private readonly offers = signal<readonly DockOffer[]>([]);
  private readonly backs = signal<readonly DockOffer[]>([]);
  private readonly menus = signal<readonly DockOffer[]>([]);

  /** A barra está na tela? Quem escreve é só o `ShellDock`. */
  readonly visible = signal(false);
  /** Com a barra na tela, o que o botão laranja dela cria na página aberta. Escreve só o `ShellDock`. */
  readonly create = signal<string | null>(null);
  /** O topo da página aberta. Escreve só o `ShellDock`. */
  readonly head = signal<PhoneHead>(null);
  /** No `form`, a página acima desta: o voltar de quem chegou direto por um link. */
  readonly up = signal<string | null>(null);
  /** O rodapé da página (`app-sticky-action-bar`) responde pelo voltar: o do topo não aparece. */
  readonly footerBack = signal(false);
  /** A ação da página aberta, se ela oferece uma. */
  readonly offer = latest(this.offers);
  /** O voltar e o menu de 3 pontos da página, que no detalhe moram na barra. */
  readonly back = latest(this.backs);
  readonly menu = latest(this.menus);
  /** A page of the menu whose round button in the bar opens its own 3 dots (`offerPageMenu`). */
  readonly menuInPlace = computed(() => this.head() === 'place' && this.offer()?.icon?.() === 'more');

  /** Devolve quem retira a oferta. */
  take(offer: DockOffer, slot: 'action' | 'back' | 'menu' = 'action'): () => void {
    const list = slot === 'back' ? this.backs : slot === 'menu' ? this.menus : this.offers;
    list.update((all) => [...all, offer]);
    return () => list.update((all) => all.filter((one) => one !== offer));
  }
}

/**
 * A página oferece a ação enquanto `ready`, sem depender de um botão desenhado nela (o flutuante só
 * aparece depois de rolar, ou com a lista cheia). Chame no construtor.
 */
export function offerDockAction(
  label: string | (() => string),
  ready: () => boolean,
  run: () => void,
  icon?: IconName,
  neutral?: () => boolean,
): void {
  const store = inject(DockStore);
  effect((onCleanup) => {
    if (ready()) onCleanup(store.take({ label: typeof label === 'string' ? () => label : label, run, icon: icon && (() => icon), neutral }));
  });
}

/**
 * A page of the menu without anything to create: on the phone, the round button beside the bar opens
 * the page's `app-actions-menu page`, in grey. Call it in the constructor.
 */
export function offerPageMenu(ready: () => boolean): void {
  const store = inject(DockStore);
  const offer: DockOffer = {
    label: () => store.menu()?.label() ?? 'Mais ações',
    icon: () => 'more',
    neutral: () => true,
    run: (from) => store.menu()?.run(from),
  };
  effect((onCleanup) => {
    if (ready() && store.head() === 'place') onCleanup(store.take(offer));
  });
}

/**
 * No botão flutuante de criar de uma página: com a barra de baixo na tela, ele cede o lugar ao
 * botão laranja dela, que faz o mesmo clique. Sem a barra, o botão fica como está.
 */
@Directive({
  selector: 'button[appDockAction]',
  host: { '[style.display]': "store.visible() ? 'none' : null" },
})
export class DockActionOffer {
  /** Nome do botão na barra ("Novo ganho"). */
  readonly label = input.required<string>({ alias: 'appDockAction' });

  protected readonly store = inject(DockStore);
  private readonly button = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;

  constructor() {
    inject(DestroyRef).onDestroy(
      this.store.take({ label: this.label, run: () => this.button.click() }),
    );
  }
}

/**
 * No botão "Novo" do topo de uma lista: some enquanto o botão laranja da barra de baixo cria a mesma
 * coisa. Sem a barra (computador, visual de hoje) ou sem criar nela, o botão fica como está.
 */
@Directive({
  selector: '[appDockCreate]',
  host: { '[style.display]': "store.create() ? 'none' : null" },
})
export class DockCreate {
  protected readonly store = inject(DockStore);
}

/**
 * O "voltar" que a página desenha (um link): no detalhe do celular ele some daqui e vira a seta da
 * barra de baixo, que faz o mesmo clique.
 */
@Directive({
  selector: 'a[appDockBack]',
  host: { '[style.display]': "store.head() === 'detail' ? 'none' : null" },
})
export class DockBack {
  /** Para onde volta ("Multas"). */
  readonly label = input.required<string>({ alias: 'appDockBack' });

  protected readonly store = inject(DockStore);
  private readonly link = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    inject(DestroyRef).onDestroy(
      this.store.take({ label: this.label, run: () => this.link.click() }, 'back'),
    );
  }
}

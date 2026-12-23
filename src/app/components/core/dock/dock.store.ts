import {
  DestroyRef,
  Directive,
  ElementRef,
  Injectable,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

/** Quanto a barra ocupa embaixo da tela: respiro, 62px de barra e a área segura do iPhone. */
export const DOCK_SPACE = 'calc(4.625rem + max(0.75rem, env(safe-area-inset-bottom)))';

/** A ação de uma página que não é uma rota (abrir uma folha). */
export interface DockOffer {
  readonly label: () => string;
  run(): void;
}

/** O que a página aberta e a barra de baixo combinam entre si. */
@Injectable({ providedIn: 'root' })
export class DockStore {
  private readonly offers = signal<readonly DockOffer[]>([]);

  /** A barra está na tela? Quem escreve é só o `ShellDock`. */
  readonly visible = signal(false);
  /** A ação da página aberta, se ela oferece uma. */
  readonly offer = computed(() => this.offers().at(-1) ?? null);

  /** Devolve quem retira a oferta. */
  take(offer: DockOffer): () => void {
    this.offers.update((all) => [...all, offer]);
    return () => this.offers.update((all) => all.filter((one) => one !== offer));
  }
}

/**
 * A página oferece a ação enquanto `ready`, sem depender de um botão desenhado nela (o flutuante só
 * aparece depois de rolar, ou com a lista cheia). Chame no construtor.
 */
export function offerDockAction(label: string, ready: () => boolean, run: () => void): void {
  const store = inject(DockStore);
  effect((onCleanup) => {
    if (ready()) onCleanup(store.take({ label: () => label, run }));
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

import { type Signal, computed, linkedSignal } from '@angular/core';

import { type Tint, namedTint, photoTint } from '../../../utils/photo-tint';

/** O menu com capa: a foto do registro no topo e a cor dela pintando o painel. */
export interface MenuCoverSource {
  /** Endereço da foto. Sem ela (ou se não der para ler) vale a cor do cadastro. */
  readonly photo?: string | null;
  /** A cor do registro, texto livre ("Prata"). */
  readonly color?: string | null;
}

/** As duas cores da capa. Começa na do cadastro e passa para a da foto quando ela é lida. */
export class MenuTint {
  private readonly tint = linkedSignal<Tint>(() => namedTint(this.cover()?.color));
  readonly top = computed(() => shade(this.tint(), 33));
  readonly bottom = computed(() => shade(this.tint(), 17));
  private lastRead: string | null = null;

  constructor(
    private readonly cover: Signal<MenuCoverSource | null>,
    private readonly document: Document,
  ) {}

  async read(): Promise<void> {
    const photo = this.cover()?.photo ?? null;
    if (!photo || photo === this.lastRead) return;
    this.lastRead = photo;
    const tint = await photoTint(photo, this.document);
    if (tint && this.cover()?.photo === photo) this.tint.set(tint);
  }
}

const shade = ({ hue, saturation }: Tint, light: number): string =>
  `hsl(${hue} ${saturation}% ${light}%)`;

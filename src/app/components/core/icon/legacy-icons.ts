import type { IconName } from './icon-set';
import type { IconSize } from './icon';

/**
 * Nome antigo → nome do jogo. A ÚNICA tabela: os seis componentes de ícone que já existiam mantêm
 * seletor, entradas e nomes, e no visual novo desenham por aqui. Cada um indexa a própria seção com
 * a própria união de nomes, então um nome antigo sem par não compila.
 *
 * As seções são separadas porque o mesmo nome quis dizer coisas diferentes: o `check` do KPI é um
 * disco com o certo dentro, o dos outros é só o certo.
 *
 * Tela nova usa `<app-icon>` direto. Quando o visual antigo sair, isto sai junto.
 */
export const LEGACY_ICONS = {
  /** `app-contract-icon` */
  contract: {
    file: 'file',
    fileUp: 'file-up',
    fileText: 'file',
    check: 'check',
    checkCircle: 'check-circle',
    sparkles: 'sparkles',
    layers: 'layers',
    pen: 'edit',
    shield: 'shield-check',
    eyeOff: 'eye-off',
    eye: 'eye',
    info: 'info',
    clock: 'clock',
    arrowRight: 'arrow-right',
    arrowLeft: 'arrow-left',
    chevronDown: 'chevron-down',
    download: 'download',
    x: 'close',
    alert: 'alert',
    refresh: 'refresh',
    copy: 'copy',
    trash: 'trash',
    listChecks: 'list-checks',
    lock: 'lock',
  },
  /** `app-members-icon` */
  members: {
    kebab: 'more',
    resend: 'refresh',
    userMinus: 'user-minus',
    userPlus: 'user-plus',
    users: 'users',
    mail: 'mail',
    check: 'check',
    clock: 'clock',
    x: 'close',
    xCircle: 'close-circle',
    briefcase: 'briefcase',
    car: 'car',
    key: 'key',
    chevR: 'chevron-right',
    arrowR: 'arrow-right',
    info: 'info',
    link: 'link',
    message: 'chat',
  },
  /** `app-kpi-glyph` */
  kpi: {
    receipt: 'receipt',
    check: 'check-circle',
    clock: 'clock',
    alert: 'alert',
    contract: 'file',
    coin: 'money',
    calendar: 'calendar',
    shield: 'shield',
    car: 'car',
    user: 'user',
    wrench: 'wrench',
    camera: 'camera',
    x: 'close-circle',
    key: 'key',
    swap: 'swap',
  },
  /** `app-vehicle-icon` */
  vehicle: {
    fine: 'alert',
    money: 'money',
    card: 'card',
    insurance: 'shield',
    inspection: 'camera',
    maintenance: 'wrench',
    key: 'key',
    car: 'car',
    document: 'file',
    pen: 'edit',
    pause: 'pause-circle',
    tag: 'tag',
    check: 'check',
    plus: 'plus',
    user: 'user',
    calendar: 'calendar',
    clock: 'clock',
    alert: 'alert',
    wrench: 'wrench',
    shield: 'shield',
    camera: 'camera',
    swap: 'swap',
    x: 'close',
    'map-pin': 'map-pin',
  },
  /** `app-inventory-icon` */
  inventory: {
    spare: 'tire',
    jack: 'car-jack',
    wrench: 'lug-wrench',
    triangle: 'alert',
    key: 'key',
    document: 'file',
    tag: 'tag',
    phone: 'smartphone',
    cable: 'cable',
    mat: 'floor-mat',
    box: 'box',
  },
  /** `app-owner-nav-icon` */
  ownerNav: {
    home: 'home',
    cars: 'car',
    fines: 'alert',
    payouts: 'money',
  },
} as const satisfies Record<string, Record<string, IconName>>;

/** O tamanho do jogo mais perto do que a tela pedia; no meio do caminho, o maior. */
export function nearestIconSize(px: number): IconSize {
  if (px < 18) return 16;
  if (px < 22) return 20;
  if (px < 26) return 24;
  return px < 34 ? 28 : 40;
}

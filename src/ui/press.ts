const LONG_PRESS_MS = 420;
const HOVER_MS = 220;
const SLOP = 14;

export interface PressHandlers {
  send(goat: number): void;
  describe(goat: number): string;
  /** A goat under this point that isn't a DOM node (the canvas ones). */
  hitTest(x: number, y: number): number;
}

/**
 * Tap to send, long-press or hover for the name (§14.3). The goat is captured on the way
 * down, so a lane shifting under a finger can't send the wrong one. Pointer-up is used
 * instead of click, which browsers drop when the pressed child gets re-rendered.
 */
export function installPresses(root: HTMLElement, handlers: PressHandlers): () => void {
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);

  let press: { goat: number; button: HTMLElement | null; x: number; y: number; long: boolean } | null = null;
  let timer = 0;
  let hovered = -1;

  const hide = (): void => {
    clearTimeout(timer);
    tip.hidden = true;
  };
  const show = (goat: number, x: number, y: number): void => {
    tip.textContent = handlers.describe(goat);
    tip.hidden = false;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half + 8, Math.min(innerWidth - half - 8, x))}px`;
    tip.style.top = `${Math.max(8, y - 54)}px`;
  };
  const goatUnder = (target: EventTarget | null, x: number, y: number): number => {
    if (!(target instanceof Element)) return -1;
    const named = target.closest<HTMLElement>('[data-goat]') ?? target.closest<HTMLElement>('[data-send]');
    if (named) return Number(named.dataset.goat ?? named.dataset.send);
    return target instanceof HTMLCanvasElement ? handlers.hitTest(x, y) : -1;
  };

  const down = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    hide();
    const button = (event.target as Element).closest<HTMLElement>('[data-send]');
    const { clientX: x, clientY: y } = event;
    press = { goat: button ? Number(button.dataset.send) : -1, button, x, y, long: false };
    const named = goatUnder(event.target, x, y);
    if (named < 0) return;
    timer = window.setTimeout(() => {
      if (press) press.long = true;
      show(named, x, y);
    }, LONG_PRESS_MS);
  };
  const move = (event: PointerEvent): void => {
    const { clientX: x, clientY: y } = event;
    if (press) {
      if (Math.hypot(x - press.x, y - press.y) > SLOP) clearTimeout(timer);
      return;
    }
    if (event.pointerType !== 'mouse') return;
    const goat = goatUnder(event.target, x, y);
    if (goat === hovered) return;
    hovered = goat;
    hide();
    if (goat >= 0) timer = window.setTimeout(() => show(goat, x, y), HOVER_MS);
  };
  const up = (event: PointerEvent): void => {
    const current = press;
    press = null;
    hide();
    if (!current?.button || current.long || current.goat < 0) return;
    const box = current.button.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) handlers.send(current.goat);
  };
  const cancel = (): void => {
    press = null;
    hovered = -1;
    hide();
  };
  // Keyboard and assistive-tech activation arrive as a click with no pointer detail.
  const click = (event: MouseEvent): void => {
    const button = (event.target as Element).closest<HTMLElement>('[data-send]');
    if (button && event.detail === 0) handlers.send(Number(button.dataset.send));
  };
  const menu = (event: Event): void => event.preventDefault();

  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('pointerleave', cancel);
  root.addEventListener('click', click);
  root.addEventListener('contextmenu', menu);
  return () => {
    hide();
    tip.remove();
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up);
    root.removeEventListener('pointercancel', cancel);
    root.removeEventListener('pointerleave', cancel);
    root.removeEventListener('click', click);
    root.removeEventListener('contextmenu', menu);
  };
}

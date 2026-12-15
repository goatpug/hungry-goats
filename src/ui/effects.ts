import { FOODS } from '../sim/foods';
import type { Point } from '../render/geometry';
import { element, icon } from './html';

export const centre = (target: Element): Point => {
  const box = target.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};

/** Short-lived DOM goats for trips between the canvas and the panels (§15.1). */
export function flyGoat(from: Point, to: Point, duration: number, lift: number, done?: () => void): void {
  const ghost = element(`<span class="flyer">${icon('goat')}</span>`);
  document.body.append(ghost);
  const frames: Keyframe[] = [];
  const top = Math.min(from.y, to.y) - lift;
  const mid = { x: (from.x + to.x) / 2, y: top };
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * mid.x + t * t * to.x;
    const y = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * mid.y + t * t * to.y;
    frames.push({ transform: `translate(${x - 18}px,${y - 18}px) scale(${1 - t * 0.3})` });
  }
  const animation = ghost.animate(frames, { duration, easing: 'ease-in-out', fill: 'forwards' });
  const finish = (): void => {
    ghost.remove();
    done?.();
  };
  animation.onfinish = finish;
  animation.oncancel = finish;
}

/** A little hop and gone, for lane goats whose food ran out (§8.2). */
export function hopAway(from: Point): void {
  const ghost = element(`<span class="flyer">${icon('goat')}</span>`);
  document.body.append(ghost);
  const at = (dy: number, scale: number): string =>
    `translate(${from.x - 18}px,${from.y - 18 + dy}px) scale(${scale})`;
  ghost.animate(
    [
      { transform: at(0, 1), opacity: 1 },
      { transform: at(-28, 1.1), opacity: 1, offset: 0.45 },
      { transform: at(-12, 0.3), opacity: 0 },
    ],
    { duration: 420 },
  ).onfinish = () => ghost.remove();
}

export function foodConfetti(count: number): () => void {
  const layer = element('<div class="confetti" aria-hidden="true"></div>');
  for (let i = 0; i < count; i++) {
    const piece = element(icon(FOODS[i % FOODS.length]!.id));
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.animationDelay = `${Math.random() * 0.9}s`;
    piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 160}px`);
    piece.style.setProperty('--spin', `${(Math.random() - 0.5) * 720}deg`);
    layer.append(piece);
  }
  document.body.append(layer);
  const timer = setTimeout(() => layer.remove(), 4200);
  return () => {
    clearTimeout(timer);
    layer.remove();
  };
}

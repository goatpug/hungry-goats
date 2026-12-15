import { TEXT_EMOJI } from '../render/art';
import type { IconName } from '../render/art';

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const icon = (name: IconName, extra = ''): string => `<i class="ico ico-${name} ${extra}" aria-hidden="true"></i>`;

/** Escapes text, then swaps any emoji we bundle for our own art. */
export function rich(text: string): string {
  let out = esc(text);
  for (const [char, name] of Object.entries(TEXT_EMOJI)) {
    out = out.replaceAll(char, `<span role="img" aria-label="${char}">${icon(name)}</span>`);
  }
  return out;
}

export function element<T extends HTMLElement = HTMLElement>(html: string): T {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild as T;
}

export function find<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Missing ${selector}`);
  return found;
}

/** Only touches the DOM when the markup changes, so animations and hovers survive. */
export function setHtml(target: HTMLElement & { lastHtml?: string }, html: string): boolean {
  if (target.lastHtml === html) return false;
  target.lastHtml = html;
  target.innerHTML = html;
  return true;
}

/** Restarts a CSS animation class. */
export function pulse(target: Element | null | undefined, className: string): void {
  if (!target) return;
  target.classList.remove(className);
  void target.getBoundingClientRect();
  target.classList.add(className);
  setTimeout(() => target.classList.remove(className), 600);
}

import type { App } from './app';
import { element, find } from './html';

export interface DialogOptions {
  title: string;
  body: string;
  buttons: { label: string; kind?: 'primary' | 'danger'; run?: () => void }[];
  /** What Escape does. Omit for dialogs that need an answer. */
  dismiss?: () => void;
  className?: string;
  /** Extra keys, by lowercase `event.key`. */
  keys?: Record<string, () => void>;
}

export interface Dialog {
  root: HTMLElement;
  close(): void;
}

const open: { root: HTMLElement; onKey(event: KeyboardEvent): void }[] = [];
let nextId = 0;

export const dialogOpen = (): boolean => open.length > 0;

document.addEventListener('keydown', (event) => open.at(-1)?.onKey(event));

/** A modal. Everything under it goes inert, and it carries its own mute button (§14.5). */
export function openDialog(app: App, options: DialogOptions): Dialog {
  const id = `dialog-${++nextId}`;
  const root = element(
    `<div class="veil">
      <section class="dialog ${options.className ?? ''}" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1">
        <button class="round mute" data-mute></button>
        <h2 id="${id}">${options.title}</h2>
        <div class="dialog-body">${options.body}</div>
        <div class="buttons"></div>
      </section>
    </div>`,
  );
  const panel = find(root, '.dialog');
  const before = document.activeElement as HTMLElement | null;
  const below = open.at(-1)?.root ?? app.root;
  below.inert = true;

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    const at = open.findIndex((entry) => entry.root === root);
    if (at >= 0) open.splice(at, 1);
    root.remove();
    (open.at(-1)?.root ?? app.root).inert = false;
    if (before?.isConnected) before.focus({ preventScroll: true });
  };
  const choose = (run?: () => void): void => {
    if (closed) return;
    close();
    run?.();
  };

  const row = find(root, '.buttons');
  for (const { label, kind, run } of options.buttons) {
    const button = element<HTMLButtonElement>(`<button class="btn ${kind ?? ''}">${label}</button>`);
    button.addEventListener('click', () => choose(run));
    row.append(button);
  }

  const entry = {
    root,
    onKey(event: KeyboardEvent): void {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const run = options.keys?.[key] ?? (key === 'escape' ? options.dismiss : undefined);
      if (!run) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      choose(run);
    },
  };
  open.push(entry);
  document.body.append(root);
  app.paintMute(root);
  (row.querySelector<HTMLButtonElement>('.primary') ?? panel).focus({ preventScroll: true });
  return { root, close };
}

export function closeAllDialogs(app: App): void {
  for (const { root } of open.splice(0)) root.remove();
  app.root.inert = false;
}

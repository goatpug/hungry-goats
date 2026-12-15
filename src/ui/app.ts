import { GameAudio } from '../audio/sfx';
import { loadSave, writeSave } from '../persist';
import type { SaveData } from '../persist';
import { closeAllDialogs } from './dialog';
import { icon } from './html';

export interface Screen {
  root: HTMLElement;
  /** Called once the root is in the document and has a size. */
  mounted?(): void;
  destroy?(): void;
  settingsChanged?(): void;
}

const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');

export class App {
  save: SaveData;
  readonly audio: GameAudio;
  private screen: Screen | null = null;
  /** Bumped by every navigation, so a slow level load can tell it has gone stale. */
  navigation = 0;

  constructor(readonly root: HTMLElement) {
    this.save = loadSave();
    this.audio = new GameAudio(this.save);
    for (const type of ['pointerdown', 'pointerup', 'keydown'] as const) {
      document.addEventListener(type, () => this.audio.unlock(), { capture: true });
    }
    document.addEventListener('click', (event) => {
      if (!(event.target as Element).closest('[data-mute]')) return;
      this.save.settings.sound = !this.save.settings.sound;
      this.settingsChanged();
    });
    systemMotion.addEventListener('change', () => this.applySettings());
    this.applySettings();
  }

  get reducedMotion(): boolean {
    return this.save.settings.reducedMotion ?? systemMotion.matches;
  }

  show(screen: Screen): void {
    this.navigation++;
    this.screen?.destroy?.();
    closeAllDialogs(this);
    this.screen = screen;
    this.root.replaceChildren(screen.root);
    this.paintMute(screen.root);
    screen.mounted?.();
  }

  persist(): void {
    writeSave(this.save);
  }

  settingsChanged(): void {
    this.persist();
    this.applySettings();
  }

  private applySettings(): void {
    const html = document.documentElement;
    html.classList.toggle('reduced', this.reducedMotion);
    html.classList.toggle('colorblind', this.save.settings.colorblind);
    this.audio.refresh();
    this.paintMute(document);
    this.screen?.settingsChanged?.();
  }

  paintMute(scope: ParentNode): void {
    const on = this.save.settings.sound;
    for (const button of scope.querySelectorAll<HTMLElement>('[data-mute]')) {
      button.innerHTML = icon(on ? 'sound' : 'muted');
      button.setAttribute('aria-label', on ? 'Mute' : 'Unmute');
    }
  }
}

import { SPEEDS, freshSave } from '../persist';
import type { App } from './app';
import { openDialog } from './dialog';
import { find, icon } from './html';

export function openSettings(app: App, options: { onClose?: () => void; onReset?: () => void } = {}): void {
  const { settings } = app.save;
  const toggle = (key: string, label: string, on: boolean): string =>
    `<label class="setting"><span>${label}</span><input type="checkbox" role="switch" data-key="${key}" ${on ? 'checked' : ''}></label>`;

  const { root } = openDialog(app, {
    title: `${icon('gear')} Settings`,
    className: 'settings',
    body: `
      ${toggle('sound', 'Sound', settings.sound)}
      ${toggle('music', 'Music', settings.music)}
      <fieldset class="speeds"><legend>Game speed</legend>
        ${SPEEDS.map(
          (speed) =>
            `<label><input type="radio" name="speed" value="${speed}" ${speed === settings.speed ? 'checked' : ''}><span>${speed}×</span></label>`,
        ).join('')}
      </fieldset>
      ${toggle('colorblind', 'Colorblind mode', settings.colorblind)}
      ${toggle('reducedMotion', 'Reduced motion', app.reducedMotion)}
      ${options.onReset ? '<button class="link danger-text" data-reset>Reset progress…</button>' : ''}`,
    buttons: [{ label: 'Done', kind: 'primary', run: options.onClose }],
    dismiss: options.onClose ?? (() => {}),
  });

  find(root, '.dialog-body').addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    const { key } = input.dataset;
    if (key === 'sound' || key === 'music' || key === 'colorblind' || key === 'reducedMotion') {
      settings[key] = input.checked;
      if (key === 'music' && input.checked) settings.sound = true;
    } else if (input.name === 'speed') {
      settings.speed = SPEEDS.find((speed) => String(speed) === input.value) ?? 1;
    }
    find<HTMLInputElement>(root, '[data-key="sound"]').checked = settings.sound;
    app.settingsChanged();
  });

  root.querySelector('[data-reset]')?.addEventListener('click', () => {
    openDialog(app, {
      title: 'Reset all progress?',
      body: '<p>Stars, hay bales and tutorial cards go back to the start. The goats will forget you.</p>',
      dismiss: () => {},
      buttons: [
        { label: 'Keep it', kind: 'primary' },
        {
          label: 'Reset everything',
          kind: 'danger',
          run: () => {
            const fresh = freshSave();
            app.save.stars = fresh.stars;
            app.save.skipped = fresh.skipped;
            app.save.baleBites = fresh.baleBites;
            app.save.boosters = fresh.boosters;
            app.save.seen = fresh.seen;
            app.persist();
            options.onReset?.();
          },
        },
      ],
    });
  });
}

import { LAYERS } from '../pipeline/guide';
import type { Run } from '../pipeline/run';
import type { SignName, SignSpot } from '../world/world';
import { find, make, makeButton } from './dom';

const LABELS: Readonly<Record<SignName, string>> = { raw: 'Raw', bronze: 'Bronze', silver: 'Silver', gold: 'Gold', aside: 'Set aside' };

/** Real buttons that hang over the stations, and become a plain row when 3D is unavailable. */
export class Signs {
  private readonly signs = new Map<SignName, { button: HTMLButtonElement; count: HTMLElement }>();

  constructor(onVisit: (name: SignName) => void) {
    for (const name of [...LAYERS, 'aside'] as const) {
      const count = make('span', { className: 'count' });
      const button = makeButton('sign', () => onVisit(name), LABELS[name], ' ', count);
      button.dataset.layer = name;
      this.signs.set(name, { button, count });
      find('#signs', HTMLElement).append(button);
    }
  }

  /** Counts the records that each layer holds so far. */
  show(run: Run, stepIndex: number): void {
    const reached = run.steps.slice(0, stepIndex + 1);
    const current = run.steps[stepIndex]?.layer;
    const aside = reached.reduce((sum, { name, removed }) => sum + (name === 'duplicates' ? 0 : removed.size), 0);
    for (const [name, { button, count }] of this.signs) {
      const held = name === 'aside' ? aside : (reached.filter(({ layer }) => layer === name).at(-1)?.records.length ?? 0);
      count.textContent = held > 0 ? String(held) : '';
      button.classList.toggle('current', name === current);
      if (name === current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      if (name === 'aside') button.hidden = aside === 0;
    }
  }

  hang(spots: readonly SignSpot[]): void {
    for (const { name, x, y } of spots) {
      const button = this.signs.get(name)?.button;
      if (button) button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  takeDown(): void {
    for (const { button } of this.signs.values()) button.removeAttribute('style');
  }
}

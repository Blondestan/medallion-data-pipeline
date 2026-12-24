import type { Setting } from '../app';
import { MESS_LEVELS, type MessLevel } from '../pipeline/generate';
import { SCENARIOS, type ScenarioName } from '../pipeline/scenarios';
import type { Words } from '../words';
import { find } from './dom';

export interface Choice {
  scenario: ScenarioName;
  mess: MessLevel;
}

const ROLL_MILLISECONDS = 650;

/** The parchment scroll that greets the visitor. It rolls away when they go outside. */
export class Scroll {
  private readonly dialog = find('#scroll', HTMLDialogElement);
  private rolling = 0;

  constructor(
    words: Words,
    { season, automatic, isAutomatic, time }: Setting,
    private readonly calm: boolean,
    private readonly onClose: (choice: Choice) => void,
  ) {
    find('#scroll-intro', HTMLElement).textContent = words.intro;
    const begin = find('#begin', HTMLButtonElement);
    begin.textContent = words.begin;
    begin.addEventListener('click', () => this.close());
    find('.seasons a[data-to="auto"]', HTMLAnchorElement).textContent = `Auto (${automatic})`;
    find(`.seasons a[data-to="${isAutomatic ? 'auto' : season}"]`, HTMLAnchorElement).setAttribute('aria-current', 'page');

    if (time) {
      for (const link of document.querySelectorAll<HTMLAnchorElement>('.seasons a')) link.search += `&time=${time}`;
    }

    this.dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) this.close();
    });
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.close();
    });
    // Browsers may let Escape close a dialog at once, so everything that follows closing starts here.
    this.dialog.addEventListener('close', () => {
      window.clearTimeout(this.rolling);
      this.rolling = 0;
      this.dialog.classList.remove('unrolled');
      this.onClose(this.choice());
    });
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.close();
    });
  }

  open(): void {
    if (this.dialog.open) return;
    this.dialog.showModal();
    // Reading the size first makes the browser animate from the rolled-up state.
    this.dialog.getBoundingClientRect();
    this.dialog.classList.add('unrolled');
  }

  private close(): void {
    if (this.rolling) return;
    this.dialog.classList.remove('unrolled');
    this.rolling = window.setTimeout(() => this.dialog.close(), this.calm ? 0 : ROLL_MILLISECONDS);
  }

  private choice(): Choice {
    return { scenario: chosen('scenario', SCENARIOS), mess: chosen('mess', MESS_LEVELS) };
  }
}

/** Reads a group of radio buttons, and accepts only the options that the code knows. */
function chosen<T extends string>(name: string, options: Readonly<Record<T, unknown>>): T {
  const { value } = find(`input[name="${name}"]:checked`, HTMLInputElement);
  if (!Object.hasOwn(options, value)) throw new Error(`Unknown option: ${value}`);
  return value as T;
}

import type { Run, Step } from '../pipeline/run';
import { showConclusions } from './conclusions';
import { find, make, makeButton } from './dom';
import { showStep } from './tables';
import { showTrail } from './trail';
import { count } from './wording';

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The page under the 3D world. It explains one step and shows its data. */
export class Ledger {
  private readonly place = find('#step-place', HTMLElement);
  private readonly title = find('#step-title', HTMLElement);
  private readonly text = find('#step-text', HTMLElement);
  private readonly numbers = find('#step-numbers', HTMLElement);
  private readonly sql = find('#step-sql', HTMLDetailsElement);
  private readonly view = find('#step-view', HTMLElement);
  private readonly pages = find('.pages', HTMLElement);
  private readonly back = find('#back', HTMLButtonElement);
  private readonly next = find('#next', HTMLButtonElement);
  private readonly dots = find('#steps', HTMLElement);

  constructor(
    private readonly onTurn: (change: number) => void,
    private readonly onJump: (index: number) => void,
    private readonly onFollow: (record: number | null) => void,
  ) {
    this.back.addEventListener('click', () => this.onTurn(-1));
    this.next.addEventListener('click', () => this.onTurn(1));
  }

  show(run: Run, index: number): void {
    const step = run.steps[index];
    if (!step) return;
    const last = run.steps.length - 1;
    this.place.textContent = `${capital(step.layer)}, step ${index + 1} of ${run.steps.length}`;
    this.title.textContent = step.title;
    this.text.textContent = step.text;
    this.numbers.textContent = describeNumbers(step, run.steps[index - 1]);
    this.sql.hidden = step.sql === undefined;
    find('#step-sql code', HTMLElement).textContent = step.sql ?? '';
    if (index === 0 && document.activeElement === this.back) this.next.focus();
    this.back.disabled = index === 0;
    this.next.textContent = index === last ? 'New data' : 'Next step';
    // The dots are made again, so the one in use would lose the focus.
    const hadDot = this.dots.contains(document.activeElement);
    this.showDots(run, index);
    this.showView(run, index);
    if (hadDot) this.dots.querySelector<HTMLElement>('[aria-current]')?.focus();
  }

  follow(run: Run, index: number, record: number): void {
    this.view.replaceChildren(
      ...showTrail(run, record, () => {
        this.onFollow(null);
        this.showView(run, index);
        this.view.querySelector<HTMLElement>(`[aria-label="Follow record ${record}"]`)?.focus();
      }),
    );
    this.view.scrollTop = 0;
    const heading = this.view.querySelector('h3');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView();
  }

  focusNext(): void {
    this.next.focus();
  }

  private showView(run: Run, index: number): void {
    const step = run.steps[index];
    if (!step) return;
    this.view.replaceChildren(
      ...(step.name === 'conclude' ? showConclusions(run) : showStep(step, run.steps[index - 1], (record) => this.onFollow(record))),
    );
    this.view.scrollTop = 0;
    this.pages.scrollTop = 0;
  }

  private showDots(run: Run, index: number): void {
    this.dots.replaceChildren(
      ...run.steps.map((step, at) => {
        const dot = makeButton('dot', () => this.onJump(at), String(at + 1));
        dot.setAttribute('aria-label', `Step ${at + 1}, ${step.layer}: ${step.title}`);
        if (at === index) dot.setAttribute('aria-current', 'step');
        dot.dataset.layer = step.layer;
        dot.classList.toggle('done', at < index);
        return make('li', {}, dot);
      }),
    );
  }
}

function describeNumbers(step: Step, before: Step | undefined): string {
  if (!before) return `${step.records.length} lines in ${step.tables.length} files.`;
  if (step.name === 'conclude') return `Based on ${step.records.length} clean payments.`;
  if (step.removed.size === 0) return `All ${step.records.length} records go on.`;
  const { size } = step.removed;
  const fate = step.name === 'duplicates' ? count(size, 'was a second copy', 'were second copies') : `${size} set aside`;
  return `${before.records.length} records came in, ${step.records.length} go on, ${fate}.`;
}

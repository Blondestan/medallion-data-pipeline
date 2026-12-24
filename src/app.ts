import { type Daylight, atTime, daylightAt, lightName } from './daylight';
import { today } from './pipeline/calendar';
import { type Run, runPipeline } from './pipeline/run';
import { type Season, pickNumber } from './season';
import { find } from './ui/dom';
import { Ledger } from './ui/ledger';
import { type Choice, Scroll } from './ui/scroll';
import { Signs } from './ui/signs';
import { WORDS } from './words';
import { coinSpots } from './world/coins';
import { type SignName, World } from './world/world';

const BATCHES = 1_000_000;
const CLOCK_MILLISECONDS = 60_000;

export interface Setting {
  season: Season;
  /** The season that the date and hemisphere give. */
  automatic: Season;
  isAutomatic: boolean;
  layout: number;
  /** A time such as 21:30 to show instead of the clock, or null. */
  time: string | null;
}

/** Connects the pipeline, the scroll, the ledger and the 3D world. */
export class App {
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly ledger = new Ledger(
    (change) => this.turn(change),
    (index) => this.goTo(index),
    (record) => this.follow(record),
  );
  private readonly signs = new Signs((name) => this.visit(name));
  private readonly scroll: Scroll;
  private world: World | null = null;
  private choice: Choice = { scenario: 'bakery', mess: 'messy' };
  private run: Run | null = null;
  private index = 0;

  constructor(private readonly setting: Setting) {
    const { season } = setting;
    document.documentElement.dataset.season = season;
    this.scroll = new Scroll(WORDS[season], setting, this.calm, (choice) => this.begin(choice));
    find('#open-scroll', HTMLButtonElement).addEventListener('click', () => this.scroll.open());
    find('#new-batch', HTMLButtonElement).addEventListener('click', () => this.newData());
  }

  start(search: string): void {
    this.followClock();
    window.setInterval(() => this.followClock(), CLOCK_MILLISECONDS);
    // A page that embeds this one has its own way back, and a framed link could not leave the frame.
    find('#home', HTMLAnchorElement).hidden = window.parent !== window;
    this.enterWorld();
    this.load(pickNumber(search, 'batch', BATCHES));
    this.scroll.open();
  }

  /** The light of this moment, which the colours of the page then follow. */
  private followClock(): Daylight {
    const { season, time } = this.setting;
    const now = new Date();
    const light = daylightAt(time ? atTime(now, time) : now, season);
    document.documentElement.dataset.light = lightName(light);
    return light;
  }

  private enterWorld(): void {
    const canvas = find('#world', HTMLCanvasElement);
    try {
      const { season, layout } = this.setting;
      this.world = new World(
        canvas,
        season,
        layout,
        this.calm,
        (spots) => this.signs.hang(spots),
        () => this.followClock(),
      );
    } catch {
      this.leaveWorld();
      return;
    }
    canvas.addEventListener('webglcontextlost', () => this.leaveWorld());
    new ResizeObserver(() => this.world?.resize()).observe(canvas);
    canvas.addEventListener('pointermove', (event) => this.world?.walkToScreen(event.clientX, event.clientY));
    canvas.addEventListener('click', (event) => {
      this.world?.walkToScreen(event.clientX, event.clientY);
      const record = this.world?.recordAt(event.clientX, event.clientY) ?? null;
      if (record !== null) this.follow(record);
    });
    this.world.start();
  }

  /** Goes on without the landscape when the browser cannot draw 3D. */
  private leaveWorld(): void {
    this.world?.dispose();
    this.world = null;
    this.signs.takeDown();
    document.documentElement.classList.add('flat');
  }

  private begin(choice: Choice): void {
    const isSame = choice.scenario === this.choice.scenario && choice.mess === this.choice.mess;
    this.choice = choice;
    if (!isSame) this.load(this.run?.recipe.batch ?? 0);
    this.ledger.focusNext();
  }

  private newData(): void {
    this.load(pickNumber('', 'batch', BATCHES));
  }

  private load(batch: number): void {
    this.run = runPipeline({ ...this.choice, batch, loadedOn: today(new Date()) });
    this.goTo(0, true);
  }

  private turn(change: number): void {
    if (this.run && this.index + change >= this.run.steps.length) this.newData();
    else this.goTo(this.index + change);
  }

  private visit(name: SignName): void {
    const { steps } = this.run ?? { steps: [] };
    this.goTo(steps.findIndex((step) => (name === 'aside' ? step.name === 'check' : step.layer === name)));
  }

  private goTo(index: number, isFresh = false): void {
    const step = this.run?.steps[index];
    if (!this.run || !step) return;
    this.index = index;
    this.ledger.show(this.run, index);
    this.signs.show(this.run, index);
    this.world?.showStep(coinSpots(this.run, index), step.layer, isFresh);
    if (step.name === 'conclude') this.world?.celebrate();
  }

  private follow(record: number | null): void {
    this.world?.mark(record);
    if (this.run && record !== null) this.ledger.follow(this.run, this.index, record);
  }
}

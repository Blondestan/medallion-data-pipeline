import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Daylight } from '../daylight';
import { LAYERS, type Layer } from '../pipeline/guide';
import { seededRandom } from '../random';
import type { Season } from '../season';
import { Player } from './characters';
import { type CoinSpot, METALS, PEN, STATION_GAP, STATION_RADIUS, stationX } from './coins';
import { type Lamp, bakeLamps, halos, swarm } from './lamps';
import { LANTERNS, NIGHT_PROPS } from './lanterns';
import layouts from './layouts.json';
import { moodFor } from './lighting';
import { Model, lampPower, showLamps, solidMaterial } from './model';
import { type Spot, pushOut, shortestTurn } from './movement';
import { PROPS, desk, islet, medal, pen } from './props';
import { THEMES, type Theme } from './themes';

const ROAM = { x: 10, back: -3.4, front: 3.6 };
const PARKING = 3.1;
const DRIFT_AREA = { width: 40, height: 9, depth: 20 };
const SPEED = 7.5;
const FLIGHT_SECONDS = 0.9;
const MOST_DELAY = 0.7;
const MAX_COINS = 256;
/** Scenery that only sways does not need more frames than this. */
const IDLE_FRAME_SECONDS = 1 / 24;
const MEDAL_SPOT = -2.35;
/** Seconds between two looks at the clock. */
const CLOCK_STEP = 10;
/** Coins keep a light of their own in the dark, so that their metal stays easy to tell. */
const COIN_LIGHT = 0.42;

const OBSTACLES: readonly { centre: Spot; radius: number }[] = [
  ...LAYERS.map((layer) => ({ centre: { x: stationX(layer), z: 0 }, radius: STATION_RADIUS + 0.55 })),
  { centre: PEN, radius: PEN.half + 0.65 },
];

export type SignName = Layer | 'aside';

export interface SignSpot {
  name: SignName;
  x: number;
  y: number;
}

/** Everything that shows only in the dark. */
interface Night {
  parts: Object3D[];
  shines: PointsMaterial[];
  animate: ((time: number) => void) | null;
}

interface Coin {
  from: CoinSpot;
  to: CoinSpot;
  /** Seconds in flight. Negative while it waits for its turn. */
  age: number;
}

export function layoutCount(season: Season): number {
  return layouts[season].length;
}

/** The 3D landscape. It shows where the records are, but knows nothing about the data. */
export class World {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(18, 1, 1, 120);
  private readonly theme: Theme;
  private readonly player: Player;
  private readonly sun = new DirectionalLight();
  private readonly ambient = new HemisphereLight();
  private readonly sky = new Color();
  private readonly fog = new Fog(0, 27, 52);
  private readonly ground: Mesh;
  private readonly stations: Model;
  private readonly scenery: Model;
  /** What the light of lamps falls on. */
  private readonly landscape: Object3D[];
  /** Made when it first gets dark. */
  private night: Night | null = null;
  private nextLook = 0;
  private readonly drift: Points<BufferGeometry, PointsMaterial> | null;
  private readonly target = new Vector3(stationX('raw'), 0, PARKING);
  private readonly raycaster = new Raycaster();
  private readonly coinMesh = new InstancedMesh(
    coinShape(),
    showLamps(new MeshLambertMaterial({ flatShading: true })),
    MAX_COINS,
  );
  private coins: Coin[] = [];
  private marked: number | null = null;
  private lastFrame = 0;
  private cheer = 0;
  private focus = stationX('raw');
  private view = this.focus;
  private viewLimit = 0;
  private distance = 20;
  private isBusy = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly season: Season,
    private readonly layout: number,
    private readonly calm: boolean,
    /** Called whenever the signs have to move on the screen. */
    private readonly onView: (spots: readonly SignSpot[]) => void,
    /** The light of this moment. */
    private readonly daylight: () => Daylight,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.theme = THEMES[season];

    this.scene.background = this.sky;
    this.scene.fog = this.fog;
    this.addLights();

    this.ground = this.buildGround();
    this.stations = this.buildStations();
    this.scenery = buildScenery(season, layout, PROPS);
    this.landscape = [this.ground, this.stations.build(), this.scenery.build()];
    this.scene.add(...this.landscape);

    this.player = new Player(season);
    this.player.root.position.copy(this.target);
    this.coinMesh.castShadow = true;
    this.coinMesh.receiveShadow = true;
    this.coinMesh.frustumCulled = false;
    this.coinMesh.count = 0;
    this.scene.add(this.player.root, this.coinMesh);

    this.drift = calm ? null : this.buildDrift();
    if (this.drift) this.scene.add(this.drift);
  }

  start(): void {
    this.renderer.setAnimationLoop((now) => this.frame(now / 1000));
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }

  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(width, height, false);

    this.camera.aspect = width / height;
    const reach = Math.tan((this.camera.fov / 2) * (Math.PI / 180));
    // Narrow screens see the station in use and its neighbours, wide screens see them all.
    this.distance = Math.max(4.1 / reach, 3.6 / (reach * this.camera.aspect));
    this.viewLimit = Math.max(0, STATION_GAP * 1.5 + 2.6 - this.distance * reach * this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.fog.near = this.distance + 8;
    this.fog.far = this.distance + 34;
    this.view = this.wantedView();
    this.placeCamera();
    this.isBusy = true;
  }

  /** Sends the coins to their next places, and the player along with them. */
  showStep(spots: readonly CoinSpot[], layer: Layer, isFresh: boolean): void {
    this.coins = spots.slice(0, MAX_COINS).map((to, index) => {
      const from = isFresh ? { ...to, y: to.y + 7 } : (this.coins[index]?.to ?? to);
      const age = this.calm ? FLIGHT_SECONDS : -(index / spots.length) * MOST_DELAY;
      return { from, to, age };
    });
    this.coinMesh.count = this.coins.length;
    this.marked = null;
    this.focus = stationX(layer);
    this.walkTo(this.focus, PARKING);
    this.isBusy = true;
  }

  /** Makes one record stand out, or none. */
  mark(record: number | null): void {
    this.marked = record === null ? null : record - 1;
    this.isBusy = true;
  }

  celebrate(): void {
    if (!this.calm) this.cheer = 1;
  }

  /** Sends the player towards the ground under a point on the screen. */
  walkToScreen(clientX: number, clientY: number): void {
    this.aim(clientX, clientY);
    const hit = this.raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3());
    if (hit) this.walkTo(hit.x, hit.z);
  }

  /** The record whose coin lies under a point on the screen. */
  recordAt(clientX: number, clientY: number): number | null {
    this.aim(clientX, clientY);
    this.coinMesh.computeBoundingSphere();
    const [hit] = this.raycaster.intersectObject(this.coinMesh);
    return hit?.instanceId === undefined ? null : hit.instanceId + 1;
  }

  private aim(clientX: number, clientY: number): void {
    const box = this.canvas.getBoundingClientRect();
    const pointer = new Vector2(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1);
    this.raycaster.setFromCamera(pointer, this.camera);
  }

  private frame(time: number): void {
    if (time >= this.nextLook) {
      this.nextLook = time + CLOCK_STEP;
      this.applyLight(this.daylight());
    }
    const isIdle = !this.isBusy;
    if (isIdle && (this.calm || time - this.lastFrame < IDLE_FRAME_SECONDS)) return;
    const delta = Math.min(time - this.lastFrame, 0.05);
    this.lastFrame = time;

    const hasWalked = this.movePlayer(delta, time);
    const hasFlown = this.moveCoins(delta);
    const hasPanned = this.moveView(delta);
    this.isBusy = hasWalked || hasFlown || hasPanned;
    if (!this.calm) {
      this.cheer = Math.max(0, this.cheer - delta * 0.4);
      if (this.isAtSea()) this.animateWater(this.ground, time);
      this.night?.animate?.(time);
      if (this.drift) this.animateDrift(this.drift, delta, time);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private wantedView(): number {
    return Math.min(this.viewLimit, Math.max(-this.viewLimit, this.focus));
  }

  private moveView(delta: number): boolean {
    const gap = this.wantedView() - this.view;
    if (Math.abs(gap) < 0.01) return false;
    this.view += this.calm ? gap : gap * Math.min(1, delta * 4);
    this.placeCamera();
    return true;
  }

  private placeCamera(): void {
    this.camera.position.set(this.view, this.distance * 0.62 + 0.8, this.distance * 0.78);
    this.camera.lookAt(this.view, 0.8, 0);
    this.camera.updateMatrixWorld();
    this.onView([
      ...LAYERS.map((name) => ({ name, ...this.toScreen(stationX(name), 3.55, MEDAL_SPOT) })),
      { name: 'aside', ...this.toScreen(PEN.x, 0, PEN.z + PEN.half + 0.2) },
    ]);
  }

  private moveCoins(delta: number): boolean {
    let isMoving = false;
    const matrix = new Matrix4();
    const color = new Color();
    this.coins.forEach((coin, index) => {
      const { from, to } = coin;
      coin.age = Math.min(coin.age + delta, FLIGHT_SECONDS);
      if (coin.age < FLIGHT_SECONDS) isMoving = true;
      const part = Math.max(0, coin.age) / FLIGHT_SECONDS;
      const eased = part * part * (3 - 2 * part);
      const between = (start: number, end: number) => start + (end - start) * eased;
      const travels = Math.hypot(to.x - from.x, to.z - from.z);
      const isMarked = index === this.marked;
      const lift = Math.sin(part * Math.PI) * Math.min(2.2, travels * 0.5) + (isMarked ? 0.9 : 0);
      const size = Math.max(between(from.gone ? 0 : 1, to.gone ? 0 : 1) * (isMarked ? 1.9 : 1), 0.001);
      const tilt = between(from.tilt, to.tilt) + (isMarked ? 0.9 : 0);
      matrix.compose(
        new Vector3(between(from.x, to.x), between(from.y, to.y) + lift, between(from.z, to.z)),
        new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), tilt),
        new Vector3(size, size, size),
      );
      this.coinMesh.setMatrixAt(index, matrix);
      const shown = part < 0.5 ? from : to;
      color.set(shown.color);
      if (shown.mix) color.lerp(new Color(shown.mix.color), shown.mix.part);
      if (isMarked) color.set(this.theme.ribbon);
      this.coinMesh.setColorAt(index, color);
    });
    this.coinMesh.instanceMatrix.needsUpdate = true;
    if (this.coinMesh.instanceColor) this.coinMesh.instanceColor.needsUpdate = true;
    return isMoving;
  }

  private walkTo(x: number, z: number): void {
    this.target.set(Math.min(ROAM.x, Math.max(-ROAM.x, x)), 0, Math.min(ROAM.front, Math.max(ROAM.back, z)));
    this.isBusy = true;
  }

  private movePlayer(delta: number, time: number): boolean {
    const { root } = this.player;
    const before = { x: root.position.x, z: root.position.z };
    const gap = { x: this.target.x - before.x, z: this.target.z - before.z };
    const distance = Math.hypot(gap.x, gap.z);
    if (distance > 0.05) {
      const step = this.calm ? distance : Math.min(distance, SPEED * delta * Math.min(1, 0.25 + distance / 2));
      root.position.x += (gap.x / distance) * step;
      root.position.z += (gap.z / distance) * step;
    }
    for (const { centre, radius } of OBSTACLES) {
      const { x, z } = pushOut(root.position, centre, radius, this.target);
      root.position.x = x;
      root.position.z = z;
    }

    const moved = { x: root.position.x - before.x, z: root.position.z - before.z };
    const speed = delta > 0 && !this.calm ? Math.hypot(moved.x, moved.z) / delta : 0;
    const heading = speed > 0.4 ? Math.atan2(moved.x, moved.z) : 0;
    const turn = shortestTurn(root.rotation.y, heading);
    root.rotation.y += turn * (this.calm ? 1 : Math.min(1, delta * 9));
    this.player.animate({ speed, delta, time: this.calm ? 0 : time, cheer: this.cheer });
    return speed > 0.05 || Math.abs(turn) > 0.02 || this.cheer > 0;
  }

  private animateWater(water: Mesh, time: number): void {
    const position = water.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      position.setY(i, Math.sin(x * 0.7 + time * 1.1) * 0.07 + Math.cos(z * 0.9 + x * 0.3 + time * 0.8) * 0.07 - 0.1);
    }
    position.needsUpdate = true;
    water.geometry.computeVertexNormals();
  }

  private animateDrift(drift: Points, delta: number, time: number): void {
    const { fall, sway } = this.theme.drift;
    const position = drift.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) - fall * delta;
      position.setX(i, position.getX(i) + Math.sin(time + i) * sway * delta);
      position.setY(i, y < 0 ? DRIFT_AREA.height : y);
    }
    position.needsUpdate = true;
  }

  private addLights(): void {
    const light = this.sun;
    light.position.set(...this.theme.sun.from);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 1024);
    light.shadow.radius = 3;
    light.shadow.normalBias = 0.04;
    Object.assign(light.shadow.camera, { left: -22, right: 22, top: 13, bottom: -11, near: 1, far: 50 });
    this.scene.add(light, this.ambient);
  }

  private applyLight(light: Daylight): void {
    const mood = moodFor(this.theme, light);
    this.sky.copy(mood.sky);
    this.fog.color.copy(mood.sky);
    this.sun.color.copy(mood.sun);
    this.sun.intensity = mood.sunPower;
    this.ambient.color.copy(mood.above);
    this.ambient.groundColor.copy(mood.below);
    this.ambient.intensity = mood.ambient;
    this.drift?.material.color.set(this.theme.drift.color).multiply(mood.shade);

    lampPower.value = light.lamps;
    this.player.light(light.lamps);
    if (light.lamps > 0) this.night ??= this.buildNight();
    this.night?.parts.forEach((part) => (part.visible = light.lamps > 0));
    this.night?.shines.forEach((shine) => (shine.opacity = light.lamps));
    this.isBusy = true;
  }

  /** Lanterns, lights on the scenery and fireflies. Their light is stored in the landscape once. */
  private buildNight(): Night {
    const lanterns = new Model();
    LAYERS.forEach((layer, at) => {
      for (const side of [-1, 1]) {
        const place = [stationX(layer) + side * 1.75, 0, -1.85] as const;
        lanterns.include(LANTERNS[this.season](at + (side + 1) / 2), { at: place });
      }
    });
    const extras = buildScenery(this.season, this.layout, NIGHT_PROPS);
    const groups: Lamp[][] = [this.stations, this.scenery, lanterns, extras].flatMap(({ lampGroups }) => lampGroups);
    const added = [lanterns.build(), extras.build()];
    for (const root of [...this.landscape, ...added]) {
      root.traverse((item) => {
        if (item instanceof Mesh && item.material === solidMaterial) bakeLamps(item.geometry, groups);
      });
    }

    const glow = halos(groups.flat(), 1.7);
    const flies = this.theme.flies && !this.calm ? swarm(this.theme.flies, DRIFT_AREA, seededRandom(13)) : null;
    const points = flies ? [glow, flies.points] : [glow];
    const parts: Object3D[] = [...added, ...points];
    this.scene.add(...parts);
    return { parts, shines: points.map(({ material }) => material), animate: flies?.animate ?? null };
  }

  private buildGround(): Mesh {
    const plane = new PlaneGeometry(90, 60, 45, 30);
    plane.rotateX(-Math.PI / 2);
    const random = seededRandom(7);
    const position = plane.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const isFar = Math.abs(position.getX(i)) > 12 || Math.abs(position.getZ(i)) > 7;
      const bump = isFar && !this.isAtSea() ? random() * 0.3 - 0.2 : 0;
      position.setXYZ(i, position.getX(i) + random() * 0.8, bump, position.getZ(i) + random() * 0.8);
    }

    const geometry = plane.toNonIndexed();
    const shades = this.theme.ground.map((color) => new Color(color));
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 9) {
      const shade = shades[random() > 0.5 ? 1 : 0] ?? new Color();
      for (let corner = 0; corner < 9; corner += 3) shade.toArray(colors, i + corner);
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    const ground = new Mesh(geometry, solidMaterial);
    ground.receiveShadow = true;
    return ground;
  }

  private isAtSea(): boolean {
    return this.theme.plots === null;
  }

  /** Four round plots joined by a path, or four islands joined by buoys. */
  private buildStations(): Model {
    const stations = new Model();
    const { plots } = this.theme;
    for (const layer of LAYERS) {
      const x = stationX(layer);
      if (plots === null) {
        stations.include(islet(STATION_RADIUS), { at: [x, 0, 0] }).include(islet(0.9), { at: [x, -0.02, MEDAL_SPOT] });
      } else {
        stations
          .tube(STATION_RADIUS, STATION_RADIUS + 0.1, 0.2, plots.rim, { at: [x, 0.08, 0] }, 22)
          .tube(STATION_RADIUS - 0.14, STATION_RADIUS - 0.14, 0.05, plots.top, { at: [x, 0.2, 0] }, 22);
      }
      const marker = layer === 'raw' ? desk(seededRandom(3)) : medal(METALS[layer], this.theme.ribbon);
      stations.include(marker, { at: [x, 0.1, MEDAL_SPOT] });
    }

    const end = STATION_GAP * 1.5;
    if (plots === null) {
      for (let x = -end; x <= end; x += 0.8) {
        const isOnIsland = LAYERS.some((layer) => Math.abs(x - stationX(layer)) < STATION_RADIUS + 0.3);
        if (!isOnIsland) stations.ball(0.13, '#fffaf0', { at: [x, 0.06, 0] });
      }
    } else {
      stations.box([end * 2, 0.06, 0.9], plots.path, { at: [0, 0.03, 0] });
    }
    return stations.include(pen(PEN.half), { at: [PEN.x, 0, PEN.z] });
  }

  private buildDrift(): Points<BufferGeometry, PointsMaterial> {
    const { color, count, size } = this.theme.drift;
    const random = seededRandom(11);
    const spots = new Float32Array(count * 3);
    for (let i = 0; i < spots.length; i += 3) {
      spots[i] = (random() - 0.5) * DRIFT_AREA.width;
      spots[i + 1] = random() * DRIFT_AREA.height;
      spots[i + 2] = (random() - 0.5) * DRIFT_AREA.depth;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(spots, 3));
    return new Points(geometry, new PointsMaterial({ color, size }));
  }

  private toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const point = new Vector3(x, y, z).project(this.camera);
    const { clientWidth, clientHeight } = this.canvas;
    return { x: ((point.x + 1) / 2) * clientWidth, y: ((1 - point.y) / 2) * clientHeight };
  }
}

function coinShape(): CylinderGeometry {
  const shape = new CylinderGeometry(0.21, 0.21, 0.075, 12);
  const light = new Float32Array(shape.getAttribute('position').count * 3).fill(COIN_LIGHT);
  shape.setAttribute('lamp', new BufferAttribute(light, 3));
  return shape;
}

/** Builds each prop of a layout that the builders know, always with the same random numbers. */
function buildScenery(season: Season, layout: number, builders: Readonly<Record<string, (random: () => number) => Model>>): Model {
  const scenery = new Model();
  (layouts[season][layout] ?? []).forEach((item, index) => {
    const [kind, x, z, turn, size] = item as [string, number, number, number, number];
    const build = builders[kind];
    if (build) scenery.include(build(seededRandom(index + layout * 100)), { at: [x, 0, z], turn: [0, turn, 0], size });
  });
  return scenery;
}

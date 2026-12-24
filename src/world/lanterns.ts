import type { Season } from '../season';
import { Model } from './model';
import { pumpkin } from './props';

const POST = '#7a5233';
const IRON = '#3a3036';
const FIRE = '#ffb62e';
const WINDOW = '#ffcf73';
const LIGHTS = ['#ffd27a', '#ff6b5e', '#8fd3ff', '#8ff0a4'] as const;

/** The carved face of a pumpkin, lit from inside. */
function face(): Model {
  const model = new Model().box([0.24, 0.05, 0.05], FIRE, { at: [0, 0.13, 0.33], glow: true });
  for (const side of [-1, 1]) model.box([0.08, 0.08, 0.05], FIRE, { at: [side * 0.1, 0.27, 0.32], turn: [0, 0, Math.PI / 4], glow: true });
  return model;
}

/** What stands beside each station in the dark. */
export const LANTERNS: Readonly<Record<Season, (index: number) => Model>> = {
  spring: (index) =>
    new Model()
      .box([0.08, 1.4, 0.08], POST, { at: [0, 0.7, 0] })
      .box([0.45, 0.06, 0.06], POST, { at: [0.16, 1.36, 0] })
      .ball(0.2, index % 2 ? '#ffb0c8' : '#ffdc8c', { at: [0.32, 1.08, 0], glow: true }),
  summer: () =>
    new Model()
      .tube(0.05, 0.05, 1.1, POST, { at: [0, 0.55, 0] }, 6)
      .tube(0.15, 0.09, 0.22, IRON, { at: [0, 1.12, 0] }, 7)
      .ball(0.19, '#ffa648', { at: [0, 1.36, 0], size: [1, 1.5, 1], glow: true }),
  autumn: (index) => {
    const size = index % 2 ? 1.2 : 1.5;
    return new Model().include(pumpkin(), { size }).include(face(), { size });
  },
  winter: () =>
    new Model()
      .box([0.42, 0.1, 0.42], IRON, { at: [0, 0.05, 0] })
      .box([0.28, 0.4, 0.28], '#ffc866', { at: [0, 0.3, 0], glow: true })
      .box([0.42, 0.06, 0.42], IRON, { at: [0, 0.53, 0] })
      .tube(0, 0.3, 0.22, '#f7fbff', { at: [0, 0.67, 0], turn: [0, Math.PI / 4, 0] }, 4),
};

/** Christmas lights that wind down around a tree. */
function fairyLights(): Model {
  const model = new Model();
  for (let i = 0; i < 11; i++) {
    const down = i / 10;
    const radius = 0.3 + down * 0.72;
    const angle = i * 1.9;
    model.ball(0.1, LIGHTS[i % LIGHTS.length] ?? WINDOW, { at: [Math.cos(angle) * radius, 2.7 - down * 1.9, Math.sin(angle) * radius], glow: true }, 0);
  }
  return model;
}

function windows(x: number, y: number, z: number): Model {
  const model = new Model();
  for (const side of [-1, 1]) model.box([0.5, 0.5, 0.06], WINDOW, { at: [side * x, y, z], glow: true });
  return model;
}

function bulb(color: string, x: number, y: number, z: number, size = 0.13): Model {
  return new Model().ball(size, color, { at: [x, y, z], glow: true }, 0);
}

/** Lights on the scenery that only show in the dark. They share the place of the prop they belong to. */
export const NIGHT_PROPS: Readonly<Record<string, () => Model>> = {
  blossomTree: () => bulb('#ffdc8c', 0.6, 1.3, 0.6).include(bulb('#ffb0c8', -0.6, 1.4, 0.5)).include(bulb('#ffe9b8', 0.1, 1.2, 0.85)),
  cottage: () => windows(0.95, 0.95, 1.31),
  windmill: () => bulb(WINDOW, 0, 1.4, 1.2, 0.16),
  palmIsland: () => LANTERNS.summer(0),
  galleon: () => bulb(WINDOW, -0.8, 1.7, -2.1, 0.2).include(bulb(WINDOW, 0.8, 1.7, -2.1, 0.2)),
  barrel: () => bulb('#ff6a50', 0, 0.5, 0),
  barn: () => bulb(WINDOW, 0, 1.75, 1.66, 0.16),
  cart: () => bulb(WINDOW, 0.95, 1.5, 1.35, 0.15),
  pumpkinPatch: () => LANTERNS.autumn(0),
  snowPine: fairyLights,
};

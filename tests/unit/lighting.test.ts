import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SEASONS } from '../../src/season';
import { type Lamp, bakeLamps } from '../../src/world/lamps';
import { LANTERNS, NIGHT_PROPS } from '../../src/world/lanterns';
import layouts from '../../src/world/layouts.json';
import { moodFor } from '../../src/world/lighting';
import { Model } from '../../src/world/model';
import { THEMES } from '../../src/world/themes';

describe('lighting', () => {
  it.each(SEASONS)('leaves full daylight in %s exactly as the season paints it', (season) => {
    const { sky, sun, ambient } = THEMES[season];
    const mood = moodFor(THEMES[season], { day: 1, glow: 0, lamps: 0 });
    const hexes = [mood.sky, mood.sun, mood.above, mood.below, mood.shade].map((color) => color.getHex());
    expect(hexes).toEqual([sky, sun.color, ambient.above, ambient.below, '#ffffff'].map((color) => new Color(color).getHex()));
    expect([mood.sunPower, mood.ambient]).toEqual([sun.strength, ambient.strength]);
  });

  it.each(SEASONS)('is darker at night in %s', (season) => {
    const night = moodFor(THEMES[season], { day: 0, glow: 0, lamps: 1 });
    const bright = ({ r, g, b }: Color) => r + g + b;
    expect(bright(night.sky)).toBeLessThan(bright(new Color(THEMES[season].sky)) / 4);
    expect(night.sunPower).toBeLessThan(THEMES[season].sun.strength / 2);
  });

  it('lights corners near a lamp, less with distance, and never too much', () => {
    const shape = new BufferGeometry();
    shape.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 2, 0, 0, 50, 0, 0]), 3));
    shape.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    const lamp: Lamp = { at: new Vector3(0, 1, 0), color: new Color(1, 1, 1), reach: 5 };
    const lightAt = () => [0, 1, 2].map((corner) => shape.getAttribute('lamp').getX(corner));
    bakeLamps(shape, [[lamp], []]);
    const [near = 0, further = 0, away] = lightAt();
    expect(near).toBeGreaterThan(further);
    expect(further).toBeGreaterThan(0);
    expect(away).toBe(0);
    bakeLamps(shape, [Array.from({ length: 50 }, () => lamp)]);
    expect(Math.max(...lightAt())).toBeLessThan(1.2);
  });

  it('moves the lamps of a model along with it', () => {
    const lantern = new Model().ball(0.1, '#ffffff', { at: [0, 1, 0], glow: true });
    const [lamp] = new Model().include(lantern, { at: [5, 0, 2] }).lampGroups.flat();
    expect(lamp?.at.distanceTo(new Vector3(5, 1, 2))).toBeCloseTo(0);
  });

  it.each(SEASONS)('has lanterns at the stations and lights on the scenery in %s', (season) => {
    expect(LANTERNS[season](0).lampGroups.flat().length).toBeGreaterThan(0);
    const kinds = new Set(layouts[season].flat().map(([kind]) => String(kind)));
    expect([...kinds].some((kind) => Object.hasOwn(NIGHT_PROPS, kind))).toBe(true);
  });
});

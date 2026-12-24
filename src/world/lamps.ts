import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Points,
  PointsMaterial,
  Vector3,
} from 'three';

/** A glowing shape, and how far around it things catch its light. */
export interface Lamp {
  at: Vector3;
  color: Color;
  reach: number;
}

/** Lamps never burn a surface out, however many hang together. */
const BRIGHTEST = 1.1;

/**
 * Stores the light of lamps in the corners of a shape. Real lights would cost time for every pixel
 * of every frame; this costs a moment once. Each group holds lamps that stand together.
 */
export function bakeLamps(shape: BufferGeometry, groups: readonly (readonly Lamp[])[]): void {
  const position = shape.getAttribute('position');
  const normal = shape.getAttribute('normal');
  const light = new Float32Array(position.count * 3);
  const circles = groups
    .filter((lamps) => lamps.length)
    .map((lamps) => {
      const middle = lamps.reduce((sum, lamp) => sum.add(lamp.at), new Vector3()).divideScalar(lamps.length);
      return { lamps, middle, radius: Math.max(...lamps.map((lamp) => lamp.at.distanceTo(middle) + lamp.reach)) };
    });
  const point = new Vector3();
  const facing = new Vector3();
  const ray = new Vector3();
  const sum = new Color();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    sum.setRGB(0, 0, 0);
    for (const { lamps, middle, radius } of circles) {
      if (point.distanceToSquared(middle) > radius * radius) continue;
      facing.fromBufferAttribute(normal, i);
      for (const { at, color, reach } of lamps) {
        const distance = ray.copy(at).sub(point).length();
        if (distance >= reach) continue;
        // Light also bends a little around edges, so faces turned away are not black.
        const towards = distance ? Math.max(0, ray.dot(facing) / distance) * 0.75 + 0.25 : 1;
        const strength = (1 - distance / reach) ** 2 * towards;
        sum.r += color.r * strength;
        sum.g += color.g * strength;
        sum.b += color.b * strength;
      }
    }
    const peak = Math.max(sum.r, sum.g, sum.b);
    if (peak > BRIGHTEST) sum.multiplyScalar(BRIGHTEST / peak);
    sum.toArray(light, i * 3);
  }
  shape.setAttribute('lamp', new BufferAttribute(light, 3));
}

/** Soft round shine for all lamps together, in one draw call. */
export function halos(lamps: readonly Lamp[], size: number): Points<BufferGeometry, PointsMaterial> {
  const shape = new BufferGeometry().setFromPoints(lamps.map((lamp) => lamp.at));
  shape.setAttribute('color', new BufferAttribute(new Float32Array(lamps.flatMap((lamp) => lamp.color.toArray())), 3));
  const material = new PointsMaterial({
    size,
    map: shine(),
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const points = new Points(shape, material);
  points.frustumCulled = false;
  return points;
}

function shine(): DataTexture {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const away = Math.hypot((i % size) + 0.5 - size / 2, Math.floor(i / size) + 0.5 - size / 2) / (size / 2);
    pixels.set([255, 255, 255, 255 * 0.55 * Math.max(0, 1 - away) ** 2], i * 4);
  }
  const texture = new DataTexture(pixels, size, size);
  texture.needsUpdate = true;
  return texture;
}

export interface Flies {
  color: string;
  count: number;
  /** Lowest and highest flight over the ground. */
  between: readonly [number, number];
}

/** Small lights that wander over the landscape, such as fireflies. */
export function swarm({ color, count, between: [low, high] }: Flies, area: { width: number; depth: number }, random: () => number) {
  const flies = Array.from({ length: count }, () => ({
    x: (random() - 0.5) * area.width,
    z: (random() - 0.5) * area.depth,
    phase: random() * 6,
  }));
  const tint = new Color(color);
  const points = halos(
    flies.map(() => ({ at: new Vector3(), color: tint, reach: 0 })),
    1.3,
  );
  const animate = (time: number) => {
    const position = points.geometry.getAttribute('position');
    const colors = points.geometry.getAttribute('color');
    flies.forEach(({ x, z, phase }, i) => {
      const height = low + (high - low) * (0.5 + 0.5 * Math.sin(time * 0.7 + phase * 5));
      position.setXYZ(i, x + Math.sin(time * 0.5 + phase) * 1.4, height, z + Math.cos(time * 0.4 + phase * 2) * 1.4);
      const blink = Math.max(0, Math.sin(time * 1.6 + phase * 3)) * 0.85 + 0.15;
      colors.setXYZ(i, tint.r * blink, tint.g * blink, tint.b * blink);
    });
    position.needsUpdate = colors.needsUpdate = true;
  };
  return { points, animate };
}

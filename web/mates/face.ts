import { $ } from '../dom.ts';
import { Bloub } from '../vendor/bloub.js';

/* 表情。库里自带 16 种，另外加四种：头像用的正脸、闭眼睡觉、笑（眼睛弯起来）、低落（库里的高兴和难过眉眼都往里压，看着像生气） */
export const BODY = Object.fromEntries(Bloub.SHAPES.map((s) => [s.id, s.radii]));

const twoEyes = (w, h, tilt = 0) => [
  { w, h, tilt, open: 1 },
  { w, h, tilt: -tilt, open: 1 },
];

export const MOOD = {
  ...Object.fromEntries(Bloub.EXPRESSIONS.map((e) => [e.id, e])),
  face: { id: 'face', gaze: { yaw: 3, pitch: 3, roll: -3 }, split: 18, eyes: twoEyes(0.27, 0.52) },
  asleep: { id: 'asleep', gaze: { yaw: 4, pitch: -9, roll: -4 }, split: 17, eyes: twoEyes(0.34, 0.085) },
  joy: { id: 'joy', gaze: { yaw: 4, pitch: 5, roll: 0 }, split: 18, eyes: twoEyes(0.34, 0.2) },
  down: { id: 'down', gaze: { yaw: 2, pitch: -13, roll: 0 }, split: 17, eyes: twoEyes(0.19, 0.36, 26) },
};

export const MOOD_OF = {
  run: 'attentive',
  wait: 'curious',
  fail: 'down',
  stuck: 'sleepy',
  blocked: 'unimpressed',
  ext: 'unimpressed',
  idle: 'face',
  off: 'asleep',
};

/* 定格的一帧：避开眨眼的那一下 */
export function stillOf(eng, t) {
  let f = eng.sample(t);
  for (let i = 0; i < 40 && !f.eyes.every((y) => y.open > y.rest * 0.98); i++) f = eng.sample((t += 0.1));
  return f;
}

/* 定格的脸：同一个造型加表情只画一次，到处引用 */
const FACES = {};

export function faceId(shape, mood = 'face') {
  const id = `f-${shape}-${mood}`;
  if (FACES[id]) return id;
  FACES[id] = 1;
  const f = stillOf(new Bloub.BotEngine(100, 'idle', BODY[shape], MOOD[mood]), 0);
  $('#faces').insertAdjacentHTML(
    'beforeend',
    `<symbol id="${id}" viewBox="-114 -114 228 228"><path d="${f.bodyPath}" fill="currentColor"/>${f.eyes.map((y) => `<path d="${y.d}" transform="${y.matrix}" fill="#fff"/>`).join('')}</symbol>`,
  );
  return id;
}

/* 墙面 Canvas 用的缓存 Path2D 脸部轮廓（零 DOM 零每帧采样） */
const FACE_CV: Record<string, { body: Path2D; eyes: { path: Path2D; coef: number[] }[]; joy: boolean }> = {};

export function faceCanvas(shape: string, mood = 'face') {
  const id = `${shape}-${mood}`;
  if (FACE_CV[id]) return FACE_CV[id];
  const bodyRadii = BODY[shape] || BODY[Bloub.SHAPES[0].id];
  const expr = MOOD[mood] || MOOD.face;
  const f = stillOf(new Bloub.BotEngine(100, 'idle', bodyRadii, expr), 0);
  const joy = mood === 'joy';
  const entry = {
    body: new Path2D(f.bodyPath),
    eyes: f.eyes.map((y) => ({
      path: new Path2D(joy ? 'M-14 6Q0 -15 14 6' : y.d),
      coef: y.coefficients,
    })),
    joy,
  };
  FACE_CV[id] = entry;
  return entry;
}

import { Bloub } from '../vendor/bloub.js';
import { board, nameOf } from '../../core/context.ts';
import { esc } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { solid } from '../ui/icon.ts';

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

export const faceSVG = (shape, mood) =>
  `<svg class="face" aria-hidden="true"><use href="#${faceId(shape, mood)}"/></svg>`;

export const av = (id, sm, cls = '', mood) => {
  const a = board.actors[id] || board.actors.board;
  return `<i class="av${a.shape ? ' bot' : ''}${sm ? ' sm' : ''}${cls ? ' ' + cls : ''}" style="--c:${a.c}" title="${esc(nameOf(id))}">${a.shape ? faceSVG(a.shape, mood) : solid(a.icon)}</i>`;
};

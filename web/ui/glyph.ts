/* 把图标表里的图标画到画布上。小尺寸用填充的那一版，更清楚 */
type Shape = { p: Path2D; rule: CanvasFillRule; fill: boolean; line: number; alpha: number };
const GLYPHS = new Map<string, Shape[]>();

function pathOf(e: Element): Path2D {
  const n = (k: string) => +(e.getAttribute(k) || 0),
    pts = () => 'M' + (e.getAttribute('points') || '').trim();
  const p = new Path2D(
    e.tagName === 'path'
      ? e.getAttribute('d')
      : e.tagName === 'polygon'
        ? pts() + 'Z'
        : e.tagName === 'polyline'
          ? pts()
          : '',
  );
  if (e.tagName === 'circle') p.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2);
  if (e.tagName === 'ellipse') p.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, Math.PI * 2);
  if (e.tagName === 'rect') p.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'));
  if (e.tagName === 'line') {
    p.moveTo(n('x1'), n('y1'));
    p.lineTo(n('x2'), n('y2'));
  }
  return p;
}

function shapesOf(name: string): Shape[] {
  const hit = GLYPHS.get(name);
  if (hit) return hit;
  const s =
      (name !== 'Record' && document.getElementById(`r-${name}-f`)) || // 待办的圆圈要空心，实心的像做完了
      document.getElementById(`r-${name}`),
    near = (e: Element, k: string) => e.closest(`[${k}]`)?.getAttribute(k);
  const L = [...(s ? s.querySelectorAll('path, circle, ellipse, rect, line, polyline, polygon') : [])].map((e) => {
    const line = !!e.closest('.r-s');
    return {
      p: pathOf(e),
      rule: (near(e, 'fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero') as CanvasFillRule,
      fill: near(e, 'fill') === 'currentColor',
      line: line ? 2 : e.closest('.r-o') ? 0.5 : 0,
      alpha: +(near(e, 'opacity') || 1),
    };
  });
  GLYPHS.set(name, L);
  return L;
}

/* x、y 是左上角，size 是边长 */
export function drawGlyph(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineCap = ctx.lineJoin = 'round';
  const a = ctx.globalAlpha;
  for (const s of shapesOf(name)) {
    ctx.globalAlpha = a * s.alpha;
    if (s.fill) ctx.fill(s.p, s.rule);
    if (s.line) {
      ctx.lineWidth = s.line;
      ctx.stroke(s.p);
    }
  }
  ctx.restore();
}

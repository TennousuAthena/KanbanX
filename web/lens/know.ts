import { oneLine } from '../../core/cards.ts';
import { app, board, inBoard, nameOf } from '../../core/context.ts';
import { bIcon, icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { md, mdi } from '../../core/md.ts';
import { firstSay, knowOf, POL, polOf, TELL, tellName } from '../../core/tells.ts';
import { fmtNear } from '../../core/time.ts';
import { esc } from '../../core/util.ts';
import { askBtn, tellBtns } from '../cards/tell.ts';
import { $ } from '../dom.ts';
import { av } from '../mates/face.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';
import { closeHelp } from '../views/help.ts';
import { closeSwitch } from '../wall/switcher.ts';
import { each, keyed } from './lens.ts';

/* ---------- 要你知道：一页看完，不用一件一件点 ---------- */
const polSeg = (k) =>
  `<span class="seg2 pol">${POL.map(([v, t]) => `<button data-pol="${k}" data-v="${v}" class="${polOf(k) === v ? 'on' : ''}">${t}</button>`).join('')}</span>`;

export function lensKnow(host) {
  const list = each((b) => knowOf(board.state).map((n) => ({ b, n })))
      .flat()
      .sort((x, y) => y.n.at - x.n.at),
    old = each((b) =>
      Object.values(board.state.tells)
        .filter((n) => n.st !== 'new')
        .map((n) => ({ b, n })),
    )
      .flat()
      .sort((x, y) => y.n.at - x.n.at)
      .slice(0, 20);
  if (!host._kn) {
    host.innerHTML = '<div class="kn-b ls-x"></div><div class="kn"></div><div class="kn-o ls-x"></div>';
    host._kn = 1;
  }
  const [bar, K, O] = host.children;
  setHTML(
    bar,
    `${note('已知悉的事项将移至下方')}<span class="sp"></span><button class="btn" data-policy="1">${icon('policy')}通知规则</button>${list.length > 1 ? `<button class="btn on" data-knowall="1">${icon('check')}全部已知悉</button>` : ''}`,
  );
  keyed(
    K,
    list.map(({ b, n }) =>
      inBoard(b, () => {
        const [h, r] = firstSay(n.text),
          c = n.card && board.state.cards[n.card],
          at = `data-b="${b.id}"`;
        return {
          key: b.id + '/' + n.id,
          src: b.id + '/' + (n.card || ''),
          cls: 'kn-i',
          html: `<span class="kd">${icon(n.k)}</span><div><header><b>${tellName(n)}</b>${av(n.by, true)}<span>${esc(nameOf(n.by))}</span>${ui.lens.all || app.mode === 'wall' ? `<span class="sx-b">${icon(bIcon(b))}${esc(b.name)}</span>` : ''}<time>${fmtNear(n.at)}</time></header>${n.tid ? ((q) => (q ? `<p class="kn-q">你的评论：${esc(oneLine(q.text, 60))}</p>` : ''))(board.state.threads[n.tid].msgs.filter((m) => m.by === 'user').pop()) : ''}<h3>${mdi(h)}</h3>${r ? `<div class="md">${md(r)}</div>` : ''}${c ? `<button class="kn-c" ${at} data-go="${c.id}" title="在白板中查看">${icon(kindInfo(c)[0])}${esc(c.title)}</button>` : ''}<footer>${tellBtns(n, at)}${askBtn(n, at)}</footer></div>`,
        };
      }),
    ),
  );
  if (!list.length)
    setHTML(
      K,
      `<div class="sx-none"><h3>暂无新的知会</h3><p>方案调整、进度延后、费用超出，以及对评论的回复，将显示在此处</p></div>`,
    );
  setHTML(
    O,
    old.length
      ? `<h4>已知悉</h4><ul>${old.map(({ b, n }) => inBoard(b, () => `<li><button data-b="${b.id}" data-go="${n.card || ''}">${icon(n.k)}<b>${TELL[n.k][0]}</b><span>${esc(oneLine(firstSay(n.text)[0], 60))}</span><time>${n.st === 'mute' ? '仅记录' : fmtNear(n.at)}</time></button></li>`)).join('')}</ul>`
      : '',
  );
}

/* 什么事要找我：每一类自己定。写进摘要，agent 照着做 */
export function paintPolicy() {
  $('#help').innerHTML =
    `<div class="hp pl"><header><h2>通知规则</h2><button class="tbi" data-hp="x" title="关闭 Esc">${icon('x')}</button></header><p class="pl-n">存在疑问或需要提供材料时，始终会事先确认。以下类别可自行设定。</p><div class="pl-b">${Object.entries(
      TELL,
    )
      .map(
        ([k, [t, d]]) =>
          `<div class="pl-r"><span>${icon(k)}</span><div><b>${t}</b><small>${d}</small></div>${polSeg(k)}</div>`,
      )
      .join(
        '',
      )}</div><footer><p class="pl-n"><b>事先确认</b>：暂停执行，等待确认。<b>事后告知</b>：执行后通知。<b>仅作记录</b>：不通知，仅保留记录。</p></footer></div>`;
  $('#help').hidden = false;
}

export function openPolicy() {
  if (ui.help) closeHelp();
  closePop();
  closeSwitch();
  ui.help = 'policy';
  paintPolicy();
}

/* =========================================================
   就地编辑时的草稿：表单上有哪些栏、每栏写到哪了。
   增删、换次序都改这里，页面跟着变（画法在 Form.svelte）；存的时候也从这里收
   ========================================================= */
import { board } from '../../core/context.ts';
import { kindInfo } from '../../core/labels.ts';
import { clone, same, shortT, uid } from '../../core/util.ts';
import { avatar, type AvatarView } from '../ui/views.ts';

type FieldType = 'line' | 'area' | 'steps' | 'opts' | 'list';

/* 每类卡能改哪些字段 */
const FORM: Record<string, [f: string, name: string, type: FieldType][]> = {
  goal: [
    ['title', '目标', 'line'],
    ['body', '说明', 'area'],
    ['crit', '标准', 'area'],
  ],
  constraint: [
    ['title', '约束', 'line'],
    ['why', '理由', 'area'],
  ],
  decision: [
    ['title', '决策', 'line'],
    ['why', '理由', 'area'],
    ['rejected', '未选', 'list'],
  ],
  question: [
    ['title', '问题', 'line'],
    ['context', '背景', 'area'],
    ['options', '选项', 'opts'],
  ],
  assumption: [
    ['title', '假设', 'line'],
    ['why', '理由', 'area'],
  ],
  activity: [
    ['title', '任务', 'line'],
    ['steps', '步骤', 'steps'],
  ],
  plan: [
    ['title', '任务', 'line'],
    ['sub', '备注', 'area'],
    ['steps', '步骤', 'steps'],
  ],
  result: [
    ['title', '标题', 'line'],
    ['look', '重点', 'area'],
  ], // 数字和图是 agent 量出来的，不能手改，只能评论
  note: [['text', '', 'area']],
};

export const canEdit = (c) => !!FORM[c.kind];
const isText = (t: FieldType) => t === 'line' || t === 'area';

/* 打开那一刻的内容，存的时候拿来比哪些真的改了 */
export function original(c) {
  const o: Record<string, any> = {};
  for (const [f, , t] of FORM[c.kind]) o[f] = isText(t) ? c[f] || '' : clone(c[f] || []);
  return o;
}

/* 一行：a 是正文，b 是选项的说明；k 是步骤的编号，或原来第几个选项（新加的空着） */
let ROWS = 0;
export class Row {
  id = ++ROWS; // 只在页面上认这一行用，不存
  k: string | number;
  lock: boolean;
  a = $state('');
  b = $state('');
  constructor(k: string | number = '', a = '', b = '', lock = false) {
    this.k = k;
    this.a = a;
    this.b = b;
    this.lock = lock;
  }
}

const ADD = { steps: '步骤', opts: '选项', list: '方案' };
const MANY_DONE = 4; // 做完的步骤超过这么多，先收着

export class Field {
  f: string;
  name: string;
  type: FieldType;
  add: string;
  text = $state('');
  rows: Row[] = $state([]);
  held = $state(0); // 收着几步做完的
  constructor(f: string, name: string, type: FieldType, v) {
    this.f = f;
    this.name = name;
    this.type = type;
    this.add = ADD[type] || '';
    if (isText(type)) {
      this.text = v;
      return;
    }
    this.rows = v.map((x, i: number) =>
      type === 'steps'
        ? new Row(x.k, x.t, '', x.s === 'done')
        : type === 'opts'
          ? new Row(i, x.label, x.detail || '')
          : new Row('', x),
    );
    const done = this.rows.filter((r) => r.lock).length;
    this.held = done > MANY_DONE ? done : 0;
  }
  insert(at: number) {
    this.rows.splice(at, 0, new Row(this.type === 'steps' ? uid('s') : ''));
  }
  remove(at: number) {
    this.rows.splice(at, 1);
  }
  move(from: number, to: number) {
    this.rows.splice(to, 0, ...this.rows.splice(from, 1));
  }
  /* 收成要存的样子：空行不要，没动过的选项原样留着 */
  read(orig) {
    if (isText(this.type)) return this.text.trim();
    const rows = this.rows.map((r) => ({ k: r.k, a: r.a.trim(), b: r.b.trim() })).filter((r) => r.a);
    if (this.type === 'list') return rows.map((r) => r.a);
    if (this.type === 'steps') return rows.map((r) => ({ k: r.k, t: r.a }));
    return rows.map(({ k, a, b }) => {
      const o = k === '' ? null : orig[k];
      if (!o) return { label: a, detail: b };
      return o.label === a && (o.detail || '') === b
        ? o
        : { ...o, label: a, detail: b, ...(o.label === a ? {} : { decision: a, short: shortT(a, 12) }) };
    });
  }
}

export class Draft {
  ic: string;
  label: string;
  give: boolean; // 新任务：按钮写“分配”，还能换人
  mates: { id: string; who: AvatarView }[];
  fields: Field[];
  who = $state('');
  asked = $state(false); // 问过要不要放弃了
  moving = $state(0); // 正拖着哪一行
  #orig;
  constructor(c, orig) {
    [this.ic, this.label] = kindInfo(c);
    this.give = c.id === 'new' && c.kind === 'plan';
    this.mates = this.give ? board.agentIds.map((id) => ({ id, who: avatar(id, true) })) : [];
    this.who = c.lane || '';
    this.fields = FORM[c.kind].map(([f, name, type]) => new Field(f, name, type, orig[f]));
    this.#orig = orig;
  }
  field(f: string) {
    return this.fields.find((x) => x.f === f);
  }
  read() {
    return Object.fromEntries(this.fields.map((x) => [x.f, x.read(this.#orig[x.f])])) as Record<string, any>;
  }
  /* 只留真的改了的 */
  patch(vals = this.read()) {
    const was = (f) => (f === 'steps' ? (this.#orig.steps || []).map((s) => ({ k: s.k, t: s.t })) : this.#orig[f]);
    return Object.fromEntries(Object.entries(vals).filter(([f, v]) => !same(v, was(f))));
  }
}

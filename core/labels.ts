/* 卡片类型：图标和两三个字的名字 */
export function kindInfo(c) {
  switch (c.kind) {
    case 'goal':
      return ['goal', '目标'];
    case 'constraint':
      return ['constraint', '约束'];
    case 'decision':
      return ['decision', c.status === 'superseded' ? '已取代' : '决策'];
    case 'question':
      return c.need ? ['need', '待提供'] : ['question', '待决策'];
    case 'assumption':
      return c.status === 'rejected' ? ['rejected', '已否决'] : ['assumption', '假设'];
    case 'activity':
      return c.ext && c.status !== 'done'
        ? ['ext', '等待外部']
        : {
            done: ['done', '已完成'],
            waiting: ['wait', '等待决策'],
            paused: ['paused', '已暂停'],
            failed: ['failed', '出错'],
          }[c.status] || ['activity', '进行中'];
    case 'result':
      return c.stale ? ['again', '待重做'] : ['result', '结果'];
    case 'note':
      return ['note', '便签'];
    case 'plan':
      return c.parked
        ? ['park', '已搁置']
        : c.ext
          ? ['ext', '等待外部']
          : c.status === 'blocked'
            ? ['wait', '等待中']
            : ['plan', '待开始'];
  }
  return ['note', c.kind];
}

export const FIELD_ZH = {
  title: '标题',
  body: '说明',
  crit: '标准',
  why: '理由',
  rejected: '未选',
  context: '背景',
  options: '选项',
  steps: '步骤',
  sub: '备注',
  summary: '说明',
  look: '重点',
  text: '内容',
  mind: '注意',
  media: '附件',
};

export const OP_ZH = {
  answer: '决策',
  confirm: '确认',
  reject: '否决',
  ok: '认可',
  pause: '暂停',
  resume: '继续',
  redo: '重做',
  stale: '待重做',
  skip: '忽略',
  reopen: '重新打开',
  retry: '重试',
  nudge: '催办',
  park: '搁置',
  unpark: '恢复',
  gave: '已提供',
  came: '继续',
  heard: '更正来源',
};

export const ST = {
  run: ['st-run', '进行中', 'load'],
  wait: ['st-wait', '等待决策', 'question'],
  blocked: ['st-blocked', '等待中', 'wait'],
  idle: ['st-idle', '空闲', 'idle'],
  off: ['st-off', '已暂停', 'paused'],
  fail: ['st-fail', '出错', 'failed'],
  stuck: ['st-wait', '无进展', 'eta'],
  ext: ['st-blocked', '等待外部', 'ext'],
};

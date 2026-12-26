import { st } from '../core/cards.ts';
import { board } from '../core/context.ts';
import { asAgent } from '../core/log.ts';
import { askOnce, QH, QT, stepsDone } from './seed.ts';
import { after, QA_SLEEP } from './sim.ts';
import { BEATS_SLEEP, SCRIPT_SLEEP } from './story-sleep.ts';

export const STORIES = {
  sleep: { script: SCRIPT_SLEEP, beats: BEATS_SLEEP, qa: QA_SLEEP },
  paper: {
    script: {},
    qa: {
      d1: [['审稿人可能提出哪些问题？', '可能询问为何未提出新网络，应在结论中说明。']],
      w2: [['剩余哪些内容？', '尚缺训练与指标两节。']],
    },
    beats: {
      write() {
        askOnce('write', () => stepsDone('w2', 2), QT, 'w2');
      },
    },
  },
  talk: { script: {}, qa: { s1: [['汇报时长是多少？', '约 9 分钟，预留 1 分钟提问。']] }, beats: {} },
  dev: {
    script: {},
    qa: {
      xr1: [['是哪两个问题？', '金额小数点丢失；横屏时键盘遮挡按钮。']],
      q1: [['首页是否会拥挤？', '仅放置一张小图，不会拥挤。']],
    },
    beats: {},
  },
  ship: { script: {}, qa: { l2: [['分级是否会被调整？', '一般不会，应用不含社交和付费内容。']] }, beats: {} },
  trip: {
    script: {},
    qa: { d1: [['花期是否准确？', '往年四月上旬满开，出行前将再次确认预报。']] },
    beats: {
      book() {
        askOnce('book', () => stepsDone('h1', 3), QH, 'h1');
        const q = board.state.cards.qh;
        if (q && q.kind === 'decision' && !board.state.ever.h3)
          after('h3', 'book', 1800, () => {
            asAgent.place('book', {
              id: 'h3',
              kind: 'plan',
              lane: 'book',
              status: 'todo',
              title: '预订酒店',
              short: '预订酒店',
              steps: st(['填写订单', '付款', '保存凭证']),
              fin: '已预订四晚',
            });
            asAgent.link('book', 'qh', 'h3', '影响');
          });
      },
    },
  },
};

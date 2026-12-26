/* 演示里几个文件的正文；没有列出的 .md 由结果卡片现写一份 */
export const DOCS = {
  '评测方法.md': () => `# 跨数据集评测方法

> 仅整理评测方法，不比较各方法的得分。

## 三种方法

| 方法 | 是否需要目标库标签 | 篇数 |
|---|---|--:|
| 直接测试 | 否 | 2 |
| 自适应 | 否 | 1 |
| 微调 | 是 | 2 |

## 可借鉴之处

1. **明确说明导联。** 5 篇中仅 2 篇给出了替换规则。
2. **按受试者划分。** 同一受试者的两晚数据不可分属训练集与测试集。
3. 至少报告三项指标：准确率、F1、κ。

## 后续工作

- [x] 列出 5 篇论文的划分方式
- [ ] 选取两篇提供代码的论文进行复现
`,
  'DOD 说明.md': () => `# DOD 数据集

**包含两个子集**，每晚数据均由 5 位技师独立评分。

| 子集 | 人群 | 晚数 |
|---|---|--:|
| DOD-H | 健康人群 | 25 |
| DOD-O | 睡眠呼吸暂停患者 | 55 |

## 5 份评分的合并方式

采用多数投票；票数相同时，以一致性最高的技师为准。

> 5 位技师之间的一致性，可视为模型性能的上限。
`,
  '讲稿.md': () => `# 周五组会讲稿

**开场**（1 分钟）
更换数据集后，模型性能还能保留多少？

**方法**（3 分钟）

1. 仅在一个数据集上训练
2. 直接在另外两个数据集上测试
3. 按睡眠阶段分析性能下降的来源

**结果**（4 分钟）
先展示总表，再展示分阶段的图。

**总结**（1 分钟）
下一步尝试测试时自适应。
`,
  'method.tex': `\\section{Method}
\\subsection{Data}
Single-channel EEG (Fpz-Cz), resampled to 100 Hz,
split into 30-second epochs.

\\subsection{Protocol}
Train on one dataset only. Test on the others as is.`,
  'add.tsx': `export function AddPage() {
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  return (
    <Page>
      <Keypad value={amount} onChange={setAmount} />
      <KindGrid value={kind} onPick={setKind} />
      <Save disabled={!amount || !kind} />
    </Page>
  );
}`,
  'flow.svg': () =>
    `<svg viewBox="0 0 440 190" role="img" aria-label="流程图">${[
      ['一个数据集', '训练', 20],
      ['直接应用', '外部测试', 165],
      ['分阶段', '分析下降', 310],
    ]
      .map(
        ([a, b, x]: [string, string, number], i) =>
          `<rect x="${x}" y="55" width="110" height="80" rx="12"/><text x="${x + 55}" y="91">${a}</text><text x="${x + 55}" y="113">${b}</text>${i < 2 ? `<path d="M${x + 116} 95h21m-6 -5l6 5l-6 5"/>` : ''}`,
      )
      .join('')}</svg>`,
};

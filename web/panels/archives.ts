import { app, archivedProjects, panelShelf } from '../../core/context.ts';
import { bIcon, pIcon } from '../../core/icons.ts';

// 面板列表和看板切换器共用归档分组。上层恢复后，单独归档的子项仍在这里。
export function localArchives(q = '') {
  const counts = new Map<string, number>();
  for (const x of Object.values(app.shelf)) counts.set(x.p, (counts.get(x.p) || 0) + 1);
  const names = new Map(app.projects.map((p) => [p.id, p.name]));
  const projects = archivedProjects().map((p) => ({
    kind: 'project' as const,
    id: p.id,
    ic: pIcon(p),
    t: p.name,
    d: '项目 · ' + (p.boards.length + (counts.get(p.id) || 0)) + ' 个看板',
    time: app.panels.archivedProjects[p.id],
  }));
  const boards = panelShelf().map(({ b, p, t }) => ({
    kind: 'board' as const,
    id: b.id as string,
    ic: bIcon(b),
    t: b.name as string,
    d: '看板 · ' + (names.get(p) || '原项目'),
    time: t as number,
  }));
  return [...projects, ...boards]
    .filter((x) => !q || (x.t + x.d).toLowerCase().includes(q))
    .sort((a, b) => b.time - a.time);
}

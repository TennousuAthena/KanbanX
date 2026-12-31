import type { Project } from './types.ts';

export const MAIN_PANEL = 'main';

export interface Panel {
  id: string;
  name: string;
  chat: any[];
  icon?: string;
  color?: string;
  archivedAt?: number;
  active?: string;
  mode?: 'board' | 'wall';
}

export interface Panels {
  current: string;
  list: Panel[];
  owners: Record<string, string>; // 未指定的项目归主面板
  archivedProjects: Record<string, number>;
}

/* 整组归档只改变可见性，内部项目、排序、单独归档的看板和总览对话各自保留。 */
export const availablePanels = (panels: Panels) => panels.list.filter((p) => !p.archivedAt);

export function initialPanels(saved?: Panels, projects: Project[] = [], chat = []): Panels {
  const main: Panel = saved?.list?.find((p) => p.id === MAIN_PANEL) || { id: MAIN_PANEL, name: '主面板', chat };
  const list = [main];
  for (const p of saved?.list || []) {
    if (p.id && !list.some((x) => x.id === p.id)) list.push(p);
  }
  const owners: Record<string, string> = {};
  const archivedProjects: Record<string, number> = {};
  for (const p of projects) {
    const id = saved?.owners?.[p.id];
    if (id && id !== MAIN_PANEL && list.some((x) => x.id === id)) owners[p.id] = id;
    const time = saved?.archivedProjects?.[p.id];
    if (time) archivedProjects[p.id] = time;
  }
  if (list.every((p) => p.archivedAt)) delete main.archivedAt;
  const current = (list.find((p) => !p.archivedAt && p.id === saved?.current) || list.find((p) => !p.archivedAt)).id;
  return { current, list, owners, archivedProjects };
}

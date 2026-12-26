/* 演示内容：示例看板、演示场景、真实运行记录 */
import { samples } from '../web/samples.ts';
import { DOCS } from './docs.ts';
import { addRuns } from './runs.ts';
import { addScenes } from './scenes.ts';
import { addStories, DEMO_PIC } from './seed.ts';

export function addDemo() {
  Object.assign(samples.pics, DEMO_PIC);
  Object.assign(samples.docs, DOCS);
  addStories();
  addScenes();
  addRuns();
}

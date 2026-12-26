import { $ } from '../dom.ts';
import { thumb } from '../lens/lens.ts';
import { show } from '../ui/show.svelte.ts';
import { type Counts, pillsView } from './view.ts';
import Pills from './Pills.svelte';

let last: Counts = { run: 0, stuck: 0, todo: 0, res: 0, know: 0 };

/* 换了视角，选中的底色从原来那个滑到现在这个 */
export function paintPills(n = last) {
  last = n;
  const P = $('#pills'),
    old = $('.on', P),
    m = pillsView(n),
    moved = !old || old.dataset.lens !== m.on,
    was = moved && old && old.getBoundingClientRect();
  show(P, Pills, m);
  if (moved) thumb($('.on', P), was);
}

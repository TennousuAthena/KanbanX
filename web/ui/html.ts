import type { Attachment } from 'svelte/attachments';
import { setHTML } from './patch.ts';

/* 排好版的长文字放进元素里：再变时照样只改变了的地方，不整段重来。
   用法：<div class="md" {@attach html(m.md)}></div> */
export const html =
  (h: string): Attachment =>
  (el) => {
    setHTML(el, h);
  };

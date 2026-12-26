import { copyFileSync, readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const at = (f) => new URL(f, import.meta.url);

/* 图标表直接写进页面，断网也能用；构建完放回根目录的 demo.html，演示和服务用的是同一个文件 */
const page = {
  name: 'kanbanx-page',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace('<!-- icons -->', () => readFileSync(at('web/icons.html'), 'utf8').trim()),
  },
  writeBundle: () => copyFileSync(at('dist/index.html'), at('demo.html')),
};

export default defineConfig({
  plugins: [svelte(), viteSingleFile({ removeViteModuleLoader: true }), page],
  build: { target: 'esnext', cssMinify: false, reportCompressedSize: false },
});

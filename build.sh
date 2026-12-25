#!/bin/sh
# 把 src/ 里的几段按编号顺序拼成一个单文件页面 demo.html
cd "$(dirname "$0")" && cat src/[0-9]* > demo.html && echo "built demo.html ($(wc -c < demo.html | tr -d ' ') bytes)"

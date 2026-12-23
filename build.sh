#!/bin/bash
# 重新打包 飞白.html。依赖装在本机临时目录，不在这个文件夹里留小文件。
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
DEPS="${FEIBAI_DEPS:-/tmp/feibai/deps}"
if [ ! -d "$DEPS/node_modules/three" ] || [ ! -x "$DEPS/node_modules/.bin/esbuild" ]; then
  echo "第一次打包，正在把 three.js 和 esbuild 装到 $DEPS"
  mkdir -p "$DEPS" && cd "$DEPS" && { [ -f package.json ] || npm init -y >/dev/null; }
  npm i three@0.188.0 esbuild@0.28.2 --no-audit --no-fund --silent
fi
FEIBAI_DEPS="$DEPS" node "$HERE/src/build.mjs" "$@"

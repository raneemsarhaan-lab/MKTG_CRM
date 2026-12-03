#!/usr/bin/env bash
# Build the sheet lab: a standalone page that mounts the real VideoSheet with a
# stub host, for scenarios.mjs to drive. No database, no login, no Next server.
# See specs/008-video-sheet-view/quickstart.md §2.
set -euo pipefail
LAB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$LAB/../.." && pwd)"
OUT="$LAB/out"
mkdir -p "$OUT"

node "$LAB/gen.mjs" "$ROOT" "$OUT"

"$ROOT/node_modules/.bin/esbuild" "$LAB/entry.tsx" \
  --bundle --outfile="$OUT/bundle.js" --jsx=automatic --format=iife \
  --alias:@/actions/media="$LAB/media-stub.ts" \
  --alias:@/actions/space-stages="$LAB/space-stages-stub.ts" \
  --alias:@/actions/sheet-comments="$LAB/comments-stub.ts" \
  --alias:@/actions/task-fields="$LAB/task-fields-stub.ts" \
  --alias:@/actions/fields="$LAB/fields-stub.ts" \
  --alias:@/actions/tasks="$LAB/tasks-stub.ts" \
  --alias:@/actions/tags="$LAB/tags-stub.ts" \
  --alias:@/actions/content="$LAB/content-stub.ts" \
  --alias:next/navigation="$LAB/nav-stub.ts" \
  --alias:@="$ROOT/src" \
  --define:process.env.NODE_ENV='"development"' \
  --log-level=warning

# The pure helpers, for pure.mjs to import in Node.
"$ROOT/node_modules/.bin/esbuild" "$LAB/pure-entry.ts" \
  --bundle --outfile="$OUT/pure.mjs" --format=esm --platform=node \
  --alias:@="$ROOT/src" --log-level=warning

cp "$LAB/index.html" "$OUT/index.html"
cp "$ROOT/node_modules/axe-core/axe.min.js" "$OUT/axe.min.js"
echo "lab built → $OUT"

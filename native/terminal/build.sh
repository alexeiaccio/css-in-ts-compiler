#!/bin/sh
# The terminal target: the Sensors styles.ts -> styles.h and csssky-tui's styles.ts -> sky_styles.h, then the
# window-less host with the Sensors page and the sky screens (terminal/sky.c, thread.c, profile.c, notify.c) and the focus
# layer, on termbox2 (vendor/termbox2.h). The host also carries the code pane (`demo --code FILE`): tree-sitter's TSX
# grammar and the vendored highlight query, which is why a build of it costs the grammar's 8.4 MB of C.
#   sh terminal/build.sh   -> terminal/demo
set -e
CC=${CC:-cc}
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/terminal/build"
mkdir -p "$OUT"
node --conditions=development "$ROOT/generator/clay-header.ts" "$ROOT/examples/sensors/styles.ts" "$OUT/styles.h"
node --conditions=development "$ROOT/generator/clay-header.ts" "$ROOT/terminal/sky_styles.ts" "$OUT/sky_styles.h"
# The query is a header: a target with no file system cannot read a .scm. tree-sitter is a GNU C build (fdopen, glibc's
# le16toh), so it and the pane are gnu11; the grammar's parser.c is generated and warns by the thousand, hence -w.
node "$ROOT/generator/highlights-header.ts" "$ROOT/vendor/tree-sitter-languages/tsx/highlights.scm" "$OUT/highlights.h"
TS="-std=gnu11 -O2 -w -I $ROOT/vendor/tree-sitter/lib/include -I $ROOT/vendor/tree-sitter-typescript/tsx/src"
$CC $TS -c "$ROOT/vendor/tree-sitter/lib/src/lib.c" -o "$OUT/tree_sitter.o"
$CC $TS -c "$ROOT/vendor/tree-sitter-typescript/tsx/src/parser.c" -o "$OUT/tsx_parser.o"
$CC $TS -c "$ROOT/vendor/tree-sitter-typescript/tsx/src/scanner.c" -o "$OUT/tsx_scanner.o"
$CC -std=gnu11 -O2 -Wall -Wno-unused-parameter -I "$OUT" -I "$ROOT/terminal" -I "$ROOT/vendor/tree-sitter/lib/include" \
  -c "$ROOT/terminal/code.c" -o "$OUT/code.o"
$CC -std=gnu11 -O2 -Wall -Wno-unused-parameter -I "$ROOT/terminal" -c "$ROOT/terminal/codeview.c" -o "$OUT/codeview.o"
$CC -std=c99 -O2 -Wall -Wno-unused-parameter -Wno-unused-variable -Wno-missing-field-initializers \
  -I "$OUT" -I "$ROOT/vendor/clay" -I "$ROOT/terminal" -I "$ROOT/terminal/vendor" \
  "$ROOT/terminal/main.c" "$ROOT/terminal/page.c" "$ROOT/terminal/sky.c" "$ROOT/terminal/thread.c" \
  "$ROOT/terminal/profile.c" "$ROOT/terminal/notify.c" "$ROOT/terminal/focus.c" "$ROOT/terminal/shell.c" "$ROOT/terminal/scroll.c" \
  "$ROOT/terminal/format.c" "$ROOT/terminal/cells.c" "$ROOT/terminal/render.c" "$ROOT/terminal/measure.c" \
  "$ROOT/terminal/tb2.c" \
  "$OUT/code.o" "$OUT/codeview.o" "$OUT/tree_sitter.o" "$OUT/tsx_parser.o" "$OUT/tsx_scanner.o" \
  -lm -o "$ROOT/terminal/demo"
echo "$ROOT/terminal/demo"

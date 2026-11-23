// See codeview.h. It is the demo's `--code FILE`: the pane terminal/code.c draws, a window over it that the arrows, the
// page keys and the wheel move, and a status row that says where in the file the window is.
#include "codeview.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "code.h"

static char *src;
static int len, lines;
static const char *path;
static int cols, rows, top;
// the whole file, drawn once: cols wide, one row a line
static Cells off;

// ponytail: the off-screen grid is the whole file, ~1.4 MB at 200x1000; a file of 100k lines would be 140 MB, and the
// upgrade is to draw the window plus a screenful before and after instead of everything
static int visible(void) { return rows > 2 ? rows - 1 : 1; } // the last row is the status line

static int max_top(void)
{
    const int m = lines - visible();
    return m > 0 ? m : 0;
}

static void draw(void)
{
    cells_free(&off);
    cells_init(&off, cols, lines > 0 ? lines : 1);
    if (src && len > 0) code_draw(&off, 0, 0, cols, lines, src, len, &CODE_THEME_DARK);
}

static int count_lines(const char *s, int n)
{
    int count = 0;
    for (int i = 0; i < n; i++)
        if (s[i] == '\n') count++;
    return n > 0 && s[n - 1] != '\n' ? count + 1 : count;
}

int codeview_open(const char *p, int c, int r)
{
    FILE *f = fopen(p, "rb");
    if (!f) {
        fprintf(stderr, "code: cannot read %s\n", p);
        return 0;
    }
    if (fseek(f, 0, SEEK_END) || (len = (int)ftell(f)) < 0) {
        fclose(f);
        fprintf(stderr, "code: cannot read %s\n", p);
        return 0;
    }
    rewind(f);
    src = malloc((size_t)len + 1);
    if (!src || (int)fread(src, 1, (size_t)len, f) != len) {
        fclose(f);
        free(src);
        src = NULL;
        fprintf(stderr, "code: cannot read %s\n", p);
        return 0;
    }
    fclose(f);
    src[len] = '\0';
    path = p;
    lines = count_lines(src, len);
    cols = c, rows = r, top = 0;
    draw();
    return 1;
}

void codeview_close(void)
{
    cells_free(&off);
    free(src);
    src = NULL;
}

void codeview_resize(int c, int r)
{
    cols = c, rows = r;
    if (top > max_top()) top = max_top();
    draw();
}

static void scroll(int by)
{
    top += by;
    if (top > max_top()) top = max_top();
    if (top < 0) top = 0;
}

static void key(const char *k)
{
    if (!k) return;
    const int page = visible() > 1 ? visible() - 1 : 1;
    if (!strcmp(k, "ArrowDown")) scroll(1);
    else if (!strcmp(k, "ArrowUp")) scroll(-1);
    else if (!strcmp(k, "PageDown") || !strcmp(k, "Space")) scroll(page);
    else if (!strcmp(k, "PageUp")) scroll(-page);
    else if (!strcmp(k, "WheelDown")) scroll(3);
    else if (!strcmp(k, "WheelUp")) scroll(-3);
    else if (!strcmp(k, "Home")) top = 0;
    else if (!strcmp(k, "End")) top = max_top();
}

// The off-screen grid has a palette of its own: a glyph's colour is an index into it, and the frame's grid into its own.
static uint8_t ink(Cells *to, uint8_t index)
{
    if (index >= off.palette_len) return 0;
    const CellRGB c = off.palette[index];
    return cells_color(to, c.r, c.g, c.b);
}

// At most `cells` code points of text.
static int fit(const char *text, int cells)
{
    const int n = (int)strlen(text);
    int i = 0, count = 0;
    while (i < n && count < cells) i += cells_utf8_len(text, i, n), count++;
    return i;
}

static void status(Cells *g)
{
    const int last = g->rows - 1;
    const uint8_t dim = cells_color(g, CODE_THEME_DARK.color[CODE_COMMENT].r, CODE_THEME_DARK.color[CODE_COMMENT].g,
                                    CODE_THEME_DARK.color[CODE_COMMENT].b);
    char line[256];
    const int first = lines ? top + 1 : 0;
    const int seen = top + visible() < lines ? top + visible() : lines;
    snprintf(line, sizeof line, " %s  %d-%d/%d", path, first, seen, lines);
    const char *hint = "arrows/wheel scroll  q quit";
    const int hint_w = cells_utf8_count(hint, (int)strlen(hint));
    // the hint only when the file and the range still fit beside it; a narrow window keeps the range, not the hint
    if (cells_utf8_count(line, (int)strlen(line)) + hint_w + 2 <= g->cols) {
        cells_put_color(g, g->cols - hint_w - 1, last, hint, -1, dim);
        cells_put_color(g, 0, last, line, -1, dim);
    } else {
        cells_put_color(g, 0, last, line, fit(line, g->cols - 1), dim);
    }
}

void codeview_frame(Cells *g, const TermEvent *ev)
{
    if (!g || !src) return;
    key(ev ? ev->key : NULL);
    const int code_rows = visible() < g->rows - 1 ? visible() : g->rows - 1;
    for (int row = 0; row < code_rows; row++) {
        const int line = top + row;
        if (line >= lines) break;
        for (int x = 0; x < g->cols && x < off.cols; x++) {
            const Cell *from = &off.cells[line * off.cols + x];
            Cell *to = &g->cells[row * g->cols + x];
            memcpy(to->bytes, from->bytes, sizeof to->bytes);
            to->fg = ink(g, from->fg);
        }
    }
    status(g);
}

// A file in the terminal, as a pane that scrolls: code.c draws the whole file once into an off-screen grid and a frame
// copies the window of rows the terminal shows, so a keypress costs a copy and the file is parsed once, not per frame.
#ifndef CODEVIEW_H
#define CODEVIEW_H

#include "cells.h"
#include "input.h"

/** Read `path` for the pane at cols x rows: 1 when read, 0 when it could not be (a message on stderr). */
int codeview_open(const char *path, int cols, int rows);
void codeview_close(void);
/** The terminal changed size: the off-screen grid is made again, and the file parsed again for the new width. */
void codeview_resize(int cols, int rows);
/** A frame: the event's key scrolls, then the visible rows go into `g`. */
void codeview_frame(Cells *g, const TermEvent *ev);

#endif

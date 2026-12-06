import { useBeforeLeave, useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { Portal } from "@solidjs/web";
import { createEffect, onFlush, Show } from "solid-js";

import { createTeaHost } from "./host.ts";
import Home from "./screens/Home.tsx";
import { master } from "./shell/model.ts";
import { FrameView } from "./shell/view.ts";

// The app frame: the navigation, the two panes, the rail and the bottom bar are the tea view's (shell/view.ts); the router
// keeps resolving URLs and its screens are drawn into the panes it leaves.
export function Shell(props: { children?: JSX.Element }) {
  const location = useLocation();
  const frame = createTeaHost(FrameView, () => ({ path: location.pathname }), {
    key: () => "shell",
  });
  const model = () => frame.instance().model();
  const pane = (name: string): Element => {
    const element = frame.pane().querySelector(`[data-pane="${name}"]`);
    if (element === null) throw new Error(`the frame has no "${name}" pane`);
    return element;
  };

  useBeforeLeave((e) => {
    frame.instance().dispatch({
      type: "leave",
      to: typeof e.to === "string" ? e.to : "",
      windowScroll: window.scrollY,
      feedScroll: pane("feed").scrollTop,
    });
  });

  createEffect(
    () => location.pathname,
    (path) => onFlush(() => frame.instance().dispatch({ type: "route", path })),
  );

  return (
    <>
      <div ref={frame.attach} />
      <Portal mount={pane("feed")}>
        <Show when={master(model())}>
          <Home />
        </Show>
      </Portal>
      <Portal mount={pane("detail")}>{props.children}</Portal>
    </>
  );
}

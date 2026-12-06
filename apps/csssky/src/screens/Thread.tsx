import { useNavigate } from "@solidjs/router";
import { createEffect } from "solid-js";

import { Header } from "../Shell.tsx";
import { createTeaHost } from "../host.ts";
import { ThreadPanel } from "../thread/view.ts";

// The chrome a thread keeps in Solid: its header, the focus it moves into itself, and Escape as the back button. The
// thread's state and DOM are the tea component's (thread/view.ts).
export default function Thread(props: { handle: string; rkey: string }) {
  const key = () => `${props.handle}/${props.rkey}`;
  const { attach } = createTeaHost(
    ThreadPanel,
    () => ({ handle: props.handle, rkey: props.rkey }),
    { key, log: false },
  );
  const navigate = useNavigate();
  let heading: HTMLHeadingElement | undefined;

  // Opening the thread moves the focus into it (its title), without scrolling away from the post the view brought into
  // view; Escape is the back button, and the focus goes back to the timestamp link of the card that opened the thread.
  createEffect(
    () => key(),
    () => heading?.focus({ preventScroll: true }),
  );
  createEffect(
    () => key(),
    () => {
      const href = `/profile/${props.handle}/post/${props.rkey}`;
      const close = (e: KeyboardEvent) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        // the browser's back button; a thread opened by its URL has no page behind it, so it closes onto the feed
        if (history.length > 1) navigate(-1);
        else navigate("/");
        find(`main a[href="${href}"]`);
      };
      document.addEventListener("keydown", close);
      return () => document.removeEventListener("keydown", close);
    },
  );
  return (
    <>
      <Header title="Post" heading={(el) => (heading = el)} />
      <div ref={attach} />
    </>
  );
}

// Focus the element once the screen behind the thread is drawn (it may still be loading its first page), giving up after a
// second; the feed is kept mounted, so usually it is there at once. A card draws its contents on the flush after its row
// exists, so the element found on one frame can be replaced on the next: the search holds until the focus sticks, and lets
// go as soon as something else takes it.
function find(selector: string) {
  let frames = 0;
  const look = () => {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) el.focus();
    if (el !== null && document.activeElement === el) return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    if (++frames < 60) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

import { onCleanup } from "solid-js";

import { Header } from "./Header.tsx";
import { createTeaHost } from "../host.ts";
import { ProfileScreen, titleOf } from "../profile/view.ts";

// A tea view hands out no refs, so the sentinel it draws is found in the pane's DOM: an observer per box, and a
// mutation watcher that follows the box the list draws next (the view drops it while a page loads, and a new cursor
// is a new box).
function watchSentinel(element: Element, more: () => void): () => void {
  let box: Element | undefined;
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) more();
    },
    { rootMargin: "600px" },
  );
  const scan = () => {
    const next = element.querySelector("[data-after]") ?? undefined;
    if (next === box) return;
    box = next;
    io.disconnect();
    if (box !== undefined) io.observe(box);
  };
  scan();
  const mutations = new MutationObserver(scan);
  mutations.observe(element, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-after"],
  });
  return () => {
    mutations.disconnect();
    io.disconnect();
  };
}

// /profile/:handle. The handle is the key: another profile is another instance, so its header, tab and pages start over.
export default function Profile(props: { handle: string }) {
  const { instance, attach } = createTeaHost(ProfileScreen, (handle) => ({ handle }), {
    key: () => props.handle,
    log: false,
  });
  let stop: (() => void) | undefined;
  onCleanup(() => stop?.());
  return (
    <>
      <Header title={titleOf(instance().model(), { handle: props.handle })} />
      <div
        ref={(element) => {
          attach(element);
          stop = watchSentinel(element, () => instance().dispatch({ type: "more" }));
        }}
      />
    </>
  );
}

import { onCleanup } from "solid-js";

import { createSentinel, HomeView } from "../home/view.ts";
import { createTeaHost } from "../host.ts";
import { Header } from "../Shell.tsx";

export default function Home() {
  const sentinel = createSentinel();
  onCleanup(() => sentinel.dispose());
  const { attach } = createTeaHost(HomeView, () => ({ sentinel }), {
    key: () => "home",
    log: false,
  });

  return (
    <>
      <Header title="Home" />
      <div ref={attach} />
    </>
  );
}

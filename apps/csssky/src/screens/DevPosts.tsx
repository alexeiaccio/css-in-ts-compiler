import { createTeaHost } from "../host.ts";
import { devView } from "../dev/view.ts";
import { Header } from "./Header.tsx";

export default function DevPosts() {
  const width = new URLSearchParams(location.search).get("w") ?? undefined;
  const { attach } = createTeaHost(devView(), () => ({ width }), {
    key: () => width ?? "",
    log: false,
  });
  return (
    <>
      <Header title="Dev: posts" />
      <div ref={attach} />
    </>
  );
}

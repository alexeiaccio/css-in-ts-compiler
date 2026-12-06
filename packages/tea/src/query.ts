import type { Command } from "./define.ts";

/** A value that arrives from async work: `idle`, `loading`, `ready` with the data, or `failed` with the error. */
export type Remote<Data> =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly data: Data }
  | { readonly status: "failed"; readonly error: unknown };

export const idle = (): Remote<never> => ({ status: "idle" });

export const loading = (): Remote<never> => ({ status: "loading" });

export const ready = <Data>(data: Data): Remote<Data> => ({ status: "ready", data });

export const failed = (error: unknown): Remote<never> => ({ status: "failed", error });

/**
 * A command that runs `run` with an `AbortSignal` and dispatches `on.ok` or `on.fail` with `request`.
 * The cleanup aborts the run, and a reply that would land after the abort is dropped.
 *
 * Latest wins: keep a `request: number` in the model, bump it when a load starts, and drop a reply that carries another one.
 *
 * ```ts
 * const request = model.request + 1;
 * const next = { ...model, request, remote: loading() };
 * return $.set(next).run(
 *   query(request, (signal) => load(signal), {
 *     ok: (request, data) => ({ type: "loaded", request, data }),
 *     fail: (request, error) => ({ type: "failed", request, error }),
 *   }),
 * );
 * // in update's "loaded": if (message.request !== $.model.request) return $.model;
 * ```
 *
 * @param {number} request - the model's token for this load
 * @param {(signal: AbortSignal) => Promise<Data>} run - the async work, cancelled through the signal
 * @param {{ ok: (request: number, data: Data) => Message; fail: (request: number, error: unknown) => Message }} on - the messages built from the reply
 * @returns {Command<Message>} the command
 */
export const query =
  <Message, Data>(
    request: number,
    run: (signal: AbortSignal) => Promise<Data>,
    on: {
      readonly ok: (request: number, data: Data) => Message;
      readonly fail: (request: number, error: unknown) => Message;
    },
  ): Command<Message> =>
  (dispatch) => {
    const controller = new AbortController();
    const settle = (message: () => Message) => {
      if (!controller.signal.aborted) dispatch(message());
    };
    void Promise.resolve()
      .then(() => run(controller.signal))
      .then(
        (data) => settle(() => on.ok(request, data)),
        (error) => settle(() => on.fail(request, error)),
      );
    return () => controller.abort();
  };

/**
 * The state of a cursor-paged list: the first page in `status`, the next one in `more`, and the cursor already loaded.
 *
 * The recipe:
 *
 * - a first page bumps `request` and passes it to `query`; a next page reuses that token and carries `cursor` as `from`;
 * - `update` drops a first-page reply whose `request` is not the model's, and a next-page reply whose `from` is not the model's `cursor`;
 * - a next page that comes back empty while its `cursor` is still defined loads again;
 * - a `failed` `more` is retried with the same cursor.
 *
 * ```ts
 * case "first":
 *   if (message.request !== model.request) return $.model;
 *   return $.set({ ...model, status: ready(message.page.items), cursor: message.page.cursor });
 * case "more":
 *   if (message.from !== model.cursor) return $.model;
 *   const items = model.status.status === "ready" ? model.status.data : [];
 *   return $.set({
 *     ...model,
 *     status: ready([...items, ...message.page.items]),
 *     cursor: message.page.cursor,
 *   });
 * ```
 */
export interface Paged<Data> {
  readonly request: number;
  readonly status: Remote<readonly Data[]>;
  readonly more: "idle" | "loading" | "failed";
  readonly cursor: string | undefined;
}

/**
 * The initial state of a `Paged`: request 0, idle, no pages, no cursor.
 *
 * @returns {Paged<Data>} the initial model
 */
export const paged = <Data>(): Paged<Data> => ({
  request: 0,
  status: idle(),
  more: "idle",
  cursor: undefined,
});

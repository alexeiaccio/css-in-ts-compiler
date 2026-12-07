/**
 * A write a teardown makes, one microtask after the scope that is being disposed: Solid 2's dev build raises
 * `REACTIVE_WRITE_IN_OWNED_SCOPE` for a signal write inside `onCleanup`, and its repair is to move the write to an
 * effect phase. `claim` is taken when the thing is attached, `clear` after its listeners are gone: a detach that an
 * attach in the same tick already replaced clears nothing.
 */
export const teardown = <T>(set: (value: T) => void) => {
  let latest = 0;
  return {
    claim: (): number => ++latest,
    clear: (value: T, mine: number): void => {
      queueMicrotask(() => {
        if (latest === mine) set(value);
      });
    },
  };
};

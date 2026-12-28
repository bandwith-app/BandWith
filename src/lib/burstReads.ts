/**
 * Live changes arrive a row at a time (a series, a bulk edit): the first is read at
 * once, those right behind it once together, `quiet` ms after the last (walk N4).
 */
export function burstReads(read: () => unknown, quiet = 800) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let more = false;
  const wait = () => {
    timer = setTimeout(() => {
      timer = null;
      if (!more) return;
      more = false;
      read();
      wait();
    }, quiet);
  };
  return {
    ask() {
      if (timer) {
        more = true;
        clearTimeout(timer);
      } else read();
      wait();
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      more = false;
    },
  };
}

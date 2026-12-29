/**
 * Gives an array's memory back now. Left to the garbage collector, the pieces of a long song pile up by the hundred MB
 * before it runs. The array is empty afterwards. Where the browser can't (before Chrome 114 and Safari 17.4) it is left
 * to the collector.
 */
export function release(...arrays: ArrayBufferView[]): void {
  for (const a of arrays) (a.buffer as ArrayBuffer & { transfer?: (bytes: number) => ArrayBuffer }).transfer?.(0);
}

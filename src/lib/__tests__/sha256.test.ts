import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../sha256';

describe('sha256Hex', () => {
  it('matches the standard digest (FIPS 180-4 vectors, padding edges, UTF-8)', () => {
    const cases: Array<[string, string]> = [
      ["", 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
      ["abc", 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
      ['a'.repeat(55), '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318'],
      ['a'.repeat(56), 'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a'],
      ['a'.repeat(64), 'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb'],
      ['a'.repeat(1000), '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3'],
      ["sb://song-files/b1/chart/x-Ciao è più.pdf", '35bd8f18832bbba5b0bf8eca19faf7875b7c231a9e96631c3cd67618470966b1'],
    ];
    for (const [text, hex] of cases) expect(sha256Hex(text)).toBe(hex);
  });
});

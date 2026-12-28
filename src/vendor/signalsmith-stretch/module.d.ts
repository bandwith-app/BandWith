/** The raw engine: positions are byte offsets into HEAP8, lengths are in samples. */
export interface StretchModule {
  HEAP8: Int8Array;
  _main(): void;
  _presetDefault(channels: number, sampleRate: number): void;
  _inputLatency(): number;
  _outputLatency(): number;
  /** One block of memory: `channels` inputs of `length` samples, then as many outputs. */
  _setBuffers(channels: number, length: number): number;
  _setTransposeSemitones(semitones: number, tonalityLimit: number): void;
  _setFormantSemitones(semitones: number, compensate: boolean): void;
  _setFormantBase(frequency: number): void;
  _seek(inputSamples: number, rate: number): void;
  _process(inputSamples: number, outputSamples: number): void;
}

declare const createStretchModule: () => Promise<StretchModule>;
export default createStretchModule;

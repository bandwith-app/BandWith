import { analyzeTriads, type TriadInput } from './triads';

const port = self as unknown as {
  onmessage: (event: MessageEvent<TriadInput & { jobId: string }>) => void;
  postMessage: (data: unknown) => void;
};
port.onmessage = ({ data }) => {
  const jobId = data?.jobId;
  if (typeof jobId !== 'string' || !jobId) return;
  try {
    port.postMessage({ jobId, result: analyzeTriads(data) });
  } catch (err) {
    port.postMessage({ jobId, error: err instanceof RangeError ? err.message : 'analysis_failed' });
  }
};

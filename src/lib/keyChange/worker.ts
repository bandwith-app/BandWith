/** The engine off the main thread. A worker of its own, loaded when a key change is first asked. */
import { serve, type ToWorker } from './serve';

const handle = serve((message, transfer) => (self as unknown as Worker).postMessage(message, transfer ?? []));
self.onmessage = (event: MessageEvent<ToWorker>) => void handle(event.data);

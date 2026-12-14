/** Worker-thread entry of the depgraph adapter: one build, one message (see index.ts). */
import { parentPort, workerData } from 'node:worker_threads';
import { buildEdges } from './build-edges.js';

const { root, files } = workerData as { root: string; files: string[] };
parentPort!.postMessage(await buildEdges(root, files));

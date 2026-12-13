import { analyze, AnalysisError, type Pattern } from './analyze';
import type { Photo } from './image';

export type Reply =
  | { type: 'progress'; share: number }
  | { type: 'done'; pattern: Pattern }
  | { type: 'failed'; reason: string };

const reply = (message: Reply) => {
  self.postMessage(message);
};
self.onmessage = ({ data }: MessageEvent<Photo>) => {
  try {
    const pattern = analyze(data, (share) => {
      reply({ type: 'progress', share });
    });
    reply({ type: 'done', pattern });
  } catch (e) {
    reply({ type: 'failed', reason: e instanceof AnalysisError ? e.reason : String(e) });
  }
};

import { randomUUID } from 'node:crypto';

export function createSession(context, requestId = randomUUID()) {
  if (!context || !Number.isSafeInteger(context.work_id) || !Number.isSafeInteger(context.media_file_id)) {
    throw new TypeError('session requires resolved work_id and media_file_id');
  }
  return Object.freeze({ session_id: randomUUID(), request_id: requestId, context: Object.freeze({ ...context }) });
}

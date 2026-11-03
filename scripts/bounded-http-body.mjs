// Cap responses from the live site and arbitrary linked pages before decoding.
// A timeout alone does not bound memory consumed by Response.text().
export const MAX_HTTP_BODY_BYTES = 2 * 1024 * 1024;

export async function boundedResponseText(response, maxBytes = MAX_HTTP_BODY_BYTES) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError('HTTP body limit must be a positive safe integer');
  }
  const reader = response.body?.getReader();
  if (!reader) return '';

  let bytes = 0;
  let body = '';
  const decoder = new TextDecoder('utf-8');
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return body + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        const error = new RangeError('HTTP body exceeds the configured byte limit');
        error.code = 'BODY_TOO_LARGE';
        throw error;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    // In an oversized response, stop the remote stream rather than fetching
    // the rest of the body. Completed streams can be cancelled harmlessly.
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

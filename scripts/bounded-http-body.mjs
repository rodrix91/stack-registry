// Cap responses from the live site and arbitrary linked pages before decoding.
// A timeout alone does not bound memory consumed by Response.text().

/** True when a Content-Type is expected to be UTF-8 text the healthcheck can parse. */
export function isTextualHttpBody(contentType) {
  const type = String(contentType || '').split(';', 1)[0].trim().toLowerCase();
  if (!type) return true; // missing type: keep prior decode behaviour
  if (type.startsWith('text/')) return true;
  if (
    type.includes('html')
    || type.includes('json')
    || type.includes('xml')
    || type.includes('javascript')
    || type.includes('ecmascript')
    || type.includes('svg')
  ) {
    return true;
  }
  if (type.startsWith('application/') && (type.endsWith('+json') || type.endsWith('+xml'))) {
    return true;
  }
  return false;
}

export const MAX_HTTP_BODY_BYTES = 2 * 1024 * 1024;

export async function boundedResponseText(response, maxBytes = MAX_HTTP_BODY_BYTES) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError('HTTP body limit must be a positive safe integer');
  }
  const reader = response.body?.getReader();
  if (!reader) return '';

  let bytes = 0;
  let body = '';
  // A replacement character could hide transport corruption in HTML, XML
  // or JSON while making the healthcheck report the response as healthy.
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const decode = (value, options) => {
    try {
      return decoder.decode(value, options);
    } catch (cause) {
      const error = new TypeError('HTTP body contains invalid UTF-8', { cause });
      error.code = 'INVALID_UTF8';
      throw error;
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return body + decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        const error = new RangeError('HTTP body exceeds the configured byte limit');
        error.code = 'BODY_TOO_LARGE';
        throw error;
      }
      body += decode(value, { stream: true });
    }
  } finally {
    // In an oversized response, stop the remote stream rather than fetching
    // the rest of the body. Completed streams can be cancelled harmlessly.
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

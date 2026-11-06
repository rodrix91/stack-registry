import test from 'node:test';
import assert from 'node:assert/strict';
import { boundedResponseText, MAX_HTTP_BODY_BYTES } from './bounded-http-body.mjs';

const chunks = (...parts) => new Response(new ReadableStream({
  start(controller) {
    for (const part of parts) controller.enqueue(Uint8Array.from(part));
    controller.close();
  },
}));

test('bounded HTTP reader preserves UTF-8 split across chunks at the byte limit', async () => {
  const response = chunks([0x41, 0xc3], [0xa9, 0x42]);
  assert.equal(await boundedResponseText(response, 4), 'AéB');
  assert.equal(MAX_HTTP_BODY_BYTES, 2 * 1024 * 1024);
});

test('bounded HTTP reader rejects oversized bodies and cancels the stream', async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(Uint8Array.of(65, 66));
      controller.enqueue(Uint8Array.of(67, 68, 69));
    },
    cancel() { cancelled = true; },
  }));
  await assert.rejects(
    boundedResponseText(response, 4),
    (error) => error instanceof RangeError && error.code === 'BODY_TOO_LARGE',
  );
  assert.equal(cancelled, true, 'oversized response should not keep downloading');
});

test('bounded HTTP reader checks received bytes, not untrusted length headers', async () => {
  const response = chunks([65, 66, 67], [68, 69]);
  response.headers.set('content-length', '1');
  await assert.rejects(
    boundedResponseText(response, 4),
    (error) => error.code === 'BODY_TOO_LARGE',
  );
});

test('malformed UTF-8 is a transport validation failure, never replacement text', async () => {
  for (const parts of [
    [[0x41, 0xc3], [0x28]], // invalid continuation across chunks
    [[0xe2, 0x82]],          // truncated multibyte code point at EOF
    [[0xc0, 0xaf]],          // overlong encoding
    [[0xff]],                // byte forbidden by UTF-8
  ]) {
    await assert.rejects(
      boundedResponseText(chunks(...parts), 32),
      (error) => error instanceof TypeError
        && error.code === 'INVALID_UTF8'
        && /invalid UTF-8/.test(error.message),
      JSON.stringify(parts),
    );
  }
  // A correctly encoded U+FFFD is legitimate text and must remain accepted.
  assert.equal(await boundedResponseText(chunks([0xef], [0xbf, 0xbd]), 3), '�');
});

test('invalid UTF-8 cancels the stream before reading unrelated later data', async () => {
  let cancelled = false;
  let reads = 0;
  const response = new Response(new ReadableStream({
    pull(controller) {
      reads += 1;
      if (reads === 1) controller.enqueue(Uint8Array.of(0xff));
      else controller.enqueue(Uint8Array.of(65));
    },
    cancel() { cancelled = true; },
  }));
  await assert.rejects(
    boundedResponseText(response, 8),
    (error) => error.code === 'INVALID_UTF8',
  );
  assert.equal(cancelled, true);
});

test('bounded HTTP reader handles empty bodies and rejects invalid limits', async () => {
  assert.equal(await boundedResponseText(new Response(null)), '');
  for (const limit of [0, -1, Infinity, NaN, 2.5, '4']) {
    await assert.rejects(
      boundedResponseText(new Response('abc'), limit),
      /positive safe integer/,
      String(limit),
    );
  }
});

import { isTextualHttpBody } from './bounded-http-body.mjs';

test('textual content types are decoded as UTF-8 bodies', () => {
  for (const type of [
    'text/html; charset=utf-8',
    'text/css',
    'text/plain',
    'application/json',
    'application/ld+json',
    'application/xml',
    'image/svg+xml',
    'application/javascript',
    '',
  ]) {
    assert.equal(isTextualHttpBody(type), true, type);
  }
});

test('binary content types skip UTF-8 body decoding', () => {
  for (const type of [
    'font/woff2',
    'font/woff',
    'application/font-woff2',
    'image/png',
    'image/jpeg',
    'application/octet-stream',
    'application/wasm',
    'audio/mpeg',
    'video/mp4',
  ]) {
    assert.equal(isTextualHttpBody(type), false, type);
  }
});

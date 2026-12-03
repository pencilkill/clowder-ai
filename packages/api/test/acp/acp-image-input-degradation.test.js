/**
 * F2 / P3a — an undeliverable image must not execute the whole turn.
 *
 * Before this change `AcpImageInputError` reached `classifyError` and the turn ended as an
 * error row: the user lost the text they had already typed because of the picture next to it.
 * The contract now: drop the images, keep the text, record the fact on the terminal metadata
 * so the invocation layer can tell the sender what the member did not see.
 *
 * A pure-image message has no text to keep — it keeps the explicit outcome until the
 * response-settlement seam can express "本次未发送" honestly.
 */

import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, test } from 'node:test';
import { AcpAgentService } from '../../dist/domains/cats/services/agents/providers/acp/AcpAgentService.js';
import { imageFixture, SYNTHETIC_PNG } from '../helpers/acp-image-fixture.js';

async function makeService(fixture, root, uploadDir) {
  return new AcpAgentService({
    catId: 'codex',
    projectRoot: root,
    mcpSupport: false,
    mcpServers: [],
    poolKey: { projectPath: root, providerProfile: 'synthetic' },
    pool: {
      async acquire(poolKey) {
        return { client: fixture.client, poolKey, release() {} };
      },
      rememberSession() {},
    },
  });
}

async function runTurn(service, prompt, options) {
  const events = [];
  for await (const event of service.invoke(prompt, options)) events.push(event);
  return events;
}

for (const transport of ['stdio', 'httpstream']) {
  test(`ACP ${transport} P3a: carrier without image support keeps the text`, async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'acp-p3a-carrier-')));
    const uploadDir = join(root, 'uploads');
    const fixture = await imageFixture(transport, root, { image: false });
    try {
      const { mkdir } = await import('node:fs/promises');
      await mkdir(uploadDir, { recursive: true });
      await writeFile(join(uploadDir, 'shot.png'), SYNTHETIC_PNG);
      const service = await makeService(fixture, root, uploadDir);
      const events = await runTurn(service, 'Look at this and tell me what breaks.', {
        uploadDir,
        contentBlocks: [{ type: 'image', url: '/uploads/shot.png' }],
      });

      assert.deepEqual(
        events.filter((event) => event.type === 'error'),
        [],
        'an unsupported image must NOT fail the turn any more',
      );
      const prompts = fixture.captured.filter((message) => message.method === 'session/prompt');
      assert.equal(prompts.length, 1, 'the text still reaches the agent');
      assert.deepEqual(
        prompts[0].params.prompt.filter((block) => block.type === 'image'),
        [],
        'no image block may be sent to a carrier that cannot read images',
      );
      assert.ok(
        prompts[0].params.prompt.some((block) => block.type === 'text' && block.text.includes('tell me what breaks')),
        'the user text is preserved verbatim',
      );
      const done = events.find((event) => event.type === 'done');
      assert.deepEqual(done?.metadata?.attachmentDelivery, [
        { reason: 'carrier_capability', droppedCount: 1, keptText: true },
      ]);
    } finally {
      await fixture.close();
      await rm(root, { recursive: true, force: true });
    }
  });
}

test('ACP P3a: a broken attachment keeps its explicit error (not a capability story)', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'acp-p3a-unavailable-')));
  const uploadDir = join(root, 'uploads');
  const fixture = await imageFixture('stdio', root, { image: true });
  try {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(uploadDir, { recursive: true });
    const service = await makeService(fixture, root, uploadDir);
    const events = await runTurn(service, 'What is in the picture?', {
      uploadDir,
      contentBlocks: [{ type: 'image', url: '/uploads/gone.png' }],
    });
    assert.equal(
      events.filter((event) => event.type === 'error')[0]?.errorCode,
      'image_input_unavailable',
      'the error names the attachment the user must fix; it is not a carrier-capability lie',
    );
    assert.equal(fixture.captured.filter((message) => message.method === 'session/prompt').length, 0);
  } finally {
    await fixture.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('ACP P3a: pure-image message keeps the explicit outcome (nothing to keep, no silent empty prompt)', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'acp-p3a-pure-image-')));
  const uploadDir = join(root, 'uploads');
  const fixture = await imageFixture('stdio', root, { image: false });
  try {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(uploadDir, { recursive: true });
    await writeFile(join(uploadDir, 'only.png'), SYNTHETIC_PNG);
    const service = await makeService(fixture, root, uploadDir);
    const events = await runTurn(service, '', {
      uploadDir,
      contentBlocks: [{ type: 'image', url: '/uploads/only.png' }],
    });
    assert.equal(events.filter((event) => event.type === 'error')[0]?.errorCode, 'image_input_unsupported');
    assert.equal(
      fixture.captured.filter((message) => message.method === 'session/prompt').length,
      0,
      'a message with nothing but an undeliverable image must send zero prompts',
    );
  } finally {
    await fixture.close();
    await rm(root, { recursive: true, force: true });
  }
});

describe('F2/P3b — the carrier-reported delivery fact is validated before it is trusted', () => {
  it('accepts a well-formed fact and normalises nothing', async () => {
    const { readPromptAttachmentDelivery } = await import(
      '../../dist/domains/cats/services/agents/providers/acp/AcpClient.js'
    );
    assert.deepEqual(
      readPromptAttachmentDelivery({
        stopReason: 'end_turn',
        _meta: { attachmentDelivery: { reason: 'model_capability', droppedCount: 2, keptText: true } },
      }),
      { reason: 'model_capability', droppedCount: 2, keptText: true },
    );
  });

  it('drops a foreign or half-formed fact instead of persisting it', async () => {
    const { readPromptAttachmentDelivery } = await import(
      '../../dist/domains/cats/services/agents/providers/acp/AcpClient.js'
    );
    assert.equal(readPromptAttachmentDelivery({ stopReason: 'end_turn' }), undefined);
    assert.equal(
      readPromptAttachmentDelivery({
        stopReason: 'end_turn',
        _meta: { attachmentDelivery: { reason: 'because-i-said-so', droppedCount: 1, keptText: true } },
      }),
      undefined,
    );
    assert.equal(
      readPromptAttachmentDelivery({
        stopReason: 'end_turn',
        _meta: { attachmentDelivery: { reason: 'carrier_capability', droppedCount: 0, keptText: true } },
      }),
      undefined,
    );
    assert.equal(
      readPromptAttachmentDelivery({
        stopReason: 'end_turn',
        _meta: { attachmentDelivery: { reason: 'carrier_capability', droppedCount: 1 } },
      }),
      undefined,
    );
  });
});

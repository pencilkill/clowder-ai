/**
 * F2 / P3a — `extra.attachmentDelivery` must survive the Redis round-trip.
 *
 * The fact is only useful if History hands it back to the web after a reload. The Redis
 * hydration whitelist is exhaustive, so a field that is written but unparsed silently
 * disappears on the next cold read — which is exactly the bug class this test pins.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('F2/P3a — safeParseExtra preserves attachmentDelivery', () => {
  it('round-trip: two members keep their reason/droppedCount/keptText', async () => {
    const { serializeExtra, safeParseExtra } = await import(
      '../dist/domains/cats/services/stores/redis/redis-message-parsers.js'
    );
    const deliveries = [
      { catId: 'cat-a', reason: 'carrier_capability', droppedCount: 2, keptText: true },
      { catId: 'cat-b', reason: 'model_capability', droppedCount: 1, keptText: false },
    ];
    const parsed = safeParseExtra(serializeExtra({ attachmentDelivery: deliveries }));
    assert.deepEqual(parsed?.attachmentDelivery, deliveries);
  });

  it('drops the field instead of half-hydrating it when any entry is malformed', async () => {
    const { safeParseExtra } = await import('../dist/domains/cats/services/stores/redis/redis-message-parsers.js');
    const raw = JSON.stringify({
      attachmentDelivery: [
        { catId: 'cat-a', reason: 'carrier_capability', droppedCount: 1, keptText: true },
        { catId: 'cat-b', reason: 'nonsense', droppedCount: 1, keptText: true },
      ],
    });
    assert.equal(safeParseExtra(raw)?.attachmentDelivery, undefined);
  });

  it('rejects a zero/negative droppedCount (a fact with nothing dropped is not a fact)', async () => {
    const { safeParseExtra } = await import('../dist/domains/cats/services/stores/redis/redis-message-parsers.js');
    const raw = JSON.stringify({
      attachmentDelivery: [{ catId: 'cat-a', reason: 'carrier_capability', droppedCount: 0, keptText: true }],
    });
    assert.equal(safeParseExtra(raw)?.attachmentDelivery, undefined);
  });

  it('backward compat: messages written before P3a parse unchanged', async () => {
    const { safeParseExtra } = await import('../dist/domains/cats/services/stores/redis/redis-message-parsers.js');
    const legacy = JSON.stringify({ routingWarnings: [] });
    assert.equal(safeParseExtra(legacy)?.attachmentDelivery, undefined);
  });
});

describe('F2/P3a — merging delivery facts onto the sender message', () => {
  it('keeps one current truth per member and a stable row order', async () => {
    const { mergeAttachmentDeliveryFacts } = await import(
      '../dist/domains/cats/services/agents/invocation/attachment-delivery-facts.js'
    );
    const afterSecond = mergeAttachmentDeliveryFacts(
      [{ catId: 'cat-b', reason: 'carrier_capability', droppedCount: 1, keptText: true }],
      { catId: 'cat-a', reason: 'model_capability', droppedCount: 3, keptText: true },
    );
    assert.deepEqual(afterSecond, [
      { catId: 'cat-a', reason: 'model_capability', droppedCount: 3, keptText: true },
      { catId: 'cat-b', reason: 'carrier_capability', droppedCount: 1, keptText: true },
    ]);

    const afterRetry = mergeAttachmentDeliveryFacts(afterSecond, {
      catId: 'cat-b',
      reason: 'model_capability',
      droppedCount: 2,
      keptText: false,
    });
    assert.deepEqual(afterRetry, [
      { catId: 'cat-a', reason: 'model_capability', droppedCount: 3, keptText: true },
      { catId: 'cat-b', reason: 'model_capability', droppedCount: 2, keptText: false },
    ]);
  });
});

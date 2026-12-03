import { MAX_ATTACHMENT_DELIVERY_DROPPED_COUNT } from '@cat-cafe/shared';
import type { AcpPromptAttachmentDelivery } from './types.js';

/**
 * F2/P3b — 哪些「图片没送到」的事实可以被采信。
 *
 * 同一个事实有两条入口：
 *   1. 载体自己写在 prompt 结果 `_meta.attachmentDelivery`（凭据 = 载体承认丢图）；
 *   2. Host 侧 AcpClient 转手注入的 `attachment_delivery` 会话事件。
 *
 * 第 2 条走的是 agent 也能写的同一条 `session/update` 流，所以除了形状还需要一个
 * **agent 造不出来**的可采信标记。用 Symbol 而不是 `origin: 'host'` 字符串：JSON-RPC 只能
 * 携带 JSON，symbol key 永远过不了序列化，所以它才是边界，字符串只是措辞。
 * 标记在同一进程内以对象引用传递（`promptStreamWithBusyRetry` 原样 yield `next.value`），
 * 且这类 update 在建内容事件之前就被 continue 掉，不会漏进任何对外 JSON。
 *
 * 为什么 `keptText` 缺失即拒：它会让页脚替用户那条消息写下"文字已照常发送"这句断言。
 * 缺省成 true = 替载体宣布一件没人说过的事，宁可不显示。
 */
export const HOST_ATTACHMENT_DELIVERY_BRAND: unique symbol = Symbol('host-attachment-delivery');

/** Only the Host client may mark a fact as creditable. Call at the injection site. */
export function markHostAttachmentDelivery<T extends object>(update: T): T {
  return Object.defineProperty(update, HOST_ATTACHMENT_DELIVERY_BRAND, { value: true });
}

export function isHostAttachmentDelivery(update: unknown): boolean {
  return (
    !!update && typeof update === 'object' && (update as Record<symbol, unknown>)[HOST_ATTACHMENT_DELIVERY_BRAND] === true
  );
}

export function normalizeAttachmentDeliveryFact(value: unknown): AcpPromptAttachmentDelivery | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const { reason, droppedCount, keptText } = value as Record<string, unknown>;
  if (reason !== 'carrier_capability' && reason !== 'model_capability') return undefined;
  // No Number() coercion: "5" is a carrier bug, not a count.
  if (typeof droppedCount !== 'number' || !Number.isInteger(droppedCount)) return undefined;
  if (droppedCount <= 0 || droppedCount > MAX_ATTACHMENT_DELIVERY_DROPPED_COUNT) return undefined;
  if (typeof keptText !== 'boolean') return undefined;
  return { reason, droppedCount, keptText };
}

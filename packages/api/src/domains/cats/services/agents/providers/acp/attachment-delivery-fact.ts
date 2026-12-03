import type { AcpPromptAttachmentDelivery } from './types.js';
import { MAX_ATTACHMENT_DELIVERY_DROPPED_COUNT } from '@cat-cafe/shared';

/**
 * F2/P3b — 哪些「图片没送到」的事实可以被采信。
 *
 * 同一个事实有两条入口：
 *   1. 载体自己写在 prompt 结果 `_meta.attachmentDelivery`（凭据 = 载体承认丢图）；
 *   2. Host 侧 AcpClient 转手注入的 `attachment_delivery` 会话事件。
 *
 * 第 2 条走的是 agent 也能发的同一条 `session/update` 流，所以在**形状之外**还需要一个
 * 可采信标记（`origin: 'host'`）：形状合法 ≠ 该被写进用户那条消息。两个入口共用本校验，
 * 避免"严的那份在 `_meta`，松的那份在可以被 agent 直接喂的流上"。
 *
 * 为什么 `keptText` 缺失即拒：它会让页脚替用户那条消息写下"文字已照常发送"这句断言。
 * 缺省成 true = 替载体宣布一件没人说过的事，宁可不显示。
 */
export const HOST_ATTACHMENT_DELIVERY_ORIGIN = 'host';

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

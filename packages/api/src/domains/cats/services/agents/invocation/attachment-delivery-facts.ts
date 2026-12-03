import type { AttachmentDeliveryFact, AttachmentDeliveryReason } from '@cat-cafe/shared';

/**
 * F2/P3a — 「图片没送到某个成员」这条事实要落在**发送者自己那条消息**上。
 *
 * 同一轮可能有多个成员（一次 @ 多猫），同一条消息也可能被多轮投递（重试、补发），
 * 所以合并规则是「按成员去重、后到的覆盖先到的」：一个成员对一条消息只有一个
 * 当前真相，行序按 catId 稳定排序，冷恢复/刷新后不会跳。
 *
 * 纯函数，便于验证；写库动作留给调用方。
 */
export function mergeAttachmentDeliveryFacts(
  existing: readonly AttachmentDeliveryFact[] | undefined,
  fact: {
    readonly catId: string;
    readonly reason: AttachmentDeliveryReason;
    readonly droppedCount: number;
    readonly keptText: boolean;
  },
): AttachmentDeliveryFact[] {
  const merged = new Map<string, AttachmentDeliveryFact>();
  for (const previous of existing ?? []) merged.set(previous.catId, previous);
  merged.set(fact.catId, {
    catId: fact.catId,
    reason: fact.reason,
    droppedCount: fact.droppedCount,
    keptText: fact.keptText,
  });
  return [...merged.values()].sort((a, b) => (a.catId < b.catId ? -1 : a.catId > b.catId ? 1 : 0));
}

import type { AttachmentDeliveryFact, AttachmentDeliveryReason } from '@cat-cafe/shared';
import { type GetCatDisplayNameData, resolveCatDisplayName } from '@/lib/cat-display-name';

/**
 * F2/P3a: 一次派发中图片没有送达某个成员。
 *
 * 这是传输层事实，不是模型发言的转述：文字照常出了，图没到。用户必须在**自己那条消息上**
 * 看到它，而不是指望猫在回答里主动交代——模型不回述、或者本轮被取消时，那句话就没了。
 */

const REASON_CAUSE: Record<AttachmentDeliveryReason, string> = {
  carrier_capability: '该成员的工作载体不支持图片',
  model_capability: '该成员当前模型不支持图片输入',
};

export function formatAttachmentDeliveryFact(
  fact: AttachmentDeliveryFact,
  getCatById?: GetCatDisplayNameData,
): string {
  const name = getCatById ? resolveCatDisplayName(fact.catId, getCatById) : fact.catId;
  const images = `${fact.droppedCount} 张图片`;
  const cause = REASON_CAUSE[fact.reason];
  return fact.keptText
    ? `${images}未送达 ${name}（${cause}），文字已照常发送。`
    : `本条只有图片，${images}未送达 ${name}（${cause}）。`;
}

export function AttachmentDeliveryNotice({
  facts,
  getCatById,
}: {
  facts?: readonly AttachmentDeliveryFact[];
  getCatById?: GetCatDisplayNameData;
}) {
  if (!facts?.length) return null;

  return (
    <div
      role="status"
      data-testid="attachment-delivery-notice"
      className="mt-1.5 rounded-md border border-conn-amber-ring bg-conn-amber-bg px-2 py-1.5 text-xs text-conn-amber-text"
    >
      {facts.map((fact) => formatAttachmentDeliveryFact(fact, getCatById)).join(' ')}
    </div>
  );
}

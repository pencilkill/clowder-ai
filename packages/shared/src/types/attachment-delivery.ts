/**
 * F2 / P3a: 一次派发中「图片没有随文字一起送达某个成员」的事实。
 *
 * 两个来源必须区分，因为用户能做的补救不同：
 *   - carrier_capability：成员运行载体就没接图（Host 侧在 prompt 之前就丢掉）
 *   - model_capability：通道通，但该成员当前绑定的模型不读图（桥内丢图）
 *
 * 这是历史事实，不是一次性事件——它挂在发送者自己那条消息的 extra 上，
 * 冷恢复后仍需可见，不会自动消失。
 */
export type AttachmentDeliveryReason = 'carrier_capability' | 'model_capability';

export interface AttachmentDeliveryFact {
  /** 哪个成员没收到图。按该字段稳定排序，避免刷新后行序跳动。 */
  readonly catId: string;
  readonly reason: AttachmentDeliveryReason;
  /** 这次丢了几张图。 */
  readonly droppedCount: number;
  /** 文字部分是否照常送达。false（纯图消息）时整条消息未发送。 */
  readonly keptText: boolean;
}

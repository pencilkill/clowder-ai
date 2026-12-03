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

/**
 * 一条消息最多接 5 张图（`acp-image-input` 的入站上限），一个 turn 合并的批次远小于此。
 * 上限只拦荒谬值（例如载体 bug 写进来的 1e9），超出即视为损坏数据整条丢弃。
 */
export const MAX_ATTACHMENT_DELIVERY_DROPPED_COUNT = 100;

export interface AttachmentDeliveryFact {
  /** 哪个成员没收到图。按该字段稳定排序，避免刷新后行序跳动。 */
  readonly catId: string;
  readonly reason: AttachmentDeliveryReason;
  /** 这次丢了几张图。 */
  readonly droppedCount: number;
  /**
   * **请求侧**事实：这轮的文字是否已经带着送去模型了。
   *
   * 它不等于「用户已收到回复」（本轮随后仍可能报错，页脚那行是事后回执，不是送达承诺），
   * 也不等于「模型读了文字」。`false` 只用于纯图消息——那条消息除了图片没有正文可发。
   *
   * 契约：桥 ↔ 宿主必填字段。缺 `keptText` 的事实会被整条丢弃（不替载体默认"文字已发送"），
   * 所以增删本字段必须同时改桥侧与宿主侧，不能只改一边。
   */
  readonly keptText: boolean;
}

---
feature_ids: [F143, F161]
topics: [acp, image-input, attachment-delivery, degradation]
doc_kind: report
created: 2026-12-03
tips_exempt: {reason: "修正已有图片投递链的失败表现，没有新增产品操作入口"}
---

# 图片送不到时：丢图保文 + 投递事实回执（F2/P3a+P3b）

## 这道题是什么（价值取舍，不是技术 A/B）

一句带图的话发出去，如果这个成员读不了图，人应该看到什么？

- **甲（本实现）**：文字照常出，人自己那条消息下面注明「N 张图片未送达 X（原因），文字已照常发送」。
- 乙（改动前的行为）：整轮报错，红色错误行，**文字一个字都不剩**。
- 丙：发消息那一刻就拦，提示换视觉模型。

选甲的依据：人真正想要的是那句话的答案，图是附带的；把一句话因为旁边的图整轮判死，是最差的一种"诚实"。丙的问题在于"此刻这个成员是什么模型"对发消息的人不可见，拦下来他就得先猜。

## 两条投递链，一个事实形状

图片有两个断点，用户能做的补救不同，所以事实里带 `reason`：

| reason | 断在哪 | 记录位置 |
|---|---|---|
| `carrier_capability` | 成员载体根本没声明图片能力（Host 侧在 prompt 之前就丢掉） | `AcpAgentService`：捕获 `image_input_unsupported`，丢图继续 |
| `model_capability` | 通道通，桥里的模型不读图（Pi 桥内丢图） | `PiAcpSession`：`_meta.attachmentDelivery` 随 prompt 结果回传 → `AcpClient` 校验后作为 `attachment_delivery` 事件下发 |

事实最终落在**发送者自己那条消息的 `extra.attachmentDelivery`** 上（`QueueProcessor`），按 `catId` 去重合并、稳定排序，冷恢复后仍在；`GET /api/messages` 白名单放行，web 在人类消息页脚渲染 `AttachmentDeliveryNotice`。

**关键点：这个事实绝不只塞进 prompt 文本。** 只写给模型等于把"用户能否知道"挂在模型愿不愿意转述上——模型不回述、或者本轮被取消，人就只看到一句正常回答，完全不知道图被丢了。

## 边界（什么仍然报错）

- 附件本身坏了：`invalid` / `unavailable` / `too_large` → 保持显式错误，因为它指向的是**用户要修的那个文件**，不是能力差异。
- 纯图消息 + 载体不支持图：没有正文可保，prompt 空转等于静默 no-op → 保持显式 `image_input_unsupported`。
- 取消优先于降级：`signal.aborted` 时照旧中止，不把取消说成降级。
- 重试路径同样记录：`applyAttachmentDeliveryUpdate` 在主事件循环与 retry 事件循环各调用一次，重试的新会话不会把这一轮已经丢的图弄丢。
- 事实只能由 Host 断言：agent 与 Host 共用同一条 `session/update` 流，所以形状合法之外还有**可采信标记**——一个 Symbol 品牌（`HOST_ATTACHMENT_DELIVERY_BRAND`），JSON-RPC 只能携带 JSON，symbol key 过不了序列化，agent 造不出来。agent 自己发的 `attachment_delivery` 一律拒绝（记 warn，不落库），哪怕它把 `origin: 'host'` 这些字段全抄一遍。

## 验证（本机实际跑过的）

| 检查 | 结果 |
|---|---|
| `pi-acp-bridge.test.js` | 17/17 pass（含新增：纯图 + text-only 模型 → `keptText:false`；两条既有降级用例补 `_meta.attachmentDelivery` 断言） |
| `acp-image-input.test.js` | 27/27 pass（`image=false/null` 两条从"整轮报错"改写为"文字照常送达 + 投递事实"，这是本次契约变更的红绿证据） |
| `acp-image-input-degradation.test.js` | 11/11 pass（carrier 降级、坏附件仍报错、纯图仍报错；`_meta` 与事件两条入口各有一组"外来/半成形被拒"用例；stdio + httpstream 两种载体都验 `_meta` 能到 turn metadata） |
| `attachment-delivery-extra-roundtrip.test.js` | 5/5 pass（Redis extra 往返、坏形状整条丢弃、按成员合并去重） |
| `attachment-delivery-notice.test.tsx` | 4/4 pass（文案三种形态、多成员并列、无事实不渲染） |
| `chat-message-notice-rendering.test.ts` | 17/17 pass |
| `acp-connector-image-input.test.js` | 24/26；2 条 fail 是 `fsync EPERM`（Windows `host-media-ledger` 造数），与本次改动无关，HEAD 同样复现 |
| `test/acp/*.test.js` 全目录 | 553 tests：543 pass / 3 fail，fail 均为**改动前就存在**的 Windows 平台问题（2 条 `host-media-ledger` 的 `fsync EPERM`；1 条 `agy-acp-client` 用 POSIX `/tmp` 路径判 secret 文件，在 Windows `path.resolve` 下失配）。这三条不经过本次改动的代码路径 |
| 类型检查 | api `tsc --noEmit`、web `tsc --noEmit` 均无输出 |

## 复审后的收紧（砚砚 P2 + P3）

- **P2 一个事实两个校验器**：抽 `normalizeAttachmentDeliveryFact()`，`_meta` 与事件通道共用。
  - 去掉 `Number()` 强转：`"5"` 是载体 bug，不按数字收。
  - `keptText` 缺失即拒，不再默认 `true`——那句"文字已照常发送"是写进用户消息的断言，不能替载体宣布。
  - 另加 Host 品牌门（Symbol）：形状合法 ≠ 可采信，agent 无权对用户那条消息下断言。
  - 第一版用 `origin: 'host'` 字符串做这个门，被 review 用一条完整形状 + `origin:'host'` 的
    agent update 证伪（事实照收、落到用户页脚）——字符串不是边界，换了 Symbol 品牌；
    `origin` 只留作日志可读。
- **P3-1 `keptText` 语义写死**：shared 类型注释写明它是**请求侧**事实（文字是否带着去了模型），
  不等于"用户已收到回复"（本轮随后仍可能报错），也不等于"模型读了文字"。
- **P3-2 `droppedCount` 上限**：`MAX_ATTACHMENT_DELIVERY_DROPPED_COUNT = 100`（单条消息上限 5 张，
  合并批次远小于此），`_meta` 校验、事件校验、Redis 反序列化三处共用，超出整条丢弃。
- **P3-4 硬契约**：类型注释标明 `keptText` 是桥 ↔ 宿主必填字段，增删必须两侧同时改。
- **顺手发现的同类漏点**：`AcpHttpStreamClient` 原来整条忽略 prompt 结果的 `_meta`——同一个事实在
  httpstream 载体下会静默消失（stdio 有、httpstream 没有，正是"两个入口只严了一半"的同族）。
  已补：收集 `promptDelivery` 并同样以 `origin: 'host'` 注入，新增 httpstream 用例覆盖。

## 没做/没证的部分

- 没有重启 api 做真实链路验收：真机上传→成员降级→页脚回执这一段，需要部署侧重启后由人验一次。合成载体与 Pi 桥两段已在测试里跑通。
- 页脚 notice 的直播可见性靠 done 之后的 catch-up 全量刷新（`updateExtra` 在广播之前，无竞态，但没有单开 socket 事件）；真机验收时专门看一眼"图被丢的那一轮不刷新页面能否看到页脚"。
- **未定性的 flaky（待查，不当作无关）**：`test/acp/*.test.js` 全目录并发跑时，见过一次
  `AcpHttpStreamClient` 单文件超时（4.7s）；单跑该文件 17/17 绿，之后连跑两次全目录未复现。
  见过一次、未复现、**根因未定**。下次再现按「fail 名 + 完整命令 + 是否并发 + 复跑结果」登记，
  不口头判"抖动"。
- 不走 `controller.abort` 的取消通道（如直连 `cancelActivePromptSession`）没有逐个入口核完。
- 入站图片张数/字节无对称上限（`splitPromptBlocks` 不限制，最坏一行 JSON 约 66MB 写进 Pi stdin）是**另一族**问题，本报告不处理，留给独立条目。

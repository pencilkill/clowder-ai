import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AttachmentDeliveryNotice, formatAttachmentDeliveryFact } from '@/components/AttachmentDeliveryNotice';

const resolveName = (catId: string) => (catId === 'cat-xebnodfs' ? { displayName: '宪宪' } : undefined);

describe('AttachmentDeliveryNotice — F2/P3a user-visible delivery fact', () => {
  it('says the text went through when only the images were dropped', () => {
    expect(
      formatAttachmentDeliveryFact(
        { catId: 'cat-xebnodfs', reason: 'model_capability', droppedCount: 2, keptText: true },
        resolveName,
      ),
    ).toBe('2 张图片未送达 宪宪（该成员当前模型不支持图片输入），文字已照常发送。');
  });

  it('does not claim any text was sent when the message was image-only', () => {
    expect(
      formatAttachmentDeliveryFact(
        { catId: 'cat-unknown', reason: 'carrier_capability', droppedCount: 1, keptText: false },
        resolveName,
      ),
    ).toBe('本条只有图片，1 张图片未送达 cat-unknown（该成员的工作载体不支持图片）。');
  });

  it('keeps facts from several members separable on one source message', () => {
    const html = renderToStaticMarkup(
      React.createElement(AttachmentDeliveryNotice, {
        facts: [
          { catId: 'cat-xebnodfs', reason: 'model_capability', droppedCount: 1, keptText: true },
          { catId: 'cat-z37sfxo4', reason: 'carrier_capability', droppedCount: 1, keptText: true },
        ],
        getCatById: resolveName,
      }),
    );
    expect(html).toContain('data-testid="attachment-delivery-notice"');
    expect(html).toContain('未送达 宪宪');
    expect(html).toContain('未送达 cat-z37sfxo4');
  });

  it('renders nothing when every image was delivered', () => {
    expect(renderToStaticMarkup(React.createElement(AttachmentDeliveryNotice, { facts: [] }))).toBe('');
    expect(renderToStaticMarkup(React.createElement(AttachmentDeliveryNotice, {}))).toBe('');
  });
});

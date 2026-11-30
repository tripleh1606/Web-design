import { expect, test, type Page } from '@playwright/test';
import { attachChatFixture, fixtureMessage } from './chatFixture';

async function enter(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Tên hiển thị' }).fill(name);
  await page.getByRole('button', { name: 'Bắt đầu trò chuyện' }).click();
  await expect(page.getByRole('heading', { name: 'Thảo luận' })).toBeVisible();
  await expect(page.getByText('Đã kết nối', { exact: true })).toBeVisible();
}

async function send(page: Page, text: string) {
  const composer = page.getByRole('textbox', { name: 'Tin nhắn', exact: true });
  await composer.fill(text);
  await composer.press('Enter');
}

test('two tabs exchange realtime messages, keep separate identities, and recover history after reload', async ({
  context, page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (entry) => { if (entry.type() === 'error') errors.push(entry.text()); });
  const fixture = await attachChatFixture(context);
  fixture.controls.broadcastFirst = true;
  const peer = await context.newPage();
  peer.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const name = page.getByRole('textbox', { name: 'Tên hiển thị' });
  await name.fill('   ');
  await name.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Hãy nhập tên hiển thị của bạn.');
  await name.fill('  Minh Nguyễn  ');
  await name.press('Enter');
  await expect(page.getByRole('heading', { name: 'Thảo luận' })).toBeVisible();
  await enter(peer, 'Yến Trần');
  await expect.poll(() => fixture.controls.sockets).toBe(2);

  const text = '<strong>Xin chào</strong> & cả nhóm';
  await send(page, text);
  await expect(page.locator('.own-message')).toContainText('Đã gửi');
  await expect(peer.getByText(text, { exact: true })).toBeVisible();
  await expect(peer.locator('.own-message')).toHaveCount(0);
  await expect(peer.locator('.message-html strong')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Tin nhắn', exact: true })).toHaveValue('');
  await expect(peer.getByText(text, { exact: true })).toHaveCount(1);

  await peer.getByRole('button', { name: 'Đổi tên hiển thị' }).click();
  await peer.getByRole('textbox', { name: 'Tên hiển thị' }).fill('Minh Nguyễn');
  await peer.getByRole('button', { name: 'Lưu tên' }).click();
  fixture.controls.broadcastFirst = false;
  await send(peer, 'Tên giống nhau, phiên riêng');
  await expect(page.getByText('Tên giống nhau, phiên riêng')).toBeVisible();
  await expect(page.locator('.own-message')).toHaveCount(1);
  await expect(peer.locator('.own-message')).toContainText('Tên giống nhau, phiên riêng');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Thảo luận' })).toBeVisible();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
  await expect(page.locator('.profile-name')).toContainText('Minh Nguyễn');
  expect(errors).toEqual([]);
});

test('filters cross-room frames and cancels stale history across five room switches', async ({ page, context }) => {
  const fixture = await attachChatFixture(context, [
    fixtureMessage(1, 'Lịch sử thảo luận'), fixtureMessage(2, 'Lịch sử phát triển', 'beta'),
  ]);
  await enter(page, 'Minh');
  await expect(page.getByText('Lịch sử thảo luận')).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  fixture.controls.beforeHistory = (roomId) => { if (roomId === 'beta') return held; };

  const peer = await context.newPage();
  await enter(peer, 'Yến');
  const alpha = page.getByRole('button', { name: 'Thảo luận' });
  const beta = page.getByRole('button', { name: 'Phát triển' });
  try {
    for (const [index, room] of [beta, alpha, beta, alpha, beta].entries()) {
      await room.click();
      await expect(room).toHaveAttribute('aria-current', 'true');
      await expect.poll(() => fixture.frames.at(-1)).toEqual({
        type: 'room:join', roomId: index % 2 === 0 ? 'beta' : 'alpha',
      });
    }
    await send(peer, 'Chỉ dành cho thảo luận');
    await expect(peer.getByText('Chỉ dành cho thảo luận')).toBeVisible();
    fixture.sendToAll({ type: 'message:new', message: fixtureMessage(3, 'Sai phòng') });
    const arriving = fixtureMessage(4, 'Đến trong lúc tải', 'beta');
    fixture.messages.push(arriving);
    fixture.broadcast(arriving);
    fixture.broadcast(arriving);
    await expect(page.getByText('Đến trong lúc tải')).toHaveCount(1);
    await expect(page.getByText('Sai phòng')).toHaveCount(0);
    await expect(page.getByText('Chỉ dành cho thảo luận')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByText('Lịch sử phát triển')).toBeVisible();
  await expect(page.getByText('Đến trong lúc tải')).toHaveCount(1);
  await expect(page.getByText('Lịch sử thảo luận')).toHaveCount(0);
});

test('reconnects after offline, requests the safe cursor and merges concurrent frames', async ({ page, context }) => {
  const fixture = await attachChatFixture(context, [fixtureMessage(104, 'Mốc trước khi mất mạng')]);
  await enter(page, 'Minh');
  await expect(page.getByText('Mốc trước khi mất mạng')).toBeVisible();
  const composer = page.getByRole('textbox', { name: 'Tin nhắn', exact: true });
  await composer.fill('Bản nháp chưa gửi');
  await context.setOffline(true);
  await expect(page.getByText('Mất kết nối', { exact: true })).toBeVisible();
  await expect(composer).toBeDisabled();

  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  fixture.controls.beforeHistory = (_room, after) => { if (after !== undefined) return held; };
  fixture.messages.push(fixtureMessage(105, 'Tin bỏ lỡ lúc offline'), fixtureMessage(108, 'Một tin bỏ lỡ khác'));
  try {
    await context.setOffline(false);
    await expect(page.getByText('Đã kết nối', { exact: true })).toBeVisible();
    await expect(composer).toHaveValue('Bản nháp chưa gửi');
    await expect.poll(() => fixture.historyRequests.at(-1)).toEqual({ roomId: 'alpha', after: 104 });
    fixture.broadcast(fixtureMessage(110, 'Tin đến qua WebSocket'));
    await expect(page.getByText('Tin đến qua WebSocket')).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByText('Tin bỏ lỡ lúc offline')).toBeVisible();
  await expect(page.locator('.message-html p')).toHaveText([
    'Mốc trước khi mất mạng', 'Tin bỏ lỡ lúc offline', 'Một tin bỏ lỡ khác', 'Tin đến qua WebSocket',
  ]);

  fixture.closeConnections();
  await expect(page.getByText('Đang kết nối lại')).toBeVisible();
  await expect(page.getByText('Đã kết nối', { exact: true })).toBeVisible();
  await expect.poll(() => fixture.controls.sockets).toBe(3);
  await expect.poll(() => fixture.historyRequests.at(-1)?.after).toBe(108);
});

test('keeps optimistic content through timeout and retries the identical UUID and payload', async ({ page, context }) => {
  const fixture = await attachChatFixture(context);
  await page.clock.install();
  await enter(page, 'Tên gốc');
  fixture.controls.dropNextSend = true;
  await send(page, 'Tin cần gửi lại');
  await expect(page.getByText('Đang gửi', { exact: true })).toBeVisible();
  await page.clock.fastForward(8100);
  await expect(page.locator('.message-delivery')).toContainText('Chưa xác nhận');
  await page.getByRole('button', { name: 'Đổi tên hiển thị' }).click();
  await page.getByRole('textbox', { name: 'Tên hiển thị' }).fill('Tên mới');
  await page.getByRole('button', { name: 'Lưu tên' }).click();
  await page.getByRole('button', { name: 'Gửi lại' }).click();
  await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();
  await expect(page.getByText('Tin cần gửi lại')).toHaveCount(1);
  const sent = fixture.frames.filter(({ type }) => type === 'message:send');
  expect(sent).toHaveLength(2);
  expect(sent[0]).toMatchObject({ roomId: 'alpha', displayName: 'Tên gốc', imageId: null });
  expect(sent[0]).toEqual(sent[1]);
});

test('handles REST room list errors and reloads on retry', async ({ page, context }) => {
  const fixture = await attachChatFixture(context);
  fixture.controls.roomsUnavailable = true;
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Tên hiển thị' }).fill('Minh');
  await page.getByRole('button', { name: 'Bắt đầu trò chuyện' }).click();
  await expect(page.getByText('Không thể tải danh sách phòng.', { exact: false })).toBeVisible();
  fixture.controls.roomsUnavailable = false;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Thảo luận' })).toBeVisible();
  await expect(page.getByText('Bắt đầu cuộc trò chuyện')).toBeVisible();
});

test('renders allowed HTML and responsive images, checks four viewport sizes and the mobile drawer', async ({
  page, context,
}, info) => {
  const rich = {
    ...fixtureMessage(1, ''),
    contentHtml: '<p><strong>Định dạng an toàn</strong> <em>In nghiêng</em></p><ul><li>Danh sách</li></ul>'
      + '<a href="https://example.com">Liên kết</a> · <a href="javascript:">Liên kết bị chặn</a>'
      + '<iframe></iframe><p>' + 'NoBreak'.repeat(28) + '</p>',
    imageUrl: '/uploads/ok.gif',
  };
  await attachChatFixture(context, [
    rich, { ...fixtureMessage(2, 'Ảnh không khả dụng'), imageUrl: '/uploads/broken.png' },
  ]);
  await context.route('**/uploads/ok.gif', (route) => route.fulfill({
    contentType: 'image/gif',
    body: Buffer.from('47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b', 'hex'),
  }));
  await context.route('**/uploads/broken.png', (route) => route.fulfill({ status: 404 }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Chào mừng đến với FlowChat.' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('welcome-1440.png') });
  await enter(page, 'Minh Nguyễn');
  await expect(page.locator('.message-html strong')).toHaveText('Định dạng an toàn');
  await expect(page.getByRole('link', { name: 'Liên kết', exact: true })).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByText('Liên kết bị chặn')).not.toHaveAttribute('href', /.*/);
  await expect(page.locator('.message-html iframe')).toHaveCount(0);
  await expect(page.getByText('Ảnh không tải được')).toBeVisible();
  await expect.poll(() => page.getByRole('img', { name: 'Ảnh đính kèm' })
    .evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await send(page, 'Tin nhắn của phiên hiện tại');
  await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();

  for (const width of [1440, 1280, 768, 375]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => {
      const viewport = document.querySelector('.message-viewport');
      return document.documentElement.scrollWidth === innerWidth
        && (!viewport || viewport.scrollWidth === viewport.clientWidth);
    })).toBe(true);
    const viewport = await page.getByRole('region', { name: 'Lịch sử tin nhắn' }).boundingBox();
    const composer = await page.getByRole('textbox', { name: 'Tin nhắn', exact: true }).boundingBox();
    expect(viewport!.y + viewport!.height).toBeLessThan(composer!.y);
    if (width === 1440 || width === 375) await page.screenshot({ path: info.outputPath('chat-' + width + '.png') });
  }
  await page.getByRole('button', { name: 'Mở danh sách phòng' }).click();
  await expect(page.getByRole('dialog', { name: 'Danh sách phòng' })).toBeVisible();
  await page.getByRole('button', { name: 'Phát triển' }).click();
  await expect(page.getByRole('heading', { name: 'Phát triển' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Danh sách phòng' })).not.toBeVisible();
});

test('follows new messages near the bottom without moving the reader from older history', async ({ page, context }) => {
  const fixture = await attachChatFixture(context, Array.from({ length: 36 }, (_, index) =>
    fixtureMessage(index + 1, 'Lịch sử ' + (index + 1))));
  await enter(page, 'Minh');
  const viewport = page.getByRole('region', { name: 'Lịch sử tin nhắn' });
  const gap = () => viewport.evaluate((element) => element.scrollHeight - element.scrollTop - element.clientHeight);
  await expect(page.getByText('Lịch sử 36', { exact: true })).toBeVisible();
  await expect.poll(gap).toBeLessThan(3);
  await viewport.evaluate((element) => { element.scrollTop = 0; });
  await expect(page.getByRole('button', { name: 'Tin nhắn mới nhất' })).toBeVisible();
  fixture.broadcast(fixtureMessage(37, 'Đến khi đang đọc lịch sử'));
  await expect(page.getByText('Đến khi đang đọc lịch sử')).toBeAttached();
  await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBeLessThan(3);
  await page.getByRole('button', { name: 'Tin nhắn mới nhất' }).click();
  await expect.poll(gap).toBeLessThan(3);
  fixture.broadcast(fixtureMessage(38, 'Đến khi đang ở cuối'));
  await expect(page.getByText('Đến khi đang ở cuối')).toBeInViewport();
  await expect.poll(gap).toBeLessThan(3);
});

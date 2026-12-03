import assert from 'node:assert/strict';
import test from 'node:test';
import handler, { MAX_CONTENT_LENGTH, MAX_NAME_LENGTH } from '../api/notify.js';
import { __testing } from '../api/_lib/guard.js';

// 构造一个最小的 res 替身，记录状态码与响应体
const makeRes = () => {
  const res = { statusCode: 0, body: null, headers: {} };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  return res;
};

const makeReq = (body, ip = '203.0.113.9') => ({
  method: 'POST',
  headers: {
    host: 'www.bjyzyes.com',
    origin: 'https://www.bjyzyes.com',
    'x-forwarded-for': ip,
  },
  body,
});

const validForm = {
  name: '张三',
  phone: '13800138000',
  type: '产品咨询',
  content: '想了解 4 盘位 NAS 方案',
};

test.beforeEach(() => __testing.reset());

test('蜜罐字段被填写时静默当作成功，不发送通知', async () => {
  const res = makeRes();
  // 故意不设置 WECOM_WEBHOOK_URL：若逻辑走到发送分支会返回 500，
  // 返回 200 即证明在此之前就被拦下了
  delete process.env.WECOM_WEBHOOK_URL;
  await handler(makeReq({ ...validForm, fax: 'http://spam.example' }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true });
});

test('提交过快时返回可重试的 400 提示，不再返回假成功，也不发送通知或占额度', async () => {
  delete process.env.WECOM_WEBHOOK_URL;
  const ip = '203.0.113.11';

  for (const [language, payload] of [
    ['zh', { fillMs: 500 }],
    ['en', { fillMs: 500 }],
    ['ja', { renderedAt: Date.now() }],
  ]) {
    const res = makeRes();
    await handler(makeReq({ ...validForm, language, ...payload }, ip), res);
    assert.equal(res.statusCode, 400, `${language} 过快提交应返回 400`);
    assert.equal(typeof res.body?.error, 'string');
    assert.ok(res.body.error.length > 0);
  }

  // 稍后正常重发时，每日额度仍然完整（未配置 webhook 返回 500 而非 429）
  const retryRes = makeRes();
  await handler(makeReq({ ...validForm, fillMs: 2_000 }, ip), retryRes);
  assert.equal(retryRes.statusCode, 500);
});

test('客户端时钟快于服务器时，旧版 renderedAt 不会被误判为提交过快', async () => {
  const res = makeRes();
  delete process.env.WECOM_WEBHOOK_URL;
  await handler(makeReq({ ...validForm, renderedAt: Date.now() + 60_000 }, '203.0.113.12'), res);
  assert.equal(res.statusCode, 500);
});

test('正常填写耗时的提交会走到发送逻辑', async () => {
  const res = makeRes();
  delete process.env.WECOM_WEBHOOK_URL;
  // 渲染于 30 秒前，属于真人正常填写速度
  await handler(makeReq({ ...validForm, renderedAt: Date.now() - 30_000 }), res);
  // 未配置 webhook 时应返回 500，说明已越过反垃圾检查
  assert.equal(res.statusCode, 500);
});

test('蜜罐为空字符串不影响正常提交', async () => {
  const res = makeRes();
  delete process.env.WECOM_WEBHOOK_URL;
  await handler(makeReq({ ...validForm, fax: '', fillMs: 30_000 }), res);
  assert.equal(res.statusCode, 500);
});

test('页面打开两秒后提交不算过快：预填 + 自动填充的真人会这么快', async () => {
  const res = makeRes();
  delete process.env.WECOM_WEBHOOK_URL;
  await handler(makeReq({ ...validForm, fillMs: 2_000 }), res);
  // 走到发送逻辑（未配置 webhook 返回 500），而不是被挡下
  assert.equal(res.statusCode, 500);
});

test('姓名或咨询内容超长时返回 400，不静默截断，不发送通知，也不占每日额度', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return { ok: true, status: 200, json: async () => ({ errcode: 0, errmsg: 'ok' }), text: async () => '' };
  };
  process.env.WECOM_WEBHOOK_URL = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test';

  try {
    const ip = '198.51.100.30';
    const slow = { fillMs: 30_000 };

    const longNameRes = makeRes();
    await handler(makeReq({ ...validForm, ...slow, name: '张'.repeat(MAX_NAME_LENGTH + 1) }, ip), longNameRes);
    assert.equal(longNameRes.statusCode, 400);
    assert.match(longNameRes.body.error, new RegExp(String(MAX_NAME_LENGTH)));

    const longContentRes = makeRes();
    await handler(
      makeReq({ ...validForm, ...slow, language: 'en', content: `${'A'.repeat(MAX_CONTENT_LENGTH)}IMPORTANT_TAIL` }, ip),
      longContentRes,
    );
    assert.equal(longContentRes.statusCode, 400);
    assert.match(longContentRes.body.error, new RegExp(String(MAX_CONTENT_LENGTH)));
    assert.equal(fetchCalls, 0, '超长请求不应触发企业微信通知');

    // 刚好达到上限时应完整送达，尾部内容不丢失
    let sentPayload = '';
    globalThis.fetch = async (_url, options) => {
      fetchCalls += 1;
      sentPayload = options.body;
      return { ok: true, status: 200, json: async () => ({ errcode: 0, errmsg: 'ok' }), text: async () => '' };
    };
    const exactContent = `${'A'.repeat(MAX_CONTENT_LENGTH - 'IMPORTANT_TAIL'.length)}IMPORTANT_TAIL`;
    const exactRes = makeRes();
    await handler(
      makeReq({ ...validForm, ...slow, name: '张'.repeat(MAX_NAME_LENGTH), content: exactContent }, ip),
      exactRes,
    );
    assert.equal(exactRes.statusCode, 200);
    assert.deepEqual(exactRes.body, { success: true });
    assert.equal(fetchCalls, 1);
    assert.ok(sentPayload.includes('IMPORTANT_TAIL'));
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.WECOM_WEBHOOK_URL;
  }
});

test('手机号格式不对的提交不占每日额度', async () => {
  delete process.env.WECOM_WEBHOOK_URL;
  const ip = '198.51.100.20';
  const slow = { renderedAt: Date.now() - 30_000 };

  // 连续填错 10 次，每次都是 400 的格式提示，不是 429
  for (let i = 0; i < 10; i += 1) {
    const res = makeRes();
    await handler(makeReq({ ...validForm, ...slow, phone: '12345' }, ip), res);
    assert.equal(res.statusCode, 400);
  }

  // 改对之后，每天 5 次的额度仍然完整
  for (let i = 0; i < 5; i += 1) {
    const res = makeRes();
    await handler(makeReq({ ...validForm, ...slow }, ip), res);
    assert.equal(res.statusCode, 500, `第 ${i + 1} 次有效提交不应被限流`);
  }
  const res = makeRes();
  await handler(makeReq({ ...validForm, ...slow }, ip), res);
  assert.equal(res.statusCode, 429);
});

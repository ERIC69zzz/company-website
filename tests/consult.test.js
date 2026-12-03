import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CONTENT_LENGTH, MAX_NAME_LENGTH } from '../api/notify.js';
import {
  CONSULT_LIMITS,
  consultErrorMessage,
  consultLengthError,
  getConsultContext,
  getConsultPrefill,
  isConsultAccepted,
  selectionInquiryUrl,
} from '../src/data/consult.js';
import { translations } from '../src/i18n/translations.js';

test('前后端表单长度上限一致，且三语提示文案完整', () => {
  assert.equal(CONSULT_LIMITS.name, MAX_NAME_LENGTH);
  assert.equal(CONSULT_LIMITS.content, MAX_CONTENT_LENGTH);

  for (const [language, copy] of Object.entries(translations)) {
    assert.match(copy.consultPage.charsRemaining, /\{count\}/, language);
    assert.match(copy.consultPage.charsOver, /\{count\}/, language);
    assert.match(copy.consultPage.charsOver, /\{max\}/, language);
    assert.match(copy.consultPage.nameTooLong, /\{max\}/, language);
    assert.match(copy.consultPage.contentTooLong, /\{max\}/, language);
  }

  for (const key of ['charsRemaining', 'charsOver', 'nameTooLong', 'contentTooLong']) {
    assert.doesNotMatch(translations.en.consultPage[key], /\p{Script=Han}/u, key);
  }
});

test('表单长度校验在上限内放行，超限时返回当前语言错误', () => {
  for (const [language, copy] of Object.entries(translations)) {
    assert.equal(
      consultLengthError({ name: 'a'.repeat(CONSULT_LIMITS.name), content: 'b'.repeat(CONSULT_LIMITS.content) }, copy),
      null,
      language,
    );
    const nameErr = consultLengthError({ name: 'a'.repeat(CONSULT_LIMITS.name + 1), content: 'ok' }, copy);
    assert.ok(nameErr && nameErr.includes(String(CONSULT_LIMITS.name)), language);
    const contentErr = consultLengthError({ name: 'ok', content: 'b'.repeat(CONSULT_LIMITS.content + 1) }, copy);
    assert.ok(contentErr && contentErr.includes(String(CONSULT_LIMITS.content)), language);
  }
});

test('只有明确确认送达或蜜罐放行的 2xx 响应才视为提交成功', () => {
  assert.equal(isConsultAccepted(true, { success: true }), true);
  assert.equal(isConsultAccepted(true, { ok: true }), true);
  assert.equal(isConsultAccepted(true, {}), false);
  assert.equal(isConsultAccepted(true, null), false);
  assert.equal(isConsultAccepted(false, { success: true }), false);
  assert.equal(isConsultAccepted(false, { error: '提交过快，请确认信息后再试' }), false);
});

test('分类和场景询价保留用户所选品类或型号，并使用当前语言', () => {
  for (const copy of Object.values(translations)) {
    const expectedSubjects = {
      hdd: copy.business.home.categories.hdd.title,
      ssd: copy.business.home.categories.ssd.title,
      'nitro-8tb': 'Nitro',
      'dxp8800-ultra': 'DXP8800 Ultra',
      'pe4-30tb': 'PE4 U.2',
    };
    for (const [item, subject] of Object.entries(expectedSubjects)) {
      const params = new URL(selectionInquiryUrl(item), 'https://example.test').searchParams;
      const prefill = getConsultPrefill(params, copy);
      assert.equal(prefill.type, '价格询价');
      assert.ok(prefill.content.includes(subject));
      assert.ok(getConsultContext(params, copy).includes(subject));
    }
  }
});

test('未知的选型入口使用普通咨询表单', () => {
  const copy = translations.zh;
  for (const item of ['', 'other-disk', 'constructor']) {
    assert.equal(selectionInquiryUrl(item), '/consult');
    const params = new URLSearchParams({ topic: 'selection', item });
    assert.equal(getConsultPrefill(params, copy), null);
    assert.equal(getConsultContext(params, copy), null);
  }
});

// 表单提交失败时页面上显示什么，直接决定客户是再试一次还是直接走人。
// 服务端的错误文案分两类，这里守住这条边界。

const fallback = '提交失败，请稍后重试';

test('400 的校验提示按语言返回，可以直接显示给客户', () => {
  assert.equal(
    consultErrorMessage(400, { error: '联系电话格式不正确' }, fallback),
    '联系电话格式不正确',
  );
  assert.equal(
    consultErrorMessage(400, { error: 'Please enter a valid phone number.' }, fallback),
    'Please enter a valid phone number.',
  );
});

test('500 系列的内部英文报错不外露', () => {
  for (const error of ['Webhook not configured', 'Webhook failed', 'Notify failed']) {
    assert.equal(consultErrorMessage(500, { error }, fallback), fallback);
  }
});

test('限流提示只有中文，英文和日文界面下回落到本地文案', () => {
  const enFallback = 'Submission failed. Please try again later.';
  assert.equal(
    consultErrorMessage(429, { error: '请求过于频繁，请稍后再试' }, enFallback),
    enFallback,
  );
});

test('响应体缺失或为空时回落', () => {
  assert.equal(consultErrorMessage(400, {}, fallback), fallback);
  assert.equal(consultErrorMessage(400, { error: '' }, fallback), fallback);
  assert.equal(consultErrorMessage(400, undefined, fallback), fallback);
  assert.equal(consultErrorMessage(403, { error: 'Forbidden' }, fallback), fallback);
});

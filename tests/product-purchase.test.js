import test from 'node:test';
import assert from 'node:assert/strict';
import { enterpriseProducts } from '../src/data/enterprise.js';
import { products } from '../src/data/products.js';
import { getConsultContext, getConsultPrefill } from '../src/data/consult.js';
import {
  productPurchaseUrl,
  productShippingInquiryUrl,
  purchaseCopy,
  shippingMarkets,
} from '../src/data/product-purchase.js';
import { translations } from '../src/i18n/translations.js';

test('P8+ 现有京东购买链接仅对中国大陆收货地区生效', () => {
  const p8 = enterpriseProducts.find(({ id }) => id === 'zspace-p8-plus');
  assert.equal(productPurchaseUrl(p8, 'CN'), p8.buyUrl);
  for (const market of ['DE', 'JP', 'RU', 'KR', 'OTHER']) {
    assert.equal(productPurchaseUrl(p8, market), null);
  }
  assert.equal(productPurchaseUrl({}, 'CN'), null);
  assert.equal(productPurchaseUrl(null, 'CN'), null);
});

test('按收货地区匹配对应店铺链接，并拒绝非 https 或带凭据的链接与非法地区键', () => {
  const product = {
    purchaseUrls: {
      DE: 'https://seller.example/p8',
      JP: 'http://seller.example/p8',
      RU: 'https://user:password@seller.example/p8',
    },
  };
  assert.equal(productPurchaseUrl(product, 'DE'), 'https://seller.example/p8');
  for (const market of ['JP', 'RU', 'KR', 'constructor', 'toString']) {
    assert.equal(productPurchaseUrl(product, market), null);
  }
});

test('海外配送询价只带入已校验的型号与收货地区，且预填内容与来源提示跟随当前语言', () => {
  const link = new URL(productShippingInquiryUrl('zspace-p8-plus', 'JP'), 'https://www.youzhiyes.com');

  const expected = {
    zh: /P8\+.*日本/,
    en: /P8\+.*Japan/,
    ja: /P8\+.*日本/,
  };

  for (const [language, pattern] of Object.entries(expected)) {
    const copy = translations[language];
    const validTypes = copy.data.consultationTypes.map((item) => item.value);
    const prefill = getConsultPrefill(link.searchParams, copy, language);
    assert.ok(prefill, `${language} 应生成预填`);
    assert.ok(validTypes.includes(prefill.type), `${language} 预填类型必须是合法选项`);
    assert.match(prefill.content, pattern, language);
    assert.match(getConsultContext(link.searchParams, copy, language), pattern, language);
  }

  // 非法商品 ID 或地区回落到普通咨询表单
  assert.equal(productShippingInquiryUrl('unknown-product', 'JP'), '/consult');
  assert.equal(productShippingInquiryUrl('zspace-p8-plus', 'UNKNOWN'), '/consult');

  link.searchParams.set('product', 'unknown');
  assert.equal(getConsultPrefill(link.searchParams, translations.en, 'en'), null);
  assert.equal(getConsultContext(link.searchParams, translations.en, 'en'), null);
});

test('收货地区三语文案完整，英文不含汉字，且所有已配置店铺链接合法', () => {
  for (const [language, copy] of Object.entries(purchaseCopy)) {
    assert.equal(copy.markets.length, shippingMarkets.length, language);
    assert.ok(copy.label && copy.shipping && copy.external && copy.unavailable, language);
    assert.match(copy.context, /\{product\}/, language);
    assert.match(copy.context, /\{market\}/, language);
    assert.match(copy.inquiry, /\{product\}/, language);
    assert.match(copy.inquiry, /\{market\}/, language);
  }

  assert.doesNotMatch(JSON.stringify(purchaseCopy.en), /\p{Script=Han}/u);

  for (const product of [...products, ...enterpriseProducts]) {
    if (!product.purchaseUrls) continue;
    for (const [market, url] of Object.entries(product.purchaseUrls)) {
      assert.ok(shippingMarkets.includes(market), `${product.id} 含未知地区 ${market}`);
      assert.equal(productPurchaseUrl(product, market), new URL(url).href);
    }
  }
});

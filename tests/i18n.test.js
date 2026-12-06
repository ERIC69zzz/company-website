import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { products } from '../src/data/products.js';
import { company, contactCards } from '../src/data/site.js';
import { localizeProducts } from '../src/i18n/products.js';
import { translations } from '../src/i18n/translations.js';
import { resolvePreferredLanguage } from '../src/i18n/language.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

test('首次访问按浏览器偏好顺序匹配支持的语言和地区变体', () => {
  assert.equal(resolvePreferredLanguage(null, ['en-GB', 'zh-CN']), 'en');
  assert.equal(resolvePreferredLanguage(null, ['de-DE', 'ja-JP', 'en']), 'ja');
  assert.equal(resolvePreferredLanguage(null, ['zh-Hant-TW', 'en-US']), 'zh');
  assert.equal(resolvePreferredLanguage(null, ['fr']), 'zh');
  assert.equal(resolvePreferredLanguage(null, []), 'zh');
});

test('保留已保存的语言，遇到无效旧值时继续识别浏览器语言', () => {
  assert.equal(resolvePreferredLanguage('zh', ['en-US']), 'zh');
  assert.equal(resolvePreferredLanguage('en', ['ja-JP']), 'en');
  assert.equal(resolvePreferredLanguage('unknown', ['en-US']), 'en');
});

test('中文、英文和日文均包含完整的核心列表', () => {
  for (const language of ['zh', 'en', 'ja']) {
    const copy = translations[language];
    assert.equal(copy.data.categories.length, 5);
    assert.equal(copy.data.services.length, 4);
    assert.equal(copy.data.contactCards.length, 4);
    assert.equal(copy.data.consultationTypes.length, 6);
  }
});

test('联系卡片上显示的电话、邮箱与点击拨号/发信的目标一致', () => {
  // 卡片文字来自翻译层，链接来自 site.js 的 company；改了一边忘了另一边，
  // 客户看到的号码和实际拨出去的号码就对不上。
  const phoneCard = contactCards.findIndex((card) => card.anchor === 'phone');
  const emailCard = contactCards.findIndex((card) => card.anchor === 'email');
  assert.equal(contactCards[phoneCard].href, company.telHref);
  assert.equal(contactCards[emailCard].href, `mailto:${company.email}`);

  for (const language of ['zh', 'en', 'ja']) {
    const cards = translations[language].data.contactCards;
    assert.equal(cards[phoneCard].content, company.phone, `${language} 电话`);
    assert.equal(cards[emailCard].content, company.email, `${language} 邮箱`);
  }
});

test('邮编文案三种语言都有占位符，英文不含汉字；地址卡与结构化数据用同一个邮编', () => {
  assert.match(company.postalCode, /^\d{6}$/);
  for (const language of ['zh', 'en', 'ja']) {
    assert.match(translations[language].common.postalCode, /\{code\}/, language);
  }
  assert.doesNotMatch(translations.en.common.postalCode, /\p{Script=Han}/u);
  const addressCard = contactCards.find((card) => card.anchor === 'address');
  assert.equal(addressCard.postalCode, company.postalCode);
});

test('页脚的公安备案号与查询链接用的是同一个备案编号', () => {
  assert.equal(company.psb, `京公网安备${company.psbCode}号`);
  const footer = readFileSync(new URL('../src/components/Footer.jsx', import.meta.url), 'utf8');
  assert.match(footer, /beian\.mps\.gov\.cn\/#\/query\/webSearch\?code=\$\{company\.psbCode\}/);
  assert.match(footer, /\{company\.psb\}/);
  // 备案图标是平台提供的文件，引用了就必须真的在 public/ 里
  assert.match(footer, /src="\/beian-mps\.png"/);
  assert.ok(existsSync(`${publicDir}/beian-mps.png`));
});

test('英文和日文产品目录覆盖全部产品', () => {
  for (const language of ['en', 'ja']) {
    const localized = localizeProducts(products, language);
    assert.equal(localized.length, products.length);

    for (const product of localized) {
      assert.ok(product.name);
      assert.ok(product.brand);
      assert.ok(product.shortDesc);
      assert.ok(product.description);
      assert.ok(product.tags.length > 0);
      assert.ok(Object.keys(product.specs).length > 0);
    }
  }
});

test('英文产品文案不残留中文字符', () => {
  const englishProducts = localizeProducts(products, 'en');
  const visibleContent = englishProducts.map((product) => ({
    name: product.name,
    brand: product.brand,
    // price 也会显示给访客：「询价」这类非数字占位必须翻译
    price: product.price,
    shortDesc: product.shortDesc,
    description: product.description,
    tags: product.tags,
    specs: product.specs,
    // 亮点是整个数组被覆盖，漏译时中文会整段漏到英文页
    highlights: product.highlights,
  }));

  assert.doesNotMatch(JSON.stringify(visibleContent), /\p{Script=Han}/u);
});

test('中英日公司介绍包含完整的企业档案与能力内容', () => {
  for (const language of ['zh', 'en', 'ja']) {
    const copy = translations[language];
    const profile = copy.brandPage.profile;

    assert.equal(copy.nav.brandWorld, copy.brandPage.title);
    assert.equal(profile.paragraphs.length, 2);
    assert.equal(profile.metrics.length, 4);
    assert.equal(profile.facts.length, 4);
    assert.equal(profile.capabilities.length, 4);
    assert.equal(profile.industries.length, 5);
    assert.ok(profile.cta);

    for (const item of [...profile.metrics, ...profile.facts, ...profile.capabilities]) {
      assert.ok(item.label || item.title);
      assert.ok(item.value || item.description);
    }
  }
});

test('产品目录里引用的图片都真实存在，图廊不重复', () => {
  for (const product of products) {
    // 封面缺图时页面会回退成占位块，不算错，但路径写法要规范
    assert.match(product.image, /^\/products\/.+\.(jpg|png|webp)$/, `${product.id} 封面路径不规范`);

    if (!product.images) continue;

    // 图廊没有缺图回退，文件名打错会直接留下破图
    for (const src of product.images) {
      assert.match(src, /^\/products\/.+\.(jpg|png|webp)$/, `${product.id} 图廊路径不规范：${src}`);
      assert.ok(existsSync(`${publicDir}${src}`), `${product.id} 图廊引用了不存在的图片：${src}`);
    }
    assert.equal(new Set(product.images).size, product.images.length, `${product.id} 图廊有重复图片`);
    assert.equal(product.images[0], product.image, `${product.id} 图廊第一张应与封面一致`);
  }
});

test('含中文的规格取值在英日两版都有对应翻译，不会原样漏出中文', () => {
  const han = /\p{Script=Han}/u;
  const zh = localizeProducts(products, 'zh');
  const en = localizeProducts(products, 'en');
  const ja = localizeProducts(products, 'ja');

  zh.forEach((product, i) => {
    const keys = Object.keys(product.specs);
    keys.forEach((key, k) => {
      const original = product.specs[key];
      // 纯型号、接口这类本来就不含中文的取值不需要翻译
      if (!han.test(original)) return;

      const english = Object.values(en[i].specs)[k];
      const japanese = Object.values(ja[i].specs)[k];
      assert.notEqual(english, original, `${product.id} 的「${key}」缺英文翻译：${original}`);
      assert.notEqual(japanese, original, `${product.id} 的「${key}」缺日文翻译：${original}`);
    });
  });
});

test('英日两版的新闻译文条目一致、字段完整，且英文译文不含汉字', () => {
  const enNews = translations.en.brandPage.externalNews;
  const jaNews = translations.ja.brandPage.externalNews;
  assert.deepEqual(Object.keys(enNews).sort(), Object.keys(jaNews).sort());
  for (const [id, item] of Object.entries(enNews)) {
    assert.ok(item.title && item.desc, `en 新闻 ${id} 缺字段`);
    assert.doesNotMatch(JSON.stringify(item), /\p{Script=Han}/u, `en 新闻 ${id} 含汉字`);
  }
  for (const [id, item] of Object.entries(jaNews)) {
    assert.ok(item.title && item.desc, `ja 新闻 ${id} 缺字段`);
  }
});

test('隐私政策三语结构一致，英文不含汉字与中文全角冒号，且页面使用本地化公司名与地址', () => {
  const sectionCount = translations.zh.privacyPage.sections.length;
  for (const language of ['zh', 'en', 'ja']) {
    const p = translations[language].privacyPage;
    assert.equal(p.sections.length, sectionCount, language);
    assert.ok(p.updated && p.updatedLabel && p.phoneLabel && p.emailLabel, language);
    assert.match(JSON.stringify(p.sections), /www\.youzhiyes\.com/, `${language} 隐私政策应说明主站托管情况`);
  }

  assert.doesNotMatch(JSON.stringify(translations.en.privacyPage), /[\p{Script=Han}：]/u);

  const privacyPage = readFileSync(new URL('../src/pages/PrivacyPage.jsx', import.meta.url), 'utf8');
  assert.match(privacyPage, /copy\.footer\.fullName/);
  assert.match(privacyPage, /copy\.footer\.address/);
  assert.doesNotMatch(privacyPage, /company\.fullName|company\.address|：/);
});

test('购买链接必须是 https 外链，不能是站内路径或危险协议', () => {
  for (const product of products) {
    if (!product.buyUrl) continue;

    // 详情页会把它渲染成 target=_blank 的外链，写错协议会变成可点击的隐患
    const url = new URL(product.buyUrl);
    assert.equal(url.protocol, 'https:', `${product.id} 的 buyUrl 不是 https：${product.buyUrl}`);
    assert.ok(url.host, `${product.id} 的 buyUrl 缺少域名`);
  }
});

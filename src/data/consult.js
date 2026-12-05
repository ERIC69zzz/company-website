// 带扩展名：这个模块会被 node --test 直接加载，Node 的 ESM 不做扩展名补全。
import { enterpriseProducts, enterpriseSeries } from './enterprise.js';
import { findPurchasableProduct, purchaseCopy, shippingMarkets } from './product-purchase.js';

// 服务入口带到咨询表单的主题。value 一律用 consultationTypes 里的中文字面量，
// 它跨语言稳定（只翻 label 不翻 value），所以这张表三种语言共用一份。
//
// 数据迁移没有对应的咨询类型，归到「方案定制」，靠预填的需求描述点明是迁移。
export const consultTopics = {
  solution: '方案定制',
  onsite: '上门部署',
  support: '售后支持',
  migration: '方案定制',
};

export const consultUrl = (topic) =>
  Object.hasOwn(consultTopics, topic) ? `/consult?topic=${topic}` : '/consult';

const selectionSubjects = new Map([
  ['hdd', (copy) => copy.business.home.categories.hdd.title],
  ['ssd', (copy) => copy.business.home.categories.ssd.title],
  ['nitro-8tb', (copy) => copy.business.scenarios.items.creator.model],
  ['dxp8800-ultra', (copy) => copy.business.scenarios.items.team.model],
  ['pe4-30tb', (copy) => copy.business.scenarios.items.enterprise.model],
]);

export const selectionInquiryUrl = (item) =>
  selectionSubjects.has(item) ? `/consult?topic=selection&item=${item}` : '/consult';

function selectionText(params, copy, field) {
  const subject = selectionSubjects.get(params.get('item'))?.(copy);
  return subject ? copy.selectionInquiry[field].replace('{subject}', subject) : null;
}

// 企业询价走单独的模板（要拼系列号），其余服务主题共用 consultTopics 文案。
const readTopic = (searchParams) => String(searchParams.get('topic') || '');

function resolveShippingText(searchParams, language, field) {
  const product = findPurchasableProduct(searchParams.get('product'));
  const marketIndex = shippingMarkets.indexOf(searchParams.get('market'));
  if (!product || marketIndex < 0) return null;
  const region = purchaseCopy[language] ?? purchaseCopy.zh;
  return region[field]
    .replace('{product}', product.name)
    .replace('{market}', region.markets[marketIndex]);
}

// 返回填进表单的字段，没有匹配的主题时返回 null。
// 只回填咨询类型与需求描述，绝不预填姓名、电话等客户个人信息。
export function getConsultPrefill(searchParams, copy, language = 'zh') {
  const topic = readTopic(searchParams);

  if (topic === 'product-shipping') {
    const content = resolveShippingText(searchParams, language, 'inquiry');
    return content ? { type: '价格询价', content } : null;
  }

  if (topic === 'selection') {
    const content = selectionText(searchParams, copy, 'template');
    return content ? { type: '价格询价', content } : null;
  }

  if (topic === 'enterprise') {
    // 询价可以来自某个 SSD 系列，也可以来自某台整机，两者填进同一个占位
    const series = enterpriseSeries.find((item) => item.id === searchParams.get('series'));
    const product = enterpriseProducts.find((item) => item.name === searchParams.get('model'));
    const subject = series ? `Exascend ${series.id} ` : product ? `${product.brand} ${product.name} ` : '';
    return {
      type: '方案定制',
      content: copy.business.enterprise.inquiryTemplate.replace('{series}', subject),
    };
  }

  if (!Object.hasOwn(consultTopics, topic)) return null;

  return { type: consultTopics[topic], content: copy.consultTopics[topic].template };
}

// 表单上方的来源说明，让用户知道自己是从哪个入口过来的。
export function getConsultContext(searchParams, copy, language = 'zh') {
  const topic = readTopic(searchParams);
  if (topic === 'product-shipping') return resolveShippingText(searchParams, language, 'context');
  if (topic === 'selection') return selectionText(searchParams, copy, 'context');
  if (topic === 'enterprise') return copy.business.enterprise.consultContext;
  return Object.hasOwn(consultTopics, topic) ? copy.consultTopics[topic].context : null;
}

// 与 api/notify.js 保持一致（api/ 独立部署到 ECS 与 Vercel，不能直接导入 src/，由单测守住同步）。
export const CONSULT_LIMITS = {
  name: 30,
  content: 800,
};

export function consultLengthError(form, copy) {
  if (String(form?.name || '').length > CONSULT_LIMITS.name) {
    return copy.consultPage.nameTooLong.replace('{max}', String(CONSULT_LIMITS.name));
  }
  if (String(form?.content || '').length > CONSULT_LIMITS.content) {
    return copy.consultPage.contentTooLong.replace('{max}', String(CONSULT_LIMITS.content));
  }
  return null;
}

// 只有后端明确确认已送达（success: true）或蜜罐放行（ok: true）时才算成功，
// 防止网关/代理返回空体或 HTML 200 时误报提交成功。
export function isConsultAccepted(ok, data) {
  return Boolean(ok && (data?.success === true || data?.ok === true));
}

// 提交失败时给客户看的文案。
// 400 是服务端按语言返回的表单校验提示（姓名没填、超长、手机号格式不对、提交过快），可以直接显示；
// 其它状态的文案是给我们自己看的 —— 限流提示只有中文，500 系列是英文技术信息，
// 一律回落到本地文案，否则客户会在页面上看到 "Webhook not configured" 这种东西。
export function consultErrorMessage(status, data, fallback) {
  if (status === 400 && typeof data?.error === 'string' && data.error) {
    return data.error;
  }
  return fallback;
}

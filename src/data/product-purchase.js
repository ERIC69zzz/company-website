import { enterpriseProducts } from './enterprise.js';
import { products } from './products.js';

export const shippingMarkets = ['CN', 'DE', 'JP', 'RU', 'KR', 'OTHER'];

const allProducts = [...products, ...enterpriseProducts];

export function findPurchasableProduct(id) {
  return allProducts.find((item) => item.id === id) || null;
}

// 界面语言只控制文案显示，收货地区由访客按实际配送目的地主动选择。
export function productPurchaseUrl(product, market) {
  if (!product || !shippingMarkets.includes(market)) return null;
  const marketUrl = product.purchaseUrls && Object.hasOwn(product.purchaseUrls, market)
    ? product.purchaseUrls[market]
    : null;
  const url = marketUrl ?? (market === 'CN' ? product.buyUrl : null);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

export function productShippingInquiryUrl(id, market) {
  if (!findPurchasableProduct(id) || !shippingMarkets.includes(market)) return '/consult';
  return `/consult?${new URLSearchParams({ topic: 'product-shipping', product: id, market })}`;
}

export const purchaseCopy = {
  zh: {
    label: '收货地区',
    markets: ['中国大陆', '德国', '日本', '俄罗斯', '韩国', '其他地区'],
    shipping: '咨询配送与报价',
    external: '在新标签页打开商家商品页。',
    unavailable: '该地区暂无在线购买链接，可咨询配送与报价。',
    context: '配送与报价 · {product}（{market}）',
    inquiry: '您好，我想咨询 {product} 配送到{market}的价格和交期。',
  },
  en: {
    label: 'Delivery destination',
    markets: ['Mainland China', 'Germany', 'Japan', 'Russia', 'South Korea', 'Other destinations'],
    shipping: 'Ask about shipping and pricing',
    external: 'Opens the seller’s product page in a new tab.',
    unavailable: 'No online purchase link is listed for this destination. Ask us about shipping and pricing.',
    context: 'Shipping & quote · {product} ({market})',
    inquiry: 'Hello, I’d like to ask about pricing and lead time for {product}, shipping to {market}.',
  },
  ja: {
    label: '配送先',
    markets: ['中国本土', 'ドイツ', '日本', 'ロシア', '韓国', 'その他'],
    shipping: '配送・価格について問い合わせる',
    external: '販売店の商品ページを新しいタブで開きます。',
    unavailable: 'この配送先のオンライン購入リンクはありません。配送・価格についてお問い合わせください。',
    context: '配送・お見積もり · {product}（{market}）',
    inquiry: '{product} の{market}への配送、価格、納期について問い合わせたいです。',
  },
};

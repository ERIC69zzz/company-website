import { useId } from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { useLanguage } from '../i18n/language';
import { purchaseCopy, shippingMarkets } from '../data/product-purchase';

export default function ProductPurchaseRegion({ market, onChange }) {
  const id = useId();
  const { language } = useLanguage();
  const copy = purchaseCopy[language] ?? purchaseCopy.zh;

  return (
    <div className="product-detail__region">
      <label htmlFor={id} className="product-detail__region-label">
        <Globe aria-hidden="true" />
        {copy.label}
      </label>
      <div className="product-detail__region-select">
        <select
          id={id}
          value={market}
          onChange={(event) => onChange(event.target.value)}
        >
          {shippingMarkets.map((value, index) => (
            <option key={value} value={value}>{copy.markets[index]}</option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" className="product-detail__region-chevron" />
      </div>
    </div>
  );
}

import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { selectionInquiryUrl } from '../data/consult';
import { useLanguage } from '../i18n/language';
import { storageCategoryGuide } from '../i18n/storageCategoryGuide';
import '../styles/storageCategoryGuide.css';

export default function StorageCategoryGuide({ category }) {
  const { language } = useLanguage();
  const guide = storageCategoryGuide[language][category];

  return (
    <section className="drive-guide" aria-labelledby="drive-guide-title">
      <h2 id="drive-guide-title">{guide.title}</h2>
      <figure className="drive-guide__photo">
        <img src={`/categories/${category}.webp`} width="800" height="480" alt="" />
        <figcaption>{guide.caption}</figcaption>
      </figure>
      <div className="drive-guide__choices">
        <dl>
          {guide.details.map(([label, description]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
        <Link className="storage-button" to={selectionInquiryUrl(category)}>
          {guide.action}<ArrowRight aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

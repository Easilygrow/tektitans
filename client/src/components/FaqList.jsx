import { Icon } from './ui';

// Accordion used for every FAQ on the site (home, FAQ page, Pricing, For Companies). Styles: "FAQ accordion" in app.css.
export default function FaqList({ items, open = 0 }) {
  return (
    <div className="faq-list">
      {items.map(([q, a], i) => (
        <details key={q} className="faq-item" open={i === open}>
          <summary>
            <span className="faq-item__num">{String(i + 1).padStart(2, '0')}</span>
            <span className="faq-item__q">{q}</span>
            <span className="faq-item__icon"><Icon name="plus" size={18} /></span>
          </summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}

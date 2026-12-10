import { Icon } from './ui';

export default function FaqList({ items }) {
  return (
    <div className="emp-faq">
      {items.map(([q, a]) => (
        <details key={q} className="pw-card emp-faq__item"><summary>{q}<Icon name="plus" size={18} /></summary><p className="pw-support">{a}</p></details>
      ))}
    </div>
  );
}

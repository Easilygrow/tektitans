import { useId, useRef, useState } from 'react';
import { Icon } from './ui';

export const hasSkill = (list, s) => list.some((x) => x.toLowerCase() === s.toLowerCase());
const OTHERS = 'Others';

// Chips plus a search box; the list below filters as you type. "Others" (always last) asks for skills that are not listed.
// Enter picks the first match, Backspace on an empty box removes the last chip.
export default function SkillPicker({ id, value, onChange, suggestions, error, onOthers, max = 30 }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const listId = useId();
  const inputRef = useRef(null);
  const matches = suggestions.filter((s) => !hasSkill(value, s) && s.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 50);
  const options = [...matches, OTHERS];
  const add = (s) => {
    setText('');
    if (s === OTHERS) { setOpen(false); onOthers(); return; }
    if (!hasSkill(value, s) && value.length < max) onChange([...value, s]);
  };
  return (
    <div className="cp-picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <div className={`cp-tags ${error ? 'is-invalid' : ''}`} onClick={() => inputRef.current?.focus()}>
        {value.map((s) => (
          <span key={s} className="cp-tag">{s}
            <button type="button" aria-label={`Remove ${s}`} onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x !== s)); }}><Icon name="close" size={13} strokeWidth={2.5} /></button>
          </span>
        ))}
        <input
          id={id} ref={inputRef} className="cp-tags__input" value={text} placeholder={value.length ? '' : 'Search or pick a skill'}
          role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          {...(error ? { 'aria-invalid': true, 'aria-describedby': `${id}-err` } : {})}
          onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); if (text.trim()) add(options[0]); }
            else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
            else if (e.key === 'Escape') setOpen(false);
          }}
        />
        <button type="button" className="cp-tags__toggle" aria-label={open ? 'Hide skill suggestions' : 'Show skill suggestions'} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}><Icon name="chevronDown" size={18} /></button>
      </div>
      {open && (
        <ul className="cp-options" id={listId} role="listbox">
          {matches.length === 0 && <li className="cp-options__none" aria-disabled="true">No matching skill. Choose Others to add it.</li>}
          {options.map((s) => (
            <li key={s} role="option" aria-selected="false" tabIndex={-1} className={s === OTHERS ? 'cp-options__others' : undefined} onMouseDown={(e) => { e.preventDefault(); add(s); }}>
              {s === OTHERS && <Icon name="plus" size={16} />}{s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

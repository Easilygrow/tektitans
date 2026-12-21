import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './ui';

export const hasSkill = (list, s) => list.some((x) => x.toLowerCase() === s.toLowerCase());
const OTHERS = 'Others';

// Multi-select: chips plus a search box, and a checkbox list that stays open so several skills can be ticked in a row.
// "Others" (always last) asks for skills that are not listed. Arrow keys move, Enter or Space ticks,
// Backspace on an empty box removes the last chip, Escape closes.
export default function SkillPicker({ id, value, onChange, suggestions, error, onOthers, max = 30 }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef(null);
  const q = text.trim().toLowerCase();
  // Picked skills not in the suggestions (typed under Others) still show, ticked, at the top.
  const all = [...value.filter((s) => !hasSkill(suggestions, s)), ...suggestions];
  const matches = all.filter((s) => s.toLowerCase().includes(q)).slice(0, 80);
  const options = [...matches, OTHERS];
  const full = value.length >= max;
  const toggle = (s) => {
    if (s === OTHERS) { setText(''); setOpen(false); onOthers?.(); return; }
    if (hasSkill(value, s)) onChange(value.filter((x) => x.toLowerCase() !== s.toLowerCase()));
    else if (!full) onChange([...value, s]);
  };
  const openList = () => { setOpen(true); setActive(0); };
  const optId = (i) => `${listId}-o${i}`;
  // Keep the option chosen with the arrow keys in view.
  useEffect(() => { if (open) document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' }); }, [open, active]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="cp-picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <div className={`cp-tags ${error ? 'is-invalid' : ''}`} onClick={() => { inputRef.current?.focus(); if (!open) openList(); }}>
        {value.map((s) => (
          <span key={s} className="cp-tag">{s}
            <button type="button" aria-label={`Remove ${s}`} onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x !== s)); }}><Icon name="close" size={13} strokeWidth={2.5} /></button>
          </span>
        ))}
        <input
          id={id} ref={inputRef} className="cp-tags__input" value={text} placeholder={value.length ? 'Add more skills' : 'Select one or more skills'}
          role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? optId(active) : undefined}
          {...(error ? { 'aria-invalid': true, 'aria-describedby': `${id}-err` } : {})}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); }} onFocus={openList}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) openList(); else setActive((a) => Math.min(a + 1, options.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter' || (e.key === ' ' && !text)) { e.preventDefault(); if (open && options[active]) toggle(options[active]); else openList(); }
            else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
            else if (e.key === 'Escape') setOpen(false);
          }}
        />
        <button type="button" className="cp-tags__toggle" aria-label={open ? 'Hide skill list' : 'Show skill list'} onClick={(e) => { e.stopPropagation(); if (open) setOpen(false); else { inputRef.current?.focus(); openList(); } }}><Icon name="chevronDown" size={18} /></button>
      </div>
      {open && (
        <div className="cp-options cp-options--multi">
          <div className="cp-options__head">
            <span>{value.length ? `${value.length} selected` : 'Select one or more'}{max < 100 ? ` · up to ${max}` : ''}</span>
            {value.length > 0 && <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange([])}>Clear all</button>}
          </div>
          <ul id={listId} role="listbox" aria-multiselectable="true" aria-label="Skills">
            {matches.length === 0 && <li className="cp-options__none" aria-disabled="true">No matching skill. Choose Others to add it.</li>}
            {options.map((s, i) => {
              if (s === OTHERS) {
                return (
                  <li key={s} id={optId(i)} role="option" aria-selected="false" className={`cp-options__others ${i === active ? 'is-active' : ''}`}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(s)} onMouseEnter={() => setActive(i)}>
                    <Icon name="plus" size={16} />Others (not in list)
                  </li>
                );
              }
              const on = hasSkill(value, s);
              const off = !on && full;
              return (
                <li key={s} id={optId(i)} role="option" aria-selected={on} aria-disabled={off || undefined}
                  className={`cp-opt ${on ? 'is-on' : ''} ${off ? 'is-off' : ''} ${i === active ? 'is-active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(s)} onMouseEnter={() => setActive(i)}>
                  <span className="cp-check" aria-hidden="true">{on && <Icon name="check" size={14} strokeWidth={3} />}</span>{s}
                </li>
              );
            })}
          </ul>
          <div className="cp-options__foot">
            <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); setText(''); }}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

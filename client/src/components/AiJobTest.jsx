import { useState } from 'react';
import { Icon } from './ui';
import { hasSkill } from './SkillPicker';

export const AI_LEVELS = [['mixed', 'Mixed (easy to hard)'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
export const MAX_AI_SKILLS = 5;
export const emptyAiTest = (skills = []) => ({ skills: skills.slice(0, MAX_AI_SKILLS), level: 'mixed', perSkill: 10 });
const STATUS = {
  preparing: ['clock', 'AI is writing the questions. This takes a minute or two after you save.'],
  ready: ['check', 'Questions are ready. Every applicant gets the same questions in their own order.'],
  failed: ['alert', 'AI could not write the questions last time. Save again, or it retries when a candidate opens the test.']
};

// Job test made by AI: pick the skills, the level and how many questions per skill.
// Saved jobs show where the questions are; changing skills, level or count makes a new set.
export default function AiJobTest({ value, onChange, suggestions, status, cutoff, onCutoff, minutes, onMinutes, autoReject, onAutoReject }) {
  const [other, setOther] = useState('');
  const set = (patch) => onChange({ ...value, ...patch });
  const add = (s) => { const v = s.trim().slice(0, 40); if (v && !hasSkill(value.skills, v) && value.skills.length < MAX_AI_SKILLS) set({ skills: [...value.skills, v] }); };
  const options = suggestions.filter((s) => !hasSkill(value.skills, s));
  const total = value.skills.length * Number(value.perSkill || 0);
  const st = STATUS[status];
  return (
    <div className="stack-4">
      <div className="field">
        <label htmlFor="ai-skill">Skills to test<span className="req" aria-hidden="true">*</span></label>
        {value.skills.length > 0 && (
          <div className="row" style={{ gap: 'var(--space-2)' }}>
            {value.skills.map((s) => <span key={s} className="cp-tag">{s}<button type="button" aria-label={`Remove ${s}`} onClick={() => set({ skills: value.skills.filter((x) => x !== s) })}><Icon name="close" size={13} strokeWidth={2.5} /></button></span>)}
          </div>
        )}
        <div className="row" style={{ gap: 'var(--space-2)', flexWrap: 'nowrap' }}>
          <select id="ai-skill" className="select" value="" disabled={value.skills.length >= MAX_AI_SKILLS} onChange={(e) => add(e.target.value)}>
            <option value="">{value.skills.length >= MAX_AI_SKILLS ? `Up to ${MAX_AI_SKILLS} skills` : 'Add a skill'}</option>
            {options.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <input className="input" aria-label="Other skill" placeholder="Or type another skill" value={other} maxLength={40} disabled={value.skills.length >= MAX_AI_SKILLS}
            onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(other); setOther(''); } }} />
          <button type="button" className="pw-btn pw-btn--secondary" disabled={!other.trim() || value.skills.length >= MAX_AI_SKILLS} onClick={() => { add(other); setOther(''); }}><Icon name="plus" size={16} />Add</button>
        </div>
        <span className="hint">AI writes multiple-choice questions on these skills, the same way as the candidate skill tests.</span>
      </div>
      <div className="jt-settings">
        <div className="field">
          <label htmlFor="ai-level">Level</label>
          <select id="ai-level" className="select" value={value.level} onChange={(e) => set({ level: e.target.value })}>{AI_LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </div>
        <div className="field">
          <label htmlFor="ai-per">Questions per skill</label>
          <select id="ai-per" className="select" value={value.perSkill} onChange={(e) => set({ perSkill: Number(e.target.value) })}>{[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </div>
      </div>
      <div className="jt-settings">
        <div className="field">
          <label htmlFor="jt-minutes">Test time (minutes)<span className="req" aria-hidden="true">*</span></label>
          <input id="jt-minutes" className="input" type="number" min="1" max="180" step="1" required value={minutes} onChange={(e) => onMinutes(e.target.value)} />
          <span className="hint">The countdown candidates see. The test submits itself when it reaches zero.</span>
        </div>
        <div className="field">
          <label htmlFor="jt-cutoff">Pass cutoff (%)</label>
          <input id="jt-cutoff" className="input" type="number" min="0" max="100" value={cutoff} onChange={(e) => onCutoff(e.target.value)} />
          <span className="hint">Scores below this are highlighted on the applicants page.</span>
        </div>
      </div>
      <span className="pw-support" style={{ fontSize: 14 }}>{total} question{total === 1 ? '' : 's'} in total · {minutes || '—'} min{total > 60 ? ' · at most 60 questions' : ''}</span>
      {st && <div className={`callout ${status === 'failed' ? '' : 'callout--muted'}`} role="status"><Icon name={st[0]} /><span>{st[1]}</span></div>}
      <label className="jt-autoreject">
        <input type="checkbox" checked={!!autoReject} onChange={(e) => onAutoReject(e.target.checked)} />
        <span><strong>Auto-reject below the pass cutoff</strong>
          <small>Candidates who score under {cutoff === '' ? 60 : cutoff}% are moved to Rejected as soon as they apply. You can still move them back later.</small></span>
      </label>
    </div>
  );
}

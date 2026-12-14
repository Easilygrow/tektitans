import { useMemo, useState } from 'react';
import { useApi, useDebounced } from '../../api/hooks';
import { qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Pager, Spinner, usePaged } from '../../components/ui';

export default function CandidateSearch() {
  const [skill, setSkill] = useState('');
  const [minScore, setMinScore] = useState('');
  const [city, setCity] = useState('');
  const dCity = useDebounced(city);
  const meta = useApi('/meta/skills');
  const query = useMemo(() => qs({ skill, minScore, city: dCity }), [skill, minScore, dCity]);
  const { data, loading, error, reload } = useApi(`/employer/candidates${query}`);
  const paged = usePaged(data?.items, { initialLimit: 9, resetKey: query });

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">Candidate search</h1><p className="pw-support">Pre-assessed candidates with verified skill scores.</p></div></div>
      <div className="pw-card"><div className="form-grid">
        <div className="field"><label htmlFor="cs-skill">Skill</label><select id="cs-skill" className="select" value={skill} onChange={(e) => setSkill(e.target.value)}><option value="">Any verified skill</option>{(meta.data?.testSkills || []).map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
        <div className="field"><label htmlFor="cs-min">Minimum score</label><input id="cs-min" className="input" type="number" min="0" max="100" value={minScore} onChange={(e) => setMinScore(e.target.value)} disabled={!skill} placeholder={skill ? 'e.g. 70' : 'Pick a skill first'} /></div>
        <div className="field"><label htmlFor="cs-city">City</label><input id="cs-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Any city" /></div>
      </div></div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : !data?.items.length ? <div className="pw-card"><Empty title="No candidates match" text="Lower the minimum score or try another skill." /></div> : (
        <div className="pw-grid pw-grid--3">
          {paged.items.map((c) => (
            <article key={c._id} className={`pw-card${c.topCandidate ? ' cs-top' : ''}`}>
              {c.topCandidate && <span className="cs-top__badge"><Icon name="star" size={13} />Top candidate</span>}
              <h2 className="pw-h4" style={{ fontSize: 19 }}>{c.name}</h2>
              <p className="pw-support">{[c.degree, c.college, c.graduationYear, c.city].filter(Boolean).join(' · ') || 'Profile in progress'}</p>
              <div className="stack-2">{c.skillScores.map((s) => (
                <div key={s.skill} className="stack-2" style={{ gap: 4 }}>
                  <div className="row-between" style={{ fontSize: 14 }}><span className="row" style={{ gap: 6, fontWeight: 600 }}>{s.skill}<span style={{ color: 'var(--accent)', display: 'inline-flex' }}><Icon name="badge" size={14} label="Verified" /></span></span><span>{s.score}</span></div>
                  <div className="bar" style={{ height: 6 }}><span style={{ width: `${s.score}%` }} /></div>
                </div>
              ))}</div>
              {c.projectLink && <a href={c.projectLink} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, fontSize: 15 }}>View project</a>}
            </article>
          ))}
        </div>
      )}
      {data && <Pager {...paged.pager} sizes={[9, 18, 36]} />}
      <p className="pw-label" style={{ fontWeight: 500 }}>Contact details are shared once a candidate applies to one of your jobs.</p>
    </>
  );
}

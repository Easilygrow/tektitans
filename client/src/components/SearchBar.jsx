import { useState } from 'react';
import { Icon } from './ui';

// The 3-field search: skill/role/company · experience · location.
export default function SearchBar({ initial = {}, onSearch, locations = [] }) {
  const [q, setQ] = useState(initial.q || '');
  const [experience, setExperience] = useState(initial.experience ?? '');
  const [location, setLocation] = useState(initial.location || '');
  return (
    <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); onSearch({ q: q.trim(), experience, location: location.trim() }); }}>
      <label className="sr-only" htmlFor="sb-q">Skill, role or company</label>
      <input id="sb-q" className="input" placeholder="Skill, role or company" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="sr-only" htmlFor="sb-exp">Experience</label>
      <select id="sb-exp" className="select" value={experience} onChange={(e) => setExperience(e.target.value)}>
        <option value="">Experience</option>
        <option value="0">Fresher (0 yrs)</option>
        <option value="1">1 year</option>
        <option value="2">2 years</option>
      </select>
      <label className="sr-only" htmlFor="sb-loc">Location</label>
      <input id="sb-loc" className="input" placeholder="Location" list="sb-locations" value={location} onChange={(e) => setLocation(e.target.value)} />
      <datalist id="sb-locations">{['Remote', ...locations].filter((v, i, a) => a.indexOf(v) === i).map((l) => <option key={l} value={l} />)}</datalist>
      <button className="pw-btn pw-btn--primary" type="submit"><Icon name="search" size={18} />Search</button>
    </form>
  );
}

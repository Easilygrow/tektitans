import { useEffect, useState } from 'react';
import { Icon } from './ui';

const MOBILE_QUERY = '(max-width: 767px)';
function useIsMobile() {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setMobile(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}

// Desktop: the 3-field search (skill/role/company · experience · location).
// Phones: one box for skills, roles, companies and places, separated by commas ("Java, React, Noida").
export default function SearchBar({ initial = {}, onSearch, locations = [] }) {
  const mobile = useIsMobile();
  const [q, setQ] = useState(initial.q || '');
  const [experience, setExperience] = useState(initial.experience ?? '');
  const [location, setLocation] = useState(initial.location || '');
  // On phones the location lives in the one box, so carry a location set on desktop into it.
  const [one, setOne] = useState([initial.q, initial.location].filter(Boolean).join(', '));

  if (mobile) {
    return (
      <form className="searchbar searchbar--one" role="search" onSubmit={(e) => { e.preventDefault(); onSearch({ q: one.trim(), location: '', experience: '' }); }}>
        <label className="sr-only" htmlFor="sb-one">Search skills, roles, companies or locations</label>
        <div className="searchbar__field">
          <Icon name="search" size={18} />
          <input id="sb-one" className="input" type="search" enterKeyHint="search" placeholder="Skills, role, company, location"
            value={one} onChange={(e) => setOne(e.target.value)} />
        </div>
        <button className="pw-btn pw-btn--primary" type="submit" aria-label="Search"><Icon name="search" size={18} /></button>
      </form>
    );
  }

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

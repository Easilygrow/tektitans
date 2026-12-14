import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { Empty, ErrorBox, Pager, Spinner, usePaged } from '../../components/ui';
import JobCard from '../../components/JobCard';

// Jobs the candidate bookmarked, last saved first. Unsaving a job here takes it off the list.
export default function SavedJobs() {
  const { data, loading, error, reload } = useApi('/candidate/saved');
  const paged = usePaged(data?.items);
  const count = data?.items.length || 0;

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6">
        <div className="page-head">
          <div><h1 className="pw-h2">Saved jobs</h1><p className="pw-support">{count ? `${count} ${count === 1 ? 'job' : 'jobs'} you saved to apply later.` : 'Jobs you bookmark show up here.'}</p></div>
          <Link className="pw-btn pw-btn--primary" to="/jobs">Find more jobs</Link>
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Spinner /> : data && !count ? (
          <div className="pw-card"><Empty title="No saved jobs yet" text="Tap the bookmark icon on any job to save it here." action={<Link className="pw-btn pw-btn--primary" to="/jobs">Browse jobs</Link>} /></div>
        ) : data && (
          <div className="stack-4">
            <div className="pw-grid pw-grid--3">
              {paged.items.map((j) => (
                <div key={j._id} className="stack-2">
                  {j.closed && <span className="pw-badge" style={{ alignSelf: 'flex-start' }}>No longer accepting applications</span>}
                  <JobCard job={j} onChange={reload} />
                </div>
              ))}
            </div>
            <Pager {...paged.pager} />
          </div>
        )}
      </div>
    </div>
  );
}

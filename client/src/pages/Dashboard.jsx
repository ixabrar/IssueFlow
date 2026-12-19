import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { get } from '../api.js';
import Spinner from '../components/Spinner.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { StatusBadge, PriorityBadge, statusLabel, priorityLabel } from '../components/badges.jsx';

const STATUS_ORDER = ['open', 'in_progress', 'review', 'resolved', 'closed'];
const PRIORITY_ORDER = ['critical', 'high', 'medium', 'low'];

function CountBars({ title, order, counts, labelFor, classNameFor }) {
  const total = order.reduce((sum, key) => sum + (counts[key] || 0), 0);

  return (
    <section className="card">
      <h2 className="card__title">{title}</h2>
      {total === 0 ? (
        <p className="muted">Nothing here yet.</p>
      ) : (
        <ul className="bars">
          {order.map((key) => {
            const value = counts[key] || 0;
            const percent = total ? Math.round((value / total) * 100) : 0;
            return (
              <li key={key} className="bars__row">
                <span className={`bars__label ${classNameFor(key)}`}>{labelFor(key)}</span>
                <span className="bars__track">
                  <span className="bars__fill" style={{ width: `${percent}%` }} />
                </span>
                <span className="bars__value">{value}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    get('/api/dashboard/overview')
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    );
  }

  if (!data) return <Spinner label="Loading dashboard…" />;

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">Everything you can see, across all your projects.</p>
        </div>
        <Link className="btn btn--primary" to="/projects">
          New issue
        </Link>
      </header>

      <div className="stats">
        <div className="stat">
          <span className="stat__icon" aria-hidden="true">
            📊
          </span>
          <span className="stat__value">{data.total}</span>
          <span className="stat__label">Issues</span>
        </div>
        <div className="stat">
          <span className="stat__icon" aria-hidden="true">
            🔓
          </span>
          <span className="stat__value">{data.statusCounts.open || 0}</span>
          <span className="stat__label">Open</span>
        </div>
        <div className="stat">
          <span className="stat__icon" aria-hidden="true">
            ⏳
          </span>
          <span className="stat__value">{data.statusCounts.in_progress || 0}</span>
          <span className="stat__label">In progress</span>
        </div>
        <div className="stat">
          <span className="stat__icon" aria-hidden="true">
            📁
          </span>
          <span className="stat__value">{data.projectCount}</span>
          <span className="stat__label">Projects</span>
        </div>
      </div>

      <div className="grid grid--2">
        <CountBars
          title="By status"
          order={STATUS_ORDER}
          counts={data.statusCounts}
          labelFor={statusLabel}
          classNameFor={(key) => `bars__label--status-${key}`}
        />
        <CountBars
          title="By priority"
          order={PRIORITY_ORDER}
          counts={data.priorityCounts}
          labelFor={priorityLabel}
          classNameFor={(key) => `bars__label--priority-${key}`}
        />
      </div>

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">Projects</h2>
          <Link className="card__action" to="/projects">
            View all →
          </Link>
        </div>
        {data.projects.length === 0 ? (
          <EmptyState
            title="No projects yet"
            hint="Create your first project from the Projects page to start tracking issues."
          />
        ) : (
          <ul className="list">
            {data.projects.map((project) => (
              <li key={project._id} className="list__row">
                <Link to={`/projects/${project._id}`} className="list__main">
                  <span className="list__heading">
                    <span className="key">{project.key}</span>
                    <span className="list__title">{project.name}</span>
                  </span>
                </Link>
                <span className="muted">
                  {project.issueCount} total · {project.openIssueCount} open
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">Recently updated</h2>
        </div>
        {data.recentIssues.length === 0 ? (
          <EmptyState title="No issues yet" hint="Issues you touch will show up here." />
        ) : (
          <ul className="list">
            {data.recentIssues.map((issue) => (
              <li key={issue._id} className="list__row">
                <Link to={`/issues/${issue._id}`} className="list__main">
                  <span className="list__heading">
                    <span className="key">{issue.key || issue.project.key}</span>
                    <span className="list__title">{issue.title}</span>
                  </span>
                </Link>
                <span className="list__tags">
                  <StatusBadge status={issue.status} />
                  <PriorityBadge priority={issue.priority} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

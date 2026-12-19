import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { get, post, ApiError } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Spinner from '../components/Spinner.jsx';
import Modal from '../components/Modal.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { StatusBadge, PriorityBadge, statusLabel, priorityLabel } from '../components/badges.jsx';

const STATUSES = ['open', 'in_progress', 'review', 'resolved', 'closed'];
const PRIORITIES = ['critical', 'high', 'medium', 'low'];

const STATUS_ICONS = {
  open: '🔓',
  in_progress: '⏳',
  review: '👀',
  resolved: '✅',
  closed: '📭',
};

const EMPTY_FILTERS = { status: '', priority: '', q: '', sort: 'newest', page: 1 };

export default function ProjectDetail() {
  const { projectId } = useParams();
  const { user } = useAuth();

  const [project, setProject] = useState(null);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [issues, setIssues] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [listError, setListError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [members, setMembers] = useState([]);

  const loadProject = useCallback(async () => {
    try {
      const data = await get(`/api/projects/${projectId}`);
      setProject(data.project);
      setMembers(data.project.members || []);
    } catch (err) {
      setError(err.message);
    }
  }, [projectId]);

  const loadIssues = useCallback(async () => {
    setListError('');
    try {
      const data = await get(`/api/issues`, {
        project: projectId,
        status: filters.status,
        priority: filters.priority,
        q: filters.q,
        sort: filters.sort,
        page: filters.page,
        limit: 10,
      });
      setIssues(data.issues);
      setPagination(data.pagination);
    } catch (err) {
      setListError(err.message);
      setIssues([]);
    }
  }, [projectId, filters]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  function setFilter(patch) {
    // Any change to the filters resets to page 1 — otherwise a narrowed
    // search could land on an empty page 3 and look like "no results".
    setFilters((current) => ({ ...current, page: 1, ...patch }));
  }

  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    );
  }

  if (!project) return <Spinner label="Loading project…" />;

  const isOwner = project.owner.id === user.id;

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <p className="crumbs">
            <Link to="/projects">Projects</Link> / <span className="key">{project.key}</span>
          </p>
          <h1>{project.name}</h1>
          <p className="muted">{project.description || 'No description.'}</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setShowCreate(true)}>
          New issue
        </button>
      </header>

      <div className="stats stats--compact">
        <div className="stat">
          <span className="stat__icon" aria-hidden="true">
            📊
          </span>
          <span className="stat__value">{project.issueCount}</span>
          <span className="stat__label">Issues</span>
        </div>
        {STATUSES.map(
          (status) =>
            project.statusCounts[status] > 0 && (
              <div key={status} className="stat">
                <span className="stat__icon" aria-hidden="true">
                  {STATUS_ICONS[status]}
                </span>
                <span className="stat__value">{project.statusCounts[status]}</span>
                <span className="stat__label">
                  {statusLabel(status)}
                </span>
              </div>
            )
        )}
      </div>

      <section className="card">
        <div className="filters">
          <input
            type="search"
            className="filters__search"
            placeholder="Search title and description…"
            value={filters.q}
            onChange={(e) => setFilter({ q: e.target.value })}
            aria-label="Search issues"
          />

          <select
            value={filters.status}
            onChange={(e) => setFilter({ status: e.target.value })}
            aria-label="Filter by status"
          >
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>

          <select
            value={filters.priority}
            onChange={(e) => setFilter({ priority: e.target.value })}
            aria-label="Filter by priority"
          >
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {priorityLabel(p)}
              </option>
            ))}
          </select>

          <select
            value={filters.sort}
            onChange={(e) => setFilter({ sort: e.target.value })}
            aria-label="Sort issues"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="updated">Recently updated</option>
            <option value="priority">Highest priority</option>
          </select>
        </div>

        {listError && (
          <p className="alert alert--error" role="alert">
            {listError}
          </p>
        )}

        {!issues ? (
          <Spinner label="Loading issues…" />
        ) : issues.length === 0 ? (
          <EmptyState
            title="No issues match"
            hint={
              filters.q || filters.status || filters.priority
                ? 'Try clearing the filters.'
                : 'File the first issue for this project.'
            }
          />
        ) : (
          <ul className="list list--issues">
            {issues.map((issue) => (
              <li key={issue._id} className="list__row">
                <Link to={`/issues/${issue._id}`} className="list__main">
                  <span className="list__heading">
                    <span className="key">{issue.key}</span>
                    <span className="list__title">{issue.title}</span>
                  </span>
                  <span className="muted small">
                    {issue.assignee ? `Assigned to ${issue.assignee.name}` : 'Unassigned'}
                    {issue.labels?.length > 0 && ` · ${issue.labels.join(', ')}`}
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

        {pagination && pagination.total > 0 && (
          <div className="pager">
            <button
              type="button"
              className="btn btn--ghost"
              disabled={!pagination.hasPrev}
              onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
            >
              ← Previous
            </button>
            <span className="muted">
              Page {pagination.page} of {pagination.pages} · {pagination.total} issues
            </span>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={!pagination.hasNext}
              onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
            >
              Next →
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="card__title">Members ({members.length})</h2>
        <ul className="list">
          {members.map((member) => (
            <li key={member.id} className="list__row">
              <span className="list__main">
                <span>{member.name}</span>
                <span className="muted small">{member.email}</span>
              </span>
              {member.id === project.owner.id && <span className="pill">Owner</span>}
            </li>
          ))}
        </ul>
      </section>

      {showCreate && (
        <CreateIssueModal
          projectId={projectId}
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            loadIssues();
            loadProject();
          }}
        />
      )}
    </div>
  );
}

function CreateIssueModal({ projectId, onClose, onCreated }) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'medium',
    labels: '',
  });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  function update(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function onSubmit(event) {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setBusy(true);

    try {
      await post('/api/issues', {
        project: projectId,
        title: form.title.trim(),
        description: form.description.trim(),
        priority: form.priority,
        labels: form.labels
          .split(',')
          .map((label) => label.trim())
          .filter(Boolean),
      });
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors({
          title: err.fieldError('title'),
          description: err.fieldError('description'),
          priority: err.fieldError('priority'),
        });
      } else {
        setError('Could not create the issue.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="New issue" onClose={onClose}>
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      <form onSubmit={onSubmit} noValidate>
        <label className="field">
          <span>Title</span>
          <input
            type="text"
            name="title"
            value={form.title}
            onChange={update}
            placeholder="Gateway times out under load"
            required
          />
          {fieldErrors.title && <em className="field__error">{fieldErrors.title}</em>}
        </label>

        <label className="field">
          <span>Description</span>
          <textarea
            name="description"
            value={form.description}
            onChange={update}
            rows={5}
            placeholder="What happens, what did you expect, and how can it be reproduced?"
            required
          />
          {fieldErrors.description && <em className="field__error">{fieldErrors.description}</em>}
        </label>

        <div className="field-row">
          <label className="field">
            <span>Priority</span>
            <select name="priority" value={form.priority} onChange={update}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {priorityLabel(p)}
                </option>
              ))}
            </select>
            {fieldErrors.priority && <em className="field__error">{fieldErrors.priority}</em>}
          </label>

          <label className="field">
            <span>Labels</span>
            <input
              type="text"
              name="labels"
              value={form.labels}
              onChange={update}
              placeholder="backend, perf"
            />
            <em className="field__hint">Comma separated</em>
          </label>
        </div>

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? 'Creating…' : 'Create issue'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

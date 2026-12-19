import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { get, post, del, ApiError } from '../api.js';
import Spinner from '../components/Spinner.jsx';
import Modal from '../components/Modal.jsx';
import EmptyState from '../components/EmptyState.jsx';

export default function Projects() {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', key: '', description: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const data = await get('/api/projects');
      setProjects(data.projects);
    } catch (err) {
      setError(err.message);
    }
  }

  // Runs once on mount; `load` is also reused after a create or delete.
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() {
    setForm({ name: '', key: '', description: '' });
    setFieldErrors({});
    setFormError('');
    setShowCreate(true);
  }

  function update(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function onCreate(event) {
    event.preventDefault();
    setFormError('');
    setFieldErrors({});
    setBusy(true);

    try {
      await post('/api/projects', {
        name: form.name.trim(),
        key: form.key.trim().toUpperCase(),
        description: form.description.trim(),
      });
      setShowCreate(false);
      await load();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        setFieldErrors({
          name: err.fieldError('name'),
          key: err.fieldError('key'),
          description: err.fieldError('description'),
        });
      } else {
        setFormError('Could not create the project.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(project) {
    const confirmed = window.confirm(
      `Delete "${project.name}"? Its issues will be removed too. This cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await del(`/api/projects/${project._id}`);
      setProjects((current) => current.filter((p) => p._id !== project._id));
    } catch (err) {
      setError(err.message);
    }
  }

  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    );
  }

  if (!projects) return <Spinner label="Loading projects…" />;

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <h1>Projects</h1>
          <p className="muted">A project groups the issues your team is working on.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={openCreate}>
          New project
        </button>
      </header>

      {projects.length === 0 ? (
        <EmptyState
          title="You have no projects yet"
          hint="Create one to start filing issues."
          action={
            <button type="button" className="btn btn--primary" onClick={openCreate}>
              Create project
            </button>
          }
        />
      ) : (
        <div className="grid grid--cards">
          {projects.map((project) => (
            <article key={project._id} className="card card--project">
              <div className="card--project__head">
                <span className="key">{project.key}</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onDelete(project)}
                  aria-label={`Delete ${project.name}`}
                  title="Delete project"
                >
                  🗑
                </button>
              </div>
              <h2>
                <Link to={`/projects/${project._id}`}>{project.name}</Link>
              </h2>
              <p className="muted clamp">{project.description || 'No description.'}</p>
              <p className="card--project__meta">
                {project.issueCount} issues · {project.openIssueCount} open
              </p>
            </article>
          ))}
        </div>
      )}

      {showCreate && (
        <Modal title="New project" onClose={() => setShowCreate(false)}>
          {formError && (
            <p className="alert alert--error" role="alert">
              {formError}
            </p>
          )}
          <form onSubmit={onCreate} noValidate>
            <label className="field">
              <span>Name</span>
              <input
                type="text"
                name="name"
                value={form.name}
                onChange={update}
                placeholder="Payments"
                required
              />
              {fieldErrors.name && <em className="field__error">{fieldErrors.name}</em>}
            </label>

            <label className="field">
              <span>Key</span>
              <input
                type="text"
                name="key"
                value={form.key}
                onChange={update}
                placeholder="PAY"
                maxLength={10}
                required
              />
              <em className="field__hint">2-10 letters and numbers, used as the issue prefix</em>
              {fieldErrors.key && <em className="field__error">{fieldErrors.key}</em>}
            </label>

            <label className="field">
              <span>Description</span>
              <textarea
                name="description"
                value={form.description}
                onChange={update}
                rows={3}
                placeholder="What does this project cover?"
              />
              {fieldErrors.description && (
                <em className="field__error">{fieldErrors.description}</em>
              )}
            </label>

            <div className="modal__actions">
              <button type="button" className="btn btn--ghost" onClick={() => setShowCreate(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? 'Creating…' : 'Create project'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

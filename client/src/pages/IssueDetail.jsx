import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { get, post, patch, del, ApiError } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import Spinner from '../components/Spinner.jsx';
import Modal from '../components/Modal.jsx';
import { StatusBadge, PriorityBadge, statusLabel, priorityLabel } from '../components/badges.jsx';

const STATUSES = ['open', 'in_progress', 'review', 'resolved', 'closed'];
const PRIORITIES = ['critical', 'high', 'medium', 'low'];

function formatDate(value) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function IssueDetail() {
  const { issueId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [issue, setIssue] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState('');
  const [busy, setBusy] = useState(false);

  // Set when the user picks a terminal status. The note is collected in a
  // modal because the API refuses a resolved/closed issue without one, and
  // silently reverting the select would lose the user's choice with no
  // explanation of why.
  const [resolutionFor, setResolutionFor] = useState(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolutionError, setResolutionError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await get(`/api/issues/${issueId}`);
      setIssue(data.issue);
    } catch (err) {
      setError(err.message);
    }
  }, [issueId]);

  useEffect(() => {
    load();
  }, [load]);

  /**
   * Applies a partial update. Moving to a terminal status without a
   * resolution note is rejected by the API with a 422, which is surfaced
   * here rather than silently reverted in the UI.
   */
  async function update(fields) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const data = await patch(`/api/issues/${issueId}`, fields);
      setIssue(data.issue);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the issue.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    setBusy(true);
    try {
      await del(`/api/issues/${issueId}`);
      navigate(`/projects/${issue.project.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the issue.');
      setConfirmingDelete(false);
    } finally {
      setBusy(false);
    }
  }

  /** Submits the terminal status once the modal has collected a note. */
  async function confirmResolution(event) {
    event.preventDefault();
    const note = resolutionNote.trim();
    if (!note) {
      setResolutionError('A resolution note is required to resolve or close an issue.');
      return;
    }
    const saved = await update({ status: resolutionFor, resolution: note });
    if (saved) setResolutionFor(null);
  }

  async function onComment(event) {
    event.preventDefault();
    setCommentError('');

    if (!comment.trim()) {
      setCommentError('A comment cannot be empty.');
      return;
    }

    setBusy(true);
    try {
      await post(`/api/issues/${issueId}/comments`, { body: comment.trim() });
      setComment('');
      await load();
    } catch (err) {
      setCommentError(err instanceof ApiError ? err.message : 'Could not post the comment.');
    } finally {
      setBusy(false);
    }
  }

  async function onDeleteComment(commentId) {
    try {
      await del(`/api/issues/${issueId}/comments/${commentId}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the comment.');
    }
  }

  if (error && !issue) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    );
  }

  if (!issue) return <Spinner label="Loading issue…" />;

  const canDelete =
    issue.reporter.id === user.id || user.role === 'admin';

  return (
    <div className="page">
      <p className="crumbs">
        <Link to={`/projects/${issue.project.id}`}>
          <span className="key">{issue.project.key}</span> {issue.project.name}
        </Link>{' '}
        / <span className="key">{issue.key || issue.id || issue._id}</span>
      </p>

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert alert--ok" role="status">
          {notice}
        </p>
      )}

      <header className="page__head">
        <div>
          <h1>{issue.title}</h1>
          <p className="muted small">
            Reported by {issue.reporter.name} · {formatDate(issue.createdAt)}
            {issue.updatedAt !== issue.createdAt && ` · edited ${formatDate(issue.updatedAt)}`}
          </p>
        </div>
        <div className="list__tags">
          <StatusBadge status={issue.status} />
          <PriorityBadge priority={issue.priority} />
        </div>
      </header>

      <div className="grid grid--2">
        <section className="card">
          <h2 className="card__title">Description</h2>
          <p className="prose">{issue.description}</p>

          {issue.labels?.length > 0 && (
            <p className="labels">
              {issue.labels.map((label) => (
                <span key={label} className="chip">
                  {label}
                </span>
              ))}
            </p>
          )}
        </section>

        <section className="card">
          <h2 className="card__title">Properties</h2>

          <label className="field">
            <span>Status</span>
            <select
              value={issue.status}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value;
                // A terminal status needs a note explaining the outcome, so
                // collect it before anything is sent to the API.
                if (next === 'resolved' || next === 'closed') {
                  setResolutionNote(issue.resolution || '');
                  setResolutionError('');
                  setResolutionFor(next);
                } else {
                  update({ status: next });
                }
              }}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Priority</span>
            <select
              value={issue.priority}
              disabled={busy}
              onChange={(e) => update({ priority: e.target.value })}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {priorityLabel(p)}
                </option>
              ))}
            </select>
          </label>

          <dl className="meta">
            <dt>Assignee</dt>
            <dd>{issue.assignee ? issue.assignee.name : 'Unassigned'}</dd>
            <dt>Reporter</dt>
            <dd>{issue.reporter.name}</dd>
          </dl>

          {issue.resolution && (
            <div className="resolution">
              <h3>Resolution</h3>
              <p>{issue.resolution}</p>
            </div>
          )}

          {canDelete && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => setConfirmingDelete(true)}
              disabled={busy}
            >
              Delete issue
            </button>
          )}
        </section>
      </div>

      <section className="card">
        <h2 className="card__title">Comments ({issue.comments.length})</h2>

        {issue.comments.length === 0 ? (
          <p className="muted">No comments yet.</p>
        ) : (
          <ul className="comments">
            {issue.comments.map((item) => (
              <li key={item.id || item._id} className="comment">
                <div className="comment__head">
                  <strong>{item.author.name}</strong>
                  <span className="muted small">{formatDate(item.createdAt)}</span>
                  {(item.author.id === user.id || user.role === 'admin') && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onDeleteComment(item.id || item._id)}
                      aria-label="Delete comment"
                    >
                      🗑
                    </button>
                  )}
                </div>
                <p className="prose">{item.body}</p>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={onComment} className="comment-form" noValidate>
          <label className="field">
            <span>Add a comment</span>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              placeholder="Share reproduction steps, context, or a workaround…"
            />
            {commentError && <em className="field__error">{commentError}</em>}
          </label>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? 'Posting…' : 'Post comment'}
          </button>
        </form>
      </section>

      {resolutionFor && (
        <Modal
          title={`Mark as ${statusLabel(resolutionFor)}`}
          onClose={() => setResolutionFor(null)}
        >
          <form onSubmit={confirmResolution} noValidate>
            <p className="muted">
              A note explaining the outcome is required before an issue can be{' '}
              {resolutionFor === 'resolved' ? 'resolved' : 'closed'}.
            </p>
            <label className="field">
              <span>Resolution note</span>
              <textarea
                value={resolutionNote}
                onChange={(e) => {
                  setResolutionNote(e.target.value);
                  setResolutionError('');
                }}
                rows={4}
                placeholder="What fixed it, or why will it not be fixed?"
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
              />
              {resolutionError && <em className="field__error">{resolutionError}</em>}
            </label>
            <div className="modal__actions">
              <button type="button" className="btn" onClick={() => setResolutionFor(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? 'Saving…' : `Save & ${statusLabel(resolutionFor)}`}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmingDelete && (
        <Modal title="Delete issue?" onClose={() => setConfirmingDelete(false)}>
          <p className="prose">
            Delete <span className="key">{issue.key}</span> and its comments? This cannot be undone.
          </p>
          <div className="modal__actions">
            <button type="button" className="btn" onClick={() => setConfirmingDelete(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={confirmDelete}
              disabled={busy}
            >
              {busy ? 'Deleting…' : 'Delete issue'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

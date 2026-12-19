import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useAuth } from '../AuthContext.jsx';
import { ApiError } from '../api.js';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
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

    // Client-side check so the user is not told off by the server for
    // something we already know locally.
    if (form.password !== form.confirm) {
      setFieldErrors({ confirm: 'Passwords do not match' });
      return;
    }

    setBusy(true);
    try {
      await register(form.name.trim(), form.email.trim(), form.password);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors({
          name: err.fieldError('name'),
          email: err.fieldError('email'),
          password: err.fieldError('password'),
        });
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth__card">
        <h1 className="auth__brand">IssueFlow</h1>
        <p className="auth__subtitle">Create your workspace account</p>

        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}

        <form onSubmit={onSubmit} noValidate>
          <label className="field">
            <span>Name</span>
            <input
              type="text"
              name="name"
              value={form.name}
              onChange={update}
              autoComplete="name"
              required
            />
            {fieldErrors.name && <em className="field__error">{fieldErrors.name}</em>}
          </label>

          <label className="field">
            <span>Email</span>
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={update}
              autoComplete="email"
              required
            />
            {fieldErrors.email && <em className="field__error">{fieldErrors.email}</em>}
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              name="password"
              value={form.password}
              onChange={update}
              autoComplete="new-password"
              required
            />
            <em className="field__hint">At least 8 characters, with a letter and a number</em>
            {fieldErrors.password && <em className="field__error">{fieldErrors.password}</em>}
          </label>

          <label className="field">
            <span>Confirm password</span>
            <input
              type="password"
              name="confirm"
              value={form.confirm}
              onChange={update}
              autoComplete="new-password"
              required
            />
            {fieldErrors.confirm && <em className="field__error">{fieldErrors.confirm}</em>}
          </label>

          <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
            {busy ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="auth__alt">
          Already registered? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}

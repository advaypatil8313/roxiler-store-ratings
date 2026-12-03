import { Link, useLocation } from 'react-router';
import { useAuth } from '../auth/context.js';
import { loginSchema } from '../auth/validation.js';
import { Button } from '../components/Button.jsx';
import { Notice } from '../components/Feedback.jsx';
import { PasswordField, TextField } from '../components/Fields.jsx';
import { useAsyncForm } from '../hooks/useAsyncForm.js';
import { AuthCard } from '../layouts/AuthLayout.jsx';

export function LoginPage() {
  const { session, login } = useAuth();
  const { state } = useLocation();
  const form = useAsyncForm(loginSchema, login);

  return (
    <AuthCard
      title="Sign in"
      footer={<Link to="/register">Create an account</Link>}
    >
      <Notice>
        {session.notice ||
          (state?.registeredEmail && 'Account created. Sign in to continue.')}
      </Notice>
      <Notice error>{form.error}</Notice>
      <form
        className="form"
        noValidate
        onSubmit={form.onSubmit}
        onChange={form.onChange}
      >
        <TextField
          name="email"
          label="Email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state?.registeredEmail ?? ''}
          error={form.fields.email}
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="current-password"
          required
          error={form.fields.password}
        />
        <Button
          type="submit"
          variant="primary"
          disabled={form.busy}
          aria-busy={form.busy}
        >
          {form.busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthCard>
  );
}

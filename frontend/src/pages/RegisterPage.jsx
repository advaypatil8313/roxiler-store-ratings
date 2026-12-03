import { Link, useNavigate } from 'react-router';
import { useAuth } from '../auth/context.js';
import {
  passwordRequirements,
  registrationSchema,
} from '../auth/validation.js';
import { Button } from '../components/Button.jsx';
import { Notice } from '../components/Feedback.jsx';
import { PasswordField, TextField } from '../components/Fields.jsx';
import { useAsyncForm } from '../hooks/useAsyncForm.js';
import { AuthCard } from '../layouts/AuthLayout.jsx';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const form = useAsyncForm(registrationSchema, async (values) => {
    await register(values);
    navigate('/login', {
      replace: true,
      state: { registeredEmail: values.email },
    });
  });

  return (
    <AuthCard
      title="Create an account"
      footer={<Link to="/login">Back to sign in</Link>}
    >
      <Notice error>{form.error}</Notice>
      <form
        className="form"
        noValidate
        onSubmit={form.onSubmit}
        onChange={form.onChange}
      >
        <TextField
          name="name"
          label="Full name"
          autoComplete="name"
          required
          error={form.fields.name}
        />
        <TextField
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          error={form.fields.email}
        />
        <TextField
          name="address"
          label="Address"
          autoComplete="street-address"
          multiline
          rows={2}
          required
          error={form.fields.address}
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="new-password"
          required
          hint={passwordRequirements}
          error={form.fields.password}
        />
        <Button
          type="submit"
          variant="primary"
          disabled={form.busy}
          aria-busy={form.busy}
        >
          {form.busy ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthCard>
  );
}

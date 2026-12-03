import { Link } from 'react-router';
import { useAuth } from '../auth/context.js';
import { workspaceFor } from '../auth/roles.js';
import {
  changePasswordSchema,
  passwordRequirements,
} from '../auth/validation.js';
import { Button } from '../components/Button.jsx';
import { Notice } from '../components/Feedback.jsx';
import { PasswordField } from '../components/Fields.jsx';
import { useAsyncForm } from '../hooks/useAsyncForm.js';

export function PasswordPage() {
  const { session, updatePassword } = useAuth();
  const form = useAsyncForm(
    changePasswordSchema,
    ({ currentPassword, newPassword }) =>
      updatePassword({ currentPassword, newPassword }),
  );

  return (
    <section className="settings-panel" aria-label="Password settings">
      <Notice error>{form.error}</Notice>
      <form
        className="form"
        noValidate
        onSubmit={form.onSubmit}
        onChange={form.onChange}
      >
        <PasswordField
          name="currentPassword"
          label="Current password"
          autoComplete="current-password"
          required
          error={form.fields.currentPassword}
        />
        <PasswordField
          name="newPassword"
          label="New password"
          autoComplete="new-password"
          required
          hint={passwordRequirements}
          error={form.fields.newPassword}
        />
        <PasswordField
          name="confirmPassword"
          label="Confirm new password"
          autoComplete="new-password"
          required
          error={form.fields.confirmPassword}
        />
        <div className="form-actions">
          <Button
            type="submit"
            variant="primary"
            disabled={form.busy}
            aria-busy={form.busy}
          >
            {form.busy ? 'Saving…' : 'Save password'}
          </Button>
          <Link
            to={workspaceFor(session.user.role).path}
            className="button button-secondary"
          >
            Cancel
          </Link>
        </div>
      </form>
    </section>
  );
}

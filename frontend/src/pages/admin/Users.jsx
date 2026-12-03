import { useState } from 'react';
import { z } from 'zod';
import { useAuth } from '../../auth/context.js';
import { roleLabels } from '../../auth/roles.js';
import {
  passwordRequirements,
  registrationSchema,
} from '../../auth/validation.js';
import { Button } from '../../components/Button.jsx';
import { DataTable, SortableHeader } from '../../components/DataTable.jsx';
import { Dialog } from '../../components/Dialog.jsx';
import {
  DirectoryFilters,
  DirectoryResults,
} from '../../components/Directory.jsx';
import {
  ErrorState,
  LoadingState,
  Notice,
} from '../../components/Feedback.jsx';
import { FilterSelect, PasswordField } from '../../components/Fields.jsx';
import { RatingDisplay } from '../../components/Rating.jsx';
import { useAsyncForm } from '../../hooks/useAsyncForm.js';
import { useDirectory } from '../../hooks/useDirectory.js';
import { useRemote } from '../../hooks/useRemote.js';
import { ProfileFields } from './ProfileFields.jsx';

const roleOptions = Object.entries(roleLabels).map(([value, label]) => ({
  value,
  label,
}));
const userSchema = registrationSchema.extend({
  role: z.enum(['ADMIN', 'USER', 'STORE_OWNER']),
});
const columns = [
  { key: 'name', label: 'Name', maxLength: 120 },
  { key: 'email', label: 'Email', maxLength: 254 },
  { key: 'address', label: 'Address', maxLength: 400 },
  {
    key: 'role',
    label: 'Role',
    options: [{ value: '', label: 'All roles' }, ...roleOptions],
  },
];

function CreateUser({ onClose, onCreated }) {
  const { api } = useAuth();
  const form = useAsyncForm(userSchema, async (body) => {
    const { user } = await api('/api/admin/users', { method: 'POST', body });
    onCreated(user);
  });
  return (
    <Dialog title="Create user" busy={form.busy} onClose={onClose}>
      <Notice error>{form.error}</Notice>
      <form
        className="form"
        noValidate
        onSubmit={form.onSubmit}
        onChange={form.onChange}
      >
        <ProfileFields errors={form.fields} />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="new-password"
          required
          hint={passwordRequirements}
          error={form.fields.password}
        />
        <FilterSelect
          name="role"
          label="Role"
          defaultValue="USER"
          options={roleOptions}
          required
          error={form.fields.role}
        />
        <div className="form-actions">
          <Button type="submit" variant="primary" disabled={form.busy}>
            {form.busy ? 'Creating user…' : 'Create user'}
          </Button>
          <Button onClick={onClose} disabled={form.busy}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function UserDetails({ id, onClose }) {
  const detail = useRemote(`/api/admin/users/${id}`);
  const user = detail.data?.user;
  return (
    <Dialog title="User details" onClose={onClose}>
      {detail.error ? (
        <ErrorState message={detail.error} onRetry={detail.refresh} />
      ) : !user ? (
        <LoadingState>Loading user details…</LoadingState>
      ) : (
        <>
          <dl className="detail-list">
            <dt>Name</dt>
            <dd>{user.name}</dd>
            <dt>Email</dt>
            <dd>{user.email}</dd>
            <dt>Address</dt>
            <dd>{user.address}</dd>
            <dt>Role</dt>
            <dd>{roleLabels[user.role]}</dd>
          </dl>
          {user.role === 'STORE_OWNER' && (
            <section
              className="detail-section"
              aria-labelledby="assigned-store"
            >
              <h3 id="assigned-store">Assigned store</h3>
              {user.store ? (
                <dl className="detail-list">
                  <dt>Name</dt>
                  <dd>{user.store.name}</dd>
                  <dt>Email</dt>
                  <dd>{user.store.email}</dd>
                  <dt>Address</dt>
                  <dd>{user.store.address}</dd>
                  <dt>Average rating</dt>
                  <dd>
                    <RatingDisplay value={user.store.averageRating} />
                  </dd>
                </dl>
              ) : (
                <p className="muted">No store assigned.</p>
              )}
            </section>
          )}
        </>
      )}
    </Dialog>
  );
}

export function AdminUsers() {
  const directory = useDirectory('/api/admin/users');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');

  return (
    <div className="page-stack">
      <div className="page-tools">
        <Button
          variant="primary"
          onClick={() => {
            setNotice('');
            setCreating(true);
          }}
        >
          Create user
        </Button>
      </div>
      <Notice>{notice}</Notice>
      <DirectoryFilters
        directory={directory}
        fields={columns}
        label="User filters"
      />
      <DirectoryResults
        directory={directory}
        collection="users"
        empty="No matching users"
      >
        {(users) => (
          <DataTable caption="Users">
            <thead>
              <tr>
                {columns.map(({ key, label }) => (
                  <SortableHeader key={key} field={key} {...directory.sorting}>
                    {label}
                  </SortableHeader>
                ))}
                <th scope="col" className="table-actions">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <th scope="row">{user.name}</th>
                  <td>{user.email}</td>
                  <td>{user.address}</td>
                  <td>{roleLabels[user.role]}</td>
                  <td className="table-actions">
                    <Button
                      onClick={() => setSelected(user.id)}
                      aria-label={`View details for ${user.email}`}
                    >
                      View details
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </DirectoryResults>
      {creating && (
        <CreateUser
          onClose={() => setCreating(false)}
          onCreated={(user) => {
            setCreating(false);
            setNotice(`Created ${user.email}.`);
            directory.refresh();
          }}
        />
      )}
      {selected && (
        <UserDetails id={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

import { useId, useRef, useState } from 'react';
import { useAuth } from '../../auth/context.js';
import { registrationSchema } from '../../auth/validation.js';
import { Button } from '../../components/Button.jsx';
import { DataTable, SortableHeader } from '../../components/DataTable.jsx';
import { Dialog } from '../../components/Dialog.jsx';
import {
  DirectoryFilters,
  DirectoryResults,
} from '../../components/Directory.jsx';
import { Notice } from '../../components/Feedback.jsx';
import { RatingDisplay } from '../../components/Rating.jsx';
import { useAsyncForm } from '../../hooks/useAsyncForm.js';
import { useDirectory } from '../../hooks/useDirectory.js';
import { OwnerPicker } from './OwnerPicker.jsx';
import { ProfileFields } from './ProfileFields.jsx';

const storeSchema = registrationSchema.omit({ password: true });
const filters = [
  { key: 'name', label: 'Name', maxLength: 120 },
  { key: 'email', label: 'Email', maxLength: 254 },
  { key: 'address', label: 'Address', maxLength: 400 },
];
const columns = [...filters, { key: 'averageRating', label: 'Overall rating' }];

function CreateStore({ onClose, onCreated }) {
  const { api } = useAuth();
  const formId = useId();
  const pickerId = useId();
  const [owner, setOwner] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const form = useAsyncForm(storeSchema, async (body) => {
    const { store } = await api('/api/admin/stores', {
      method: 'POST',
      body: { ...body, ownerId: owner?.id ?? null },
    });
    onCreated(store);
  });
  return (
    <Dialog title="Create store" busy={form.busy} onClose={onClose}>
      <Notice error>{form.error}</Notice>
      <form
        id={formId}
        className="form"
        noValidate
        onSubmit={form.onSubmit}
        onChange={form.onChange}
      >
        <ProfileFields errors={form.fields} store />
      </form>
      <div className="owner-disclosure">
        <Button
          aria-expanded={expanded}
          aria-controls={pickerId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? 'Hide owner picker'
            : owner
              ? 'Change selected owner'
              : 'Choose an owner (optional)'}
        </Button>
        {!expanded && owner && (
          <p className="muted">Selected owner {owner.name}</p>
        )}
        <div id={pickerId}>
          {expanded && <OwnerPicker selected={owner} onSelect={setOwner} />}
        </div>
      </div>
      <div className="form-actions">
        <Button
          form={formId}
          type="submit"
          variant="primary"
          disabled={form.busy}
        >
          {form.busy ? 'Creating store…' : 'Create store'}
        </Button>
        <Button onClick={onClose} disabled={form.busy}>
          Cancel
        </Button>
      </div>
    </Dialog>
  );
}

function ManageOwner({ store, onClose, onSaved }) {
  const { api } = useAuth();
  const [owner, setOwner] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function save(ownerId) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const { store: updated } = await api(
        `/api/admin/stores/${store.id}/owner`,
        {
          method: 'PATCH',
          body: { ownerId },
        },
      );
      onSaved(updated);
    } catch (failure) {
      setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog title="Manage owner" busy={busy} onClose={onClose}>
      <p className="dialog-context">{store.name}</p>
      <Notice error>{error}</Notice>
      <OwnerPicker selected={owner} onSelect={setOwner} storeId={store.id} />
      <div className="form-actions">
        <Button
          variant="primary"
          disabled={busy || !owner}
          onClick={() => save(owner.id)}
        >
          {busy ? 'Saving…' : 'Save owner'}
        </Button>
        <Button disabled={busy} onClick={() => save(null)}>
          Remove owner
        </Button>
        <Button variant="quiet" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Dialog>
  );
}

export function AdminStores() {
  const directory = useDirectory('/api/admin/stores');
  const [creating, setCreating] = useState(false);
  const [managed, setManaged] = useState(null);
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
          Create store
        </Button>
      </div>
      <Notice>{notice}</Notice>
      <DirectoryFilters
        directory={directory}
        fields={filters}
        label="Store filters"
      />
      <DirectoryResults
        directory={directory}
        collection="stores"
        empty="No matching stores"
      >
        {(stores) => (
          <DataTable caption="Stores">
            <thead>
              <tr>
                {columns.map(({ key, label }) => (
                  <SortableHeader key={key} field={key} {...directory.sorting}>
                    {label}
                  </SortableHeader>
                ))}
                <th scope="col">Ratings</th>
                <th scope="col" className="table-actions">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {stores.map((store) => (
                <tr key={store.id}>
                  <th scope="row">{store.name}</th>
                  <td>{store.email}</td>
                  <td>{store.address}</td>
                  <td>
                    <RatingDisplay value={store.averageRating} />
                  </td>
                  <td>{store.ratingCount.toLocaleString()}</td>
                  <td className="table-actions">
                    <Button
                      aria-label={`Manage owner for ${store.name}`}
                      onClick={() => {
                        setNotice('');
                        setManaged(store);
                      }}
                    >
                      Manage owner
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </DirectoryResults>
      {creating && (
        <CreateStore
          onClose={() => setCreating(false)}
          onCreated={(store) => {
            setCreating(false);
            setNotice(`Created ${store.name}.`);
            directory.refresh();
          }}
        />
      )}
      {managed && (
        <ManageOwner
          store={managed}
          onClose={() => setManaged(null)}
          onSaved={(store) => {
            setManaged(null);
            setNotice(
              store.ownerId
                ? `Owner saved for ${store.name}.`
                : `${store.name} is unassigned.`,
            );
            directory.refresh();
          }}
        />
      )}
    </div>
  );
}

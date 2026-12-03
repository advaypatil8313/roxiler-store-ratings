import { useState } from 'react';
import { z } from 'zod';
import { useAuth } from '../auth/context.js';
import { Button } from '../components/Button.jsx';
import { DataTable, SortableHeader } from '../components/DataTable.jsx';
import { Dialog } from '../components/Dialog.jsx';
import {
  DirectoryFilters,
  DirectoryResults,
} from '../components/Directory.jsx';
import { Notice } from '../components/Feedback.jsx';
import { RatingDisplay, RatingInput } from '../components/Rating.jsx';
import { useAsyncForm } from '../hooks/useAsyncForm.js';
import { useDirectory } from '../hooks/useDirectory.js';

const filters = [
  { key: 'name', label: 'Store name', maxLength: 120 },
  { key: 'address', label: 'Address', maxLength: 400 },
];
const ratingSchema = z.strictObject({
  score: z.enum(['1', '2', '3', '4', '5']).transform(Number),
});

function RatingDialog({ store, onClose, onSaved }) {
  const { api } = useAuth();
  const [score, setScore] = useState(store.submittedRating);
  const form = useAsyncForm(ratingSchema, async (body) => {
    await api(`/api/user/stores/${store.id}/rating`, { method: 'PUT', body });
    onSaved();
  });
  return (
    <Dialog
      title={store.submittedRating === null ? 'Rate store' : 'Edit rating'}
      busy={form.busy}
      onClose={onClose}
    >
      <p className="dialog-context">{store.name}</p>
      <Notice error>{form.error || form.fields.score}</Notice>
      <form className="form" onSubmit={form.onSubmit} onChange={form.onChange}>
        <RatingInput
          value={score}
          onChange={setScore}
          name="score"
          disabled={form.busy}
        />
        <div className="form-actions">
          <Button
            type="submit"
            variant="primary"
            disabled={score == null || form.busy}
          >
            {form.busy ? 'Saving rating…' : 'Confirm rating'}
          </Button>
          <Button onClick={onClose} disabled={form.busy}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function UserStores() {
  const directory = useDirectory('/api/user/stores');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  return (
    <div className="page-stack">
      <Notice>{notice}</Notice>
      <DirectoryFilters
        directory={directory}
        fields={filters}
        label="Store search"
      />
      <DirectoryResults
        directory={directory}
        collection="stores"
        empty="No matching stores"
      >
        {(stores) => (
          <DataTable caption="Store directory">
            <thead>
              <tr>
                <SortableHeader field="name" {...directory.sorting}>
                  Store name
                </SortableHeader>
                <SortableHeader field="address" {...directory.sorting}>
                  Address
                </SortableHeader>
                <SortableHeader field="averageRating" {...directory.sorting}>
                  Overall rating
                </SortableHeader>
                <th scope="col">Your rating</th>
                <th scope="col" className="table-actions">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {stores.map((store) => {
                const action =
                  store.submittedRating === null ? 'Rate' : 'Edit rating';
                return (
                  <tr key={store.id}>
                    <th scope="row">{store.name}</th>
                    <td>{store.address}</td>
                    <td>
                      <RatingDisplay value={store.averageRating} />
                      <span className="cell-note">
                        {store.ratingCount.toLocaleString()}{' '}
                        {store.ratingCount === 1 ? 'rating' : 'ratings'}
                      </span>
                    </td>
                    <td>
                      <RatingDisplay value={store.submittedRating} />
                    </td>
                    <td className="table-actions">
                      <Button
                        aria-label={`${action} for ${store.name}`}
                        disabled={directory.busy}
                        onClick={() => {
                          setNotice('');
                          setSelected(store);
                        }}
                      >
                        {action}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </DirectoryResults>
      {selected && (
        <RatingDialog
          store={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null);
            setNotice(`Rating saved for ${selected.name}.`);
            directory.refresh();
          }}
        />
      )}
    </div>
  );
}

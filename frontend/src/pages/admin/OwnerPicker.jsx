import { Button } from '../../components/Button.jsx';
import {
  DirectoryFilters,
  DirectoryResults,
} from '../../components/Directory.jsx';
import { useDirectory } from '../../hooks/useDirectory.js';

const filters = [
  { key: 'name', label: 'Owner name', maxLength: 120 },
  { key: 'email', label: 'Owner email', maxLength: 254 },
];

async function loadAssignments({ users, pagination }, api, signal) {
  const owners = await Promise.all(
    users.map(async ({ id }) => {
      try {
        const { user } = await api(`/api/admin/users/${id}`, { signal });
        return user.role === 'STORE_OWNER' ? user : null;
      } catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    }),
  );
  return { owners: owners.filter(Boolean), pagination };
}

export function OwnerPicker({ selected, onSelect, storeId }) {
  const directory = useDirectory(
    '/api/admin/users',
    { role: 'STORE_OWNER', pageSize: 5 },
    loadAssignments,
  );
  return (
    <section className="owner-picker" aria-label="Select store owner">
      {selected && (
        <div className="owner-selection">
          <span>
            <strong>Selected owner</strong> {selected.name} · {selected.email}
          </span>
          <Button onClick={() => onSelect(null)}>Clear selection</Button>
        </div>
      )}
      <DirectoryFilters
        directory={directory}
        fields={filters}
        label="Owner filters"
      />
      <DirectoryResults
        directory={directory}
        collection="owners"
        empty="No matching store owners"
        adjustablePageSize={false}
      >
        {(owners) => (
          <ul className="owner-options">
            {owners.map((owner) => {
              const current =
                owner.store?.id === storeId && Boolean(owner.store);
              const unavailable = Boolean(owner.store && !current);
              return (
                <li key={owner.id}>
                  <div>
                    <strong>{owner.name}</strong>
                    <span className="muted">{owner.email}</span>
                  </div>
                  <span className="muted owner-status">
                    {current
                      ? 'Current owner'
                      : unavailable
                        ? `Assigned to ${owner.store.name}`
                        : 'Available'}
                  </span>
                  <Button
                    disabled={unavailable || directory.busy}
                    aria-pressed={selected?.id === owner.id}
                    aria-label={`Select ${owner.email}`}
                    onClick={() => onSelect(owner)}
                  >
                    {selected?.id === owner.id ? 'Selected' : 'Select'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </DirectoryResults>
    </section>
  );
}

import { TextField } from '../../components/Fields.jsx';

export function ProfileFields({ errors, store = false }) {
  return (
    <>
      <TextField
        name="name"
        label={store ? 'Store name' : 'Full name'}
        autoComplete="off"
        required
        hint="20–60 characters."
        error={errors.name}
      />
      <TextField
        name="email"
        label="Email"
        type="email"
        autoComplete="off"
        required
        error={errors.email}
      />
      <TextField
        name="address"
        label="Address"
        multiline
        rows={2}
        autoComplete="off"
        required
        error={errors.address}
      />
    </>
  );
}

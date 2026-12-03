import { useRef, useState } from 'react';

function fieldErrors(issues, form) {
  const errors = {};
  for (const { field, message } of issues) {
    if (
      field &&
      form.elements.namedItem(field) &&
      !Object.hasOwn(errors, field)
    )
      errors[field] = message;
  }
  return errors;
}

export function useAsyncForm(schema, submit) {
  const pending = useRef(false);
  const [state, setState] = useState({ fields: {}, error: '', busy: false });

  async function onSubmit(event) {
    event.preventDefault();
    if (pending.current) return;

    const form = event.currentTarget;
    const result = schema.safeParse(Object.fromEntries(new FormData(form)));
    function focusFirst(fields) {
      const field = Object.keys(fields)[0];
      if (field)
        requestAnimationFrame(() => form.elements.namedItem(field)?.focus?.());
    }

    if (!result.success) {
      const fields = fieldErrors(
        result.error.issues.map(({ path, message }) => ({
          field: path[0],
          message,
        })),
        form,
      );
      setState({ fields, error: '', busy: false });
      focusFirst(fields);
      return;
    }

    pending.current = true;
    setState({ fields: {}, error: '', busy: true });
    try {
      await submit(result.data);
      setState({ fields: {}, error: '', busy: false });
    } catch (error) {
      const fields = fieldErrors(
        Array.isArray(error.details) ? error.details : [],
        form,
      );
      if (error.code === 'EMAIL_IN_USE') fields.email = error.message;
      setState({
        fields,
        error: Object.keys(fields).length ? '' : error.message,
        busy: false,
      });
      focusFirst(fields);
    } finally {
      pending.current = false;
    }
  }

  function onChange(event) {
    const { name } = event.target;
    setState((current) => {
      if (!current.fields[name] && !current.error) return current;
      const fields = { ...current.fields };
      delete fields[name];
      return { ...current, fields, error: '' };
    });
  }

  return { ...state, onSubmit, onChange };
}

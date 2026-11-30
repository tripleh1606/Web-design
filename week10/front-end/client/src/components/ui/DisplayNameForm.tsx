import { useId, useState, type FormEvent } from 'react';

export function DisplayNameForm({ name = '', submitLabel, onSave, autoFocus }: {
  name?: string;
  submitLabel: string;
  onSave: (name: string) => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = String(new FormData(form).get('displayName') ?? '').trim();
    if (!value) {
      setError('Hãy nhập tên hiển thị của bạn.');
      form.querySelector('input')?.focus();
      return;
    }
    if (Array.from(value).length > 200) {
      setError('Tên hiển thị chỉ được chứa tối đa 200 ký tự.');
      form.querySelector('input')?.focus();
      return;
    }
    onSave(value);
  }

  return (
    <form className="name-form" onSubmit={submit} noValidate>
      <div>
        <label htmlFor={id}>Tên hiển thị</label>
        <input
          id={id}
          name="displayName"
          placeholder="Ví dụ: Minh Nguyễn"
          defaultValue={name}
          onChange={() => { if (error) setError(''); }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? id + '-error' : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          required
        />
        {error && <p className="form-error" id={id + '-error'} role="alert">{error}</p>}
      </div>
      <button className="button-primary" type="submit">{submitLabel}</button>
    </form>
  );
}

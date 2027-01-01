import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, type DefaultValues, type FieldValues, type Path } from 'react-hook-form';
import type { z } from 'zod';
import { ApiError } from './api.ts';

/** React Hook Form with Zod, plus server errors placed on the field they belong to. */
export function useApiForm<T extends FieldValues>(schema: z.ZodType<T, any>, defaultValues: DefaultValues<T>) {
  const form = useForm<T>({ resolver: zodResolver(schema as any) as any, defaultValues });
  const [formError, setFormError] = useState<string>();
  const submit = (fn: (values: T) => Promise<unknown>) => form.handleSubmit(async (values) => {
    setFormError(undefined);
    try {
      await fn(values);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      const known = Object.entries(err.fields).filter(([k]) => k.split('.')[0] in values);
      known.forEach(([k, message], i) => form.setError(k as Path<T>, { message }, { shouldFocus: i === 0 }));
      setFormError(known.length ? undefined : err.message);
    }
  });
  const error = (name: Path<T>) => form.getFieldState(name, form.formState).error?.message;
  return { ...form, submit, formError, setFormError, error, busy: form.formState.isSubmitting };
}

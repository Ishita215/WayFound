import { Flag } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { api } from '../lib/api.ts';
import { useApiForm } from '../lib/form.ts';
import { useSession } from '../lib/session.tsx';
import { Button, Dialog, Notice, Textarea, useToast } from './ui.tsx';

export function FlagButton({ targetType, targetId }: { targetType: 'post' | 'comment' | 'review'; targetId: string }) {
  const [open, setOpen] = useState(false), { user } = useSession(), navigate = useNavigate(), here = useLocation(), toast = useToast();
  const f = useApiForm(z.object({ reason: z.string().trim().min(5, 'Tell us what is wrong, in a few words.').max(500) }), { reason: '' });
  return <><Button variant="ghost" small onClick={() => (user ? setOpen(true) : navigate('/login', { state: { from: here.pathname } }))}><Flag className="size-4" aria-hidden />Report this {targetType}</Button>
    <Dialog open={open} onClose={() => setOpen(false)} title={`Report this ${targetType}`}><form noValidate className="grid gap-5" onSubmit={f.submit(async (v) => { await api('/flags', { body: { targetType, targetId, ...v } }); setOpen(false); f.reset(); toast('Thank you. A moderator will look at it.'); })}><Textarea label="What is wrong with it?" error={f.error('reason')} {...f.register('reason')} />{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-end">Send to moderators</Button></form></Dialog></>;
}

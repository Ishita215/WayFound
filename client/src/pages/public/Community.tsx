import { MessageSquare, PenLine } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { POST_CATEGORIES } from '../../../../shared/taxonomy.ts';
import { ImagePicker, appendImages, type Picked } from '../../components/ImagePicker.tsx';
import { PostCard } from '../../components/PostCard.tsx';
import { ContributeGate } from '../../components/ReportForm.tsx';
import { SearchBox } from '../../components/SearchBox.tsx';
import { Button, Dialog, Empty, Input, Load, Notice, PageHeader, Pager, Segmented, Select, Textarea } from '../../components/ui.tsx';
import { api, qs, refresh, useApi } from '../../lib/api.ts';
import { useDebounced, useTitle } from '../../lib/format.ts';
import { useApiForm } from '../../lib/form.ts';
import type { Paged, Post } from '../../lib/types.ts';

export default function Community() {
  useTitle('Community');
  const [params, setParams] = useSearchParams(), [open, setOpen] = useState(false), [q, setQ] = useState(params.get('q') ?? ''), text = useDebounced(q);
  const category = params.get('category') ?? '', sort = params.get('sort') === 'helpful' ? 'helpful' : 'recent', page = Number(params.get('page')) || 1;
  const patch = (n: Record<string, unknown>) => setParams(qs({ ...Object.fromEntries(params), page: undefined, ...n }).slice(1));
  const posts = useApi<Paged<Post>>(`/community${qs({ category, sort, page, q: text })}`, { keep: true });
  return (
    <div className="wrap py-10">
      <PageHeader title="Community" actions={<Button onClick={() => setOpen(true)}><PenLine className="size-4" aria-hidden />Write a post</Button>}>Share what a visit was really like, ask before you travel, and help someone else decide.</PageHeader>
      <div className="mb-6 flex flex-wrap items-end gap-4"><Input label="Search posts" type="search" value={q} onChange={(e) => { setQ(e.target.value); if (page > 1) patch({}); }} className="min-w-56 flex-1" /><Select label="Category" value={category} onChange={(e) => patch({ category: e.target.value })} className="w-44"><option value="">All</option>{POST_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select><Segmented label="Sort" value={sort} onChange={(v) => patch({ sort: v })} options={[{ value: 'recent', label: 'Newest' }, { value: 'helpful', label: 'Most helpful' }]} /></div>
      <Load q={posts}>{(d) => d.items.length ? <><h2 className="sr-only">Posts</h2><div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{d.items.map((p) => <PostCard key={p.id} post={p} />)}</div><Pager page={d.page} pages={d.pages} onPage={(p) => patch({ page: p })} /></> : <Empty icon={MessageSquare} title={text || category ? 'No posts match' : 'No posts yet'} action={<Button onClick={() => setOpen(true)}>Write the first one</Button>} />}</Load>
      <Dialog open={open} onClose={() => setOpen(false)} title="Write a post" wide><ContributeGate doing="post"><PostForm /></ContributeGate></Dialog>
    </div>
  );
}
function PostForm() {
  const navigate = useNavigate(), [images, setImages] = useState<Picked[]>([]), [place, setPlace] = useState<{ id: string; name: string } | null>(null);
  const f = useApiForm(z.object({ category: z.string().min(1, 'Choose a category.'), title: z.string().trim().min(5, 'Use at least 5 characters.').max(140), content: z.string().trim().min(10, 'Use at least 10 characters.').max(5000) }), { category: '', title: '', content: '' });
  return (
    <div className="grid gap-6"><div>{place ? <p className="flex flex-wrap items-center gap-3"><span>About <strong>{place.name}</strong></span><Button variant="ghost" small onClick={() => setPlace(null)}>Remove place</Button></p> : <SearchBox placesOnly label="Link a place (optional)" placeholder="Search by name" onPick={(p) => p.type === 'place' && setPlace(p)} />}</div>
      <form noValidate className="grid gap-6" onSubmit={f.submit(async (v) => { const form = appendImages(new FormData(), images); for (const [k, x] of Object.entries(v)) form.append(k, x); if (place) form.append('locationId', place.id); const r = await api<{ id: string }>('/community', { body: form }); void refresh('/community', '/stats', '/me/'); navigate(`/community/${r.id}`); })}>
        <Select label="Category" error={f.error('category')} {...f.register('category')}><option value="">Choose one</option>{POST_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
        {f.watch('category') === 'barrier' && <Notice>Posts do not change the map. To get a barrier checked, use Report an issue on the page of that place.</Notice>}
        <Input label="Title" maxLength={140} error={f.error('title')} {...f.register('title')} /><Textarea label="Your post" rows={6} error={f.error('content')} {...f.register('content')} /><ImagePicker images={images} onChange={setImages} />
        {f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-end">Publish</Button></form></div>
  );
}

import { Bookmark, MapPin, ThumbsUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { FlagButton } from '../../components/FlagButton.tsx';
import { AuthorLine, postLabel } from '../../components/PostCard.tsx';
import { ContributeGate } from '../../components/ReportForm.tsx';
import { Gallery } from '../../components/place.tsx';
import { Button, Confirm, DemoTag, Load, Notice, Textarea, useToast } from '../../components/ui.tsx';
import { api, refresh, useApi } from '../../lib/api.ts';
import { plural, useTitle } from '../../lib/format.ts';
import { useApiForm } from '../../lib/form.ts';
import { useSession } from '../../lib/session.tsx';
import type { PostDetail } from '../../lib/types.ts';

export default function PostPage() {
  const { postId } = useParams(), q = useApi<PostDetail>(`/community/${postId}`);
  useTitle(q.data?.title ?? 'Post');
  return <div className="wrap max-w-3xl py-10"><nav aria-label="Breadcrumb" className="mb-5"><Link className="link" to="/community">Community</Link></nav><Load q={q}>{(p) => <Post p={p} />}</Load></div>;
}
function Post({ p }: { p: PostDetail }) {
  const { user, setUser } = useSession(), toast = useToast(), navigate = useNavigate(), [del, setDel] = useState(false), saved = user?.savedPosts.includes(p.id);
  const f = useApiForm(z.object({ content: z.string().trim().min(2, 'Write a comment first.').max(1000) }), { content: '' });
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await refresh('/community'); } catch (e) { toast((e as Error).message, 'error'); } };
  return (
    <>
      <article className="grid gap-5"><div className="flex flex-wrap gap-2"><span className="tag bg-teal-soft text-navy">{postLabel(p.category)}</span>{p.isDemo && <DemoTag />}</div><h1 className="text-3xl font-extrabold sm:text-4xl">{p.title}</h1><AuthorLine author={p.author} at={p.createdAt} />{p.location && <p><Link className="link inline-flex items-center gap-1.5" to={`/explore/${p.location.id}`}><MapPin className="size-4" aria-hidden />{p.location.name}</Link></p>}<p className="text-lg whitespace-pre-line">{p.content}</p><Gallery images={p.images} />
        <div className="flex flex-wrap gap-2 border-y border-line py-3">{p.mine ? <><span className="self-center font-semibold">{p.likes} found this helpful</span><Button variant="ghost" small onClick={() => setDel(true)}><Trash2 className="size-4" aria-hidden />Delete</Button></> : <>
          <Button variant="outline" small aria-pressed={p.liked} disabled={!user} onClick={() => act(() => api(`/community/${p.id}/like`, { method: 'POST' }))}><ThumbsUp className={`size-4 ${p.liked ? 'fill-teal' : ''}`} aria-hidden />Helpful ({p.likes})</Button>
          {user && <Button variant="outline" small aria-pressed={saved} onClick={() => act(async () => { await api(`/me/saved/posts/${p.id}`, { method: saved ? 'DELETE' : 'PUT' }); setUser({ ...user, savedPosts: saved ? user.savedPosts.filter((x) => x !== p.id) : [...user.savedPosts, p.id] }); void refresh('/me/'); })}><Bookmark className={`size-4 ${saved ? 'fill-teal' : ''}`} aria-hidden />{saved ? 'Saved' : 'Save'}</Button>}<FlagButton targetType="post" targetId={p.id} /></>}</div></article>
      <section className="mt-8" aria-labelledby="comments"><h2 id="comments" className="mb-5 text-2xl">{plural(p.thread.length, 'comment')}</h2>
        <ul className="mb-8 grid gap-4">{p.thread.map((c) => <li key={c.id} className="card grid gap-3 p-4"><AuthorLine author={c.author} at={c.createdAt} /><p className="whitespace-pre-line">{c.content}</p><div>{c.mine ? <Button variant="ghost" small onClick={() => act(() => api(`/community/${p.id}/comments/${c.id}`, { method: 'DELETE' }))}>Delete my comment</Button> : <FlagButton targetType="comment" targetId={c.id} />}</div></li>)}</ul>
        <ContributeGate doing="comment"><form noValidate className="grid gap-4" onSubmit={f.submit(async (v) => { await api(`/community/${p.id}/comments`, { body: v }); f.reset(); await refresh('/community'); })}><Textarea label="Add a comment" error={f.error('content')} {...f.register('content')} />{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-start">Post comment</Button></form></ContributeGate></section>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this post?" action="Delete post" onConfirm={() => act(async () => { await api(`/community/${p.id}`, { method: 'DELETE' }); toast('Your post was deleted.'); navigate('/community'); })}>The post and its comments will be removed. This cannot be undone.</Confirm>
    </>
  );
}

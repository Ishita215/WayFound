import { MapPin, MessageSquare, ThumbsUp } from 'lucide-react';
import { Link } from 'react-router';
import { BADGES, POST_CATEGORIES } from '../../../shared/taxonomy.ts';
import { timeAgo } from '../lib/format.ts';
import type { Author, Post } from '../lib/types.ts';
import { Avatar, DemoTag } from './ui.tsx';

export const AuthorLine = ({ author, at }: { author: Author; at: string }) => (
  <div className="flex items-center gap-3"><Avatar name={author.name} image={author.image} /><div className="min-w-0"><p className="font-bold text-navy">{author.name}</p><p className="text-sm text-muted">{timeAgo(at)}{author.badges.length > 0 && `, ${BADGES.find((b) => b.key === author.badges.at(-1))?.label}`}</p></div></div>
);
export const postLabel = (k: string) => POST_CATEGORIES.find((c) => c.key === k)?.label ?? k;
export const PostCard = ({ post }: { post: Post }) => (
  <article className="card relative flex flex-col gap-3 p-5 transition-colors hover:border-navy">
    <AuthorLine author={post.author} at={post.createdAt} />
    <div className="flex flex-wrap gap-2"><span className="tag bg-teal-soft text-navy">{postLabel(post.category)}</span>{post.isDemo && <DemoTag />}</div>
    <h3 className="text-xl"><Link to={`/community/${post.id}`} className="after:absolute after:inset-0 hover:underline">{post.title}</Link></h3><p className="line-clamp-3">{post.content}</p>
    <p className="mt-auto flex flex-wrap gap-4 pt-2 text-sm font-semibold text-muted"><span className="flex items-center gap-1.5"><ThumbsUp className="size-4" aria-hidden />{post.likes} helpful</span><span className="flex items-center gap-1.5"><MessageSquare className="size-4" aria-hidden />{post.comments} {post.comments === 1 ? 'comment' : 'comments'}</span>{post.location && <span className="flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{post.location.name}</span>}</p>
  </article>
);

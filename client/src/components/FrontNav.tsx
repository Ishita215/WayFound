import { Link } from 'react-router';
import { useSession } from '../lib/session.tsx';

/** The slim bar from the original front page: the name on the left, a black pill on the right. */
export function FrontNav({ dark, children }: { dark?: boolean; children?: React.ReactNode }) {
  const { user, loading } = useSession(), pill = 'inline-flex min-h-10 items-center rounded-full px-5 text-sm uppercase';
  return (
    <nav aria-label="Main" className={`front fixed inset-x-0 top-0 z-[99] flex min-h-14 items-center justify-between gap-3 px-4 py-1.5 sm:px-8 ${dark ? 'text-white' : 'text-black'}`}>
      <Link to="/" aria-label="EVERYONE, front page" className="inline-flex min-h-11 items-center text-[1.4rem]"><b>EVERY</b>ONE*</Link>
      <div className="flex items-center gap-1 sm:gap-2">{children}
        {user ? <Link to="/dashboard/profile" className={`${pill} ${dark ? 'bg-white text-black' : 'bg-black text-white'}`}>My profile</Link>
          : !loading && <><Link to="/login" className={`${pill} hover:underline max-sm:px-3`}>Login</Link><Link to="/register" className={`${pill} ${dark ? 'bg-white text-black' : 'bg-black text-white'}`}>Sign Up</Link></>}</div>
    </nav>
  );
}

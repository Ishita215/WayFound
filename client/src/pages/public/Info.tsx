import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { FEATURES, FEATURE_GROUPS, FEATURE_GROUP_LABELS, REPORT_STATUS_LABELS } from '../../../../shared/taxonomy.ts';
import { MapLegend } from '../../components/MapView.tsx';
import { Button, Input, Notice, PageHeader, Reveal, Select, Textarea } from '../../components/ui.tsx';
import { api, useConfig } from '../../lib/api.ts';
import { useTitle } from '../../lib/format.ts';
import { useApiForm } from '../../lib/form.ts';
import { useSession } from '../../lib/session.tsx';

const Page = ({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) => { useTitle(title); return <div className="wrap py-12"><PageHeader title={title}>{lead}</PageHeader>{children}</div>; };
const Prose = ({ children }: { children: ReactNode }) => <div className="max-w-3xl [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-2xl [&_li]:mb-1.5 [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-6">{children}</div>;

export const About = () => (
  <Page title="About EVERYONE" lead="Accessibility isn't a privilege. It's a right.">
    <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr]"><Prose>
      <p className="text-xl">A restaurant can have a level entrance and no washroom you can use. A station can have a lift that has been broken for a week. "Accessible" on a sign rarely answers the question you have.</p>
      <p>EVERYONE collects what is known about a place, shows who said it and when, and makes the gaps visible. You decide whether it works for you.</p>
      <h2>What we stand by</h2><ul><li><strong>Unknown is not no.</strong> A missing fact is shown as unknown. It is never counted for or against a place.</li><li><strong>One facility is not access.</strong> A ramp does not make a building accessible, so we name facilities instead of giving a blanket label.</li><li><strong>People verify, software suggests.</strong> AI can describe a photo or sort a report. Only a reviewer can confirm a fact.</li><li><strong>Your needs are yours.</strong> Preferences are optional, private and easy to delete. We do not guess at a disability from how you use the site.</li></ul>
      <h2>Where the information comes from</h2><p>Listings start with OpenStreetMap, a map made by volunteers. Members add reports and reviews, businesses describe their own facilities, and reviewers check what they can. Each fact on a page names its source.</p></Prose>
      <div className="relative self-start overflow-hidden rounded-3xl bg-teal-soft"><img src="/frames/075.webp" alt="The 3D character who guides you through EVERYONE: silver hair, earrings and a white jacket" className="mx-auto h-96 w-full object-cover" /></div></div>
    <div className="mt-8 flex flex-wrap gap-3"><Link className="btn btn-primary" to="/accessibility-map">Explore the map</Link><Link className="btn btn-outline" to="/contact">Contact us</Link></div>
  </Page>
);

const HOW: [string, ReactNode][] = [
  ['Search', <>Look up a place, city, category or facility on the <Link className="link" to="/explore">Explore page</Link> or the <Link className="link" to="/accessibility-map">map</Link>. Facility filters show only places where that facility is recorded as available.</>],
  ['Check', 'Read the checklist, the limitations, confirmed reports and the date of the last check. Call ahead when something matters and nobody has verified it.'],
  ['Travel', <>Get directions from any address. Unless a page says the route is for wheelchairs, treat it as an ordinary walking route.</>],
  ['Report', 'Tell us about a barrier. Add photos if you can do so safely. You can follow the report from your dashboard.'],
  ['Review', 'A reviewer looks at the evidence and may contact the place. Only confirmed reports change what others see.'],
  ['Resolve', 'A business or reviewer marks the barrier as fixed, and we tell you.'],
];
export const HowItWorks = () => (
  <Page title="How it works" lead="From finding a place to fixing a barrier.">
    <ol className="grid gap-x-10 gap-y-8 md:grid-cols-2">{HOW.map(([t, d], i) => <li key={t}><Reveal className="flex gap-5 border-t-2 border-navy pt-5"><span aria-hidden className="outlined text-5xl leading-none font-extrabold">{i + 1}</span><div><h2 className="text-2xl">{t}</h2><p className="mt-2 text-lg">{d}</p></div></Reveal></li>)}</ol>
    <div className="mt-16 grid gap-10 lg:grid-cols-2"><section><h2 className="mb-5 text-2xl">What the markers mean</h2><MapLegend /></section><section><h2 className="mb-5 text-2xl">What happens to a report</h2><dl className="grid gap-4">{([['submitted', 'We have it, and nobody has looked yet.'], ['under_review', 'A reviewer is checking it.'], ['verified', 'The barrier is confirmed and shown on the map.'], ['action_required', 'It is confirmed and needs someone to act.'], ['resolved', 'The barrier is gone.'], ['rejected', 'We could not confirm it. We always say why.']] as const).map(([k, d]) => <div key={k}><dt className="font-bold text-navy">{REPORT_STATUS_LABELS[k]}</dt><dd>{d}</dd></div>)}</dl></section></div>
  </Page>
);

const MEANING: Record<string, string> = {
  step_free_entrance: 'You can get in without a step, including a single one at the door.', wheelchair_entrance: 'At least one entrance works for a wheelchair user.', accessible_washroom: 'A washroom with space to turn, and usually grab rails.', wide_doorways: 'Doorways of about 85 cm or more.', elevator: 'A lift to the floors that visitors use.', accessible_parking: 'Marked spaces near the entrance with room beside the car.', ramp: 'A ramp where there would otherwise be steps. Steepness varies, so ask.',
  braille_signage: 'Signs you can read by touch.', tactile_paths: 'Raised ground surface that guides or warns.', audio_assistance: 'Spoken announcements, audio guides or talking signs.', high_contrast_signage: 'Large signs with strong contrast.', sign_language: 'Staff or services using sign language.', visual_alerts: 'Alarms and announcements you can see.', hearing_loop: 'Sends sound straight to hearing aids with a telecoil.',
  accessible_seating: 'Seats with space for a wheelchair, or with backs and arms.', staff_assistance: 'Staff can help if you ask, sometimes with notice.', service_animals: 'Guide dogs and other assistance animals are welcome.', sensory_friendly: 'Lower noise and light, or quiet hours or rooms.',
};
export const Guide = () => (
  <Page title="Accessibility guide" lead="What each facility means here, what to ask before you go, and how we make this website usable.">
    <div className="grid gap-10 lg:grid-cols-2">{FEATURE_GROUPS.map((g) => <section key={g}><h2 className="mb-3 text-2xl">{FEATURE_GROUP_LABELS[g]}</h2><dl>{FEATURES.filter((f) => f.group === g).map((f) => <div key={f.key} className="border-t border-line py-3"><dt className="font-bold text-navy">{f.label}</dt><dd>{MEANING[f.key]}</dd></div>)}</dl></section>)}</div>
    <Prose><h2>Questions worth asking on the phone</h2><ul><li>Is there any step between the street and the table, desk or platform I need?</li><li>Is the lift working today? Is there another way if it fails?</li><li>How wide is the washroom door, and is the room used for storage?</li><li>When is it quietest?</li><li>Can I ask for a printed menu in large type, or have it read to me?</li></ul></Prose>
    <section id="statement" tabIndex={-1} className="scroll-mt-24"><Prose><h2>Accessibility statement</h2><p>We build this website to the Web Content Accessibility Guidelines (WCAG) 2.2, level AA. Automated checks and keyboard tests are part of our release process. We have not yet had an independent audit or structured testing with disabled people, so we do not claim full conformance.</p>
      <p>You can set text size, contrast, motion, link underlines and a stronger focus outline in your <Link className="link" to="/dashboard/preferences">preferences</Link>, or by asking the assistant. The map is hard to use without sight, so every place on it is also in a list, and routes come with written steps.</p><p>Known limits: map tiles come from OpenStreetMap and their contrast cannot be changed. Photos are described by the people who add them, so descriptions vary.</p><p>If something does not work for you, <Link className="link" to="/contact">tell us</Link>.</p></Prose></section>
  </Page>
);

export function Contact() {
  const { user } = useSession(), [done, setDone] = useState(false);
  const f = useApiForm(z.object({ name: z.string().trim().min(2, 'Enter your name.').max(80), email: z.email('Enter an email address like name@example.com.'), topic: z.string().min(1, 'Choose a topic.'), message: z.string().trim().min(10, 'Use at least 10 characters.').max(4000) }), { name: user?.name ?? '', email: user?.email ?? '', topic: '', message: '' });
  return <Page title="Contact us" lead="Questions, problems with the website, or a listing that is wrong."><div className="max-w-2xl">{done ? <div role="status"><Notice tone="ok" title="Your message was sent">We will reply to the email address you gave.</Notice></div> : <form noValidate className="grid gap-6" onSubmit={f.submit(async (v) => { await api('/contact', { body: v }); setDone(true); })}>
    <div className="grid gap-6 sm:grid-cols-2"><Input label="Name" autoComplete="name" error={f.error('name')} {...f.register('name')} /><Input label="Email" type="email" autoComplete="email" error={f.error('email')} {...f.register('email')} /></div>
    <Select label="Topic" error={f.error('topic')} {...f.register('topic')}><option value="">Choose one</option><option value="general">General question</option><option value="support">Help with my account</option><option value="business">Business listing</option><option value="accessibility">Accessibility of this website</option><option value="privacy">Privacy and data</option></Select>
    <Textarea label="Message" rows={7} error={f.error('message')} {...f.register('message')} />{f.formError && <Notice tone="error">{f.formError}</Notice>}<Button type="submit" busy={f.busy} className="justify-self-start">Send message</Button></form>}<p className="mt-8 text-muted">To report a barrier at a place, open that place and choose Report an issue. It reaches a reviewer faster.</p></div></Page>;
}

export function Privacy() {
  const ai = useConfig()?.ai;
  return <Page title="Privacy policy" lead="What we keep, why, and how to remove it."><Prose>
    <Notice tone="warn">This text describes what the software does. The organisation that runs this website still needs to add its legal name, contact address and the laws that apply, and have it reviewed.</Notice>
    <h2>What we keep</h2><ul><li><strong>Account:</strong> name, email and a scrambled form of your password. If you use Google, we receive only your name, email address and Google account number.</li><li><strong>Profile:</strong> anything you choose to add, such as your date of birth, phone number and an emergency contact. Everyone can see your name, photo and badges. Only you can see the rest.</li><li><strong>Disability and accessibility preferences:</strong> optional and private. What you tell us about your disability only suggests what to look for in a place. They can reveal health information, so nobody else can see them, administrators included.</li><li><strong>Contributions:</strong> reports, reviews, posts and photos. We remove location data from photos.</li><li><strong>Page views of places:</strong> a daily count only, not who looked.</li></ul>
    <h2>How we protect it</h2><p>What you tell us about yourself, such as your disability, phone number, birth date, area and emergency contact, is encrypted before it is saved. Passwords cannot be read by anyone. We email you when the way you log in changes.</p>
    <h2>Voice and the assistant</h2><p>Your browser turns speech into text, and some browsers use their maker's servers for that. We receive the text of your question. We do not store conversations. {ai?.assistant === 'model' ? (ai.provider === 'ollama' ? 'Questions are answered by a model running on our own server.' : 'Questions, and photos you ask us to describe, are sent to Anthropic, our AI provider, which may keep them for a limited time under its own terms.') : 'No outside AI provider is connected at the moment.'} Your accessibility preferences are shared with the assistant only if you turn that on.</p>
    <h2>Maps</h2><p>Map images load from OpenStreetMap, which sees your internet address. Address searches and routes go through our server, so those services do not see who asked.</p>
    <h2>Cookies and storage</h2><p>We use one cookie to keep you logged in, and another for a few minutes if you log in with Google. Display settings are kept in your browser. There is no advertising or tracking.</p>
    <h2>Your choices</h2><p>From your <Link className="link" to="/dashboard/profile">profile</Link> you can correct your details, download your data or delete your account. Deleting removes your profile, reviews, posts and comments. Barrier reports stay as safety information, with your name removed.</p></Prose></Page>;
}
export const Terms = () => <Page title="Terms of use" lead="The short version: be truthful, be kind, and check before you travel."><Prose>
  <Notice tone="warn">These terms are a starting point. Have them reviewed by a lawyer before you open the website to the public.</Notice>
  <h2>Using the information</h2><p>Information about places comes from many people and changes over time. It can be wrong or out of date. Confirm anything important with the place itself. EVERYONE does not certify that any place is accessible or safe.</p>
  <h2>What you contribute</h2><ul><li>Describe only what you saw or experienced, and say when.</li><li>Do not photograph people without their consent, and do not post private information about anyone.</li><li>Do not post advertising, abuse or invented reports.</li><li>You keep your rights to what you post, and you allow us to show it here.</li></ul>
  <h2>Businesses</h2><p>You may claim only a place you own or represent. You are responsible for keeping its information true. Paying us cannot change a review, a report or a verification.</p>
  <h2>Moderation</h2><p>We can remove content or suspend accounts that break these terms. We tell you when we remove something of yours, and you can <Link className="link" to="/contact">ask us to look again</Link>.</p>
  <h2>Map data</h2><p>Map data is from OpenStreetMap contributors under the Open Database Licence.</p></Prose></Page>;
export function NotFound() { return <Page title="Page not found" lead="The address may be wrong, or the page may have moved."><div className="flex flex-wrap gap-3"><Link className="btn btn-primary" to="/">Go to the homepage</Link><Link className="btn btn-outline" to="/explore">Explore places</Link></div></Page>; }

import { useState } from 'react';
import { Link } from 'react-router';
import { DisplaySettings, HomeArea, NotificationSettings, Requirements, useSavePreferences } from '../../components/Settings.tsx';
import { Button, Confirm, PageHeader, Switch, useToast } from '../../components/ui.tsx';
import { api, refresh } from '../../lib/api.ts';
import { useTitle } from '../../lib/format.ts';
import { useSession } from '../../lib/session.tsx';
import type { User } from '../../lib/types.ts';

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="card p-5 sm:p-7"><h2 className="mb-4 text-2xl">{title}</h2>{children}</section>;
export default function Preferences() {
  useTitle('Accessibility preferences');
  const { user: u, setUser, setDisplay } = useSession(), user = u!, save = useSavePreferences(), toast = useToast(), [del, setDel] = useState(false), a = user.accessibilityPreferences;
  const put = async (body: Record<string, unknown>) => { if (await save(body, 'Preferences saved.')) void refresh('/me/dashboard', '/locations/recommended'); };
  return <><PageHeader title="Accessibility preferences">Everything here is optional. Changes are saved as you make them.</PageHeader><div className="grid gap-6">
    <Card title="Your needs"><Requirements value={a?.requirements ?? []} onChange={(requirements) => put({ accessibilityPreferences: { requirements } })} /><p className="mt-4">You can say more about your disability in <Link className="link" to="/dashboard/profile">your profile</Link>.</p><div className="mt-4"><Switch label="Share with ULTRON" hint="Lets the assistant take these needs into account. They are sent to the AI provider with your question." checked={a?.shareWithAssistant ?? false} onChange={(shareWithAssistant) => put({ accessibilityPreferences: { shareWithAssistant } })} /></div></Card>
    <Card title="Display"><DisplaySettings /></Card>
    <Card title="Your area"><HomeArea key={user.locationPreferences?.city ?? ''} value={user.locationPreferences?.lat !== undefined ? user.locationPreferences : undefined} onChange={(locationPreferences) => put({ locationPreferences })} /></Card>
    <Card title="Notifications"><NotificationSettings value={user.notificationSettings} onChange={(notificationSettings) => put({ notificationSettings })} /></Card>
    <Card title="Keyboard"><p>Everything works with a keyboard. Press Tab to move and Enter to choose. "Skip to main content" is the first link on each page. On the map, use the arrow keys to move and + or - to zoom.</p></Card>
    <Card title="Remove preferences"><p className="mb-4">This clears what you told us about your disability, your needs, area and display settings from our database.</p><Button variant="outline" onClick={() => setDel(true)}>Delete my preferences</Button></Card></div>
    <Confirm open={del} onClose={() => setDel(false)} title="Delete your preferences?" action="Delete preferences" onConfirm={async () => { try { setDisplay({ textSize: 'default', highContrast: false, reducedMotion: false, underlineLinks: false, strongFocus: false }); const r = await api<{ user: User }>('/me/preferences', { method: 'DELETE' }); setUser(r.user); setDel(false); toast('Your preferences were deleted.'); void refresh('/me/', '/locations/recommended'); } catch (e) { toast((e as Error).message, 'error'); } }}>Recommendations stop until you choose needs again.</Confirm></>;
}

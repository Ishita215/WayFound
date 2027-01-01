import { Lock } from 'lucide-react';
import { DISABILITIES, MOBILITY_AIDS } from '../../../shared/taxonomy.ts';
import { Choice, Choices, Textarea } from './ui.tsx';

const toggle = (list: string[], key: string, on: boolean) => (on ? [...list, key] : list.filter((x) => x !== key));
export interface Me { disabilities: string[]; ownWords: string; aids: string[]; helpNotes: string }

/** What to look for, based on what someone told us. They can change every suggestion. */
export const suggestedNeeds = (disabilities: string[]) => [...new Set(DISABILITIES.filter((d) => disabilities.includes(d.key)).flatMap((d) => d.suggests as readonly string[]))];
export const PrivateNote = ({ children }: { children: React.ReactNode }) => <p className="flex items-start gap-3 rounded-2xl border-2 border-navy p-4"><Lock className="mt-0.5 size-5 shrink-0" aria-hidden /><span>{children}</span></p>;

export function AboutDisability({ value, onChange }: { value: Me; onChange: (v: Partial<Me>) => void }) {
  const aids = [...MOBILITY_AIDS, ...value.aids.filter((a) => !MOBILITY_AIDS.includes(a))];
  return (
    <div className="grid gap-8">
      <Choices legend="Which of these sound like you? (optional)" hint="Choose as many as you like, or none.">{DISABILITIES.map((d) => <Choice key={d.key} checked={value.disabilities.includes(d.key)} onChange={(e) => onChange({ disabilities: toggle(value.disabilities, d.key, e.target.checked) })}>{d.label}</Choice>)}</Choices>
      <Textarea label="In your own words" optional rows={3} maxLength={500} hint="Nothing on the list fits, or there is more to it? Say it your way." value={value.ownWords} onChange={(e) => onChange({ ownWords: e.target.value })} />
      <Choices legend="Do you travel with any of these? (optional)">{aids.map((a) => <Choice key={a} checked={value.aids.includes(a)} onChange={(e) => onChange({ aids: toggle(value.aids, a, e.target.checked) })}>{a}</Choice>)}</Choices>
    </div>
  );
}
export const HelpNotes = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <Textarea label="What makes an outing easier for you?" optional rows={3} maxLength={500} hint="For example: I need a seat while I wait, or please face me when you speak. A note for yourself that only you can see." value={value} onChange={(e) => onChange(e.target.value)} />;

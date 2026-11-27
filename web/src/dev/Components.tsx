// Component catalogue for development builds only. Not one of the 101 routes.
import { useState } from 'react';
import { Banner, Bars, Button, Chips, Confirm, Empty, Field, HourChart, KV, PageHead, ReqNote, Saved, SidePanel, Skeleton, Stats, Status, Stepper, Table, Tabs } from '../components/ui';
import { Cites } from '../components/evidence';
import { BoardScene, Legend } from '../components/BoardCanvas';
import type { BoardState } from '../server/types';

const board: BoardState = { cards: [
  { id: 'a', kind: 'subject', x: 20, y: 20, w: 200, h: 96, title: 'Subject S1', lines: ['+91 90014 72836', '6,459 records'], citations: [{ fileId: 'F-0002', row: 2 }] },
  { id: 's', kind: 'shared', x: 300, y: 160, w: 200, h: 96, title: '+91 97726 50381', lines: ['Shared by S1 to S6'], citations: [{ fileId: 'F-0002', row: 3 }], marker: 'To check' },
  { id: 'p', kind: 'place', x: 560, y: 20, w: 200, h: 96, title: 'Vaishali Nagar, Ajmer', lines: ['404-70-1518-113025783'], citations: [] },
  { id: 'n', kind: 'note', x: 560, y: 160, w: 200, h: 96, title: 'Officer note', lines: ['Check ATM footage'], citations: [], officerNote: true },
], lines: [{ id: 'l1', from: 'a', to: 's', label: '110', citations: [] }, { id: 'l2', from: 's', to: 'p', citations: [], dashed: true }] };

export default function Components() {
  const [panel, setPanel] = useState(false), [dlg, setDlg] = useState(false), [tab, setTab] = useState('a'), [step, setStep] = useState(2);
  if (!import.meta.env.DEV) return <Empty text="The component catalogue is available in development builds only." />;
  return (
    <div className="stack">
      <PageHead title="Component catalogue" sub="One look, one behaviour. Development builds only." actions={<><Button>Secondary</Button><Button kind="primary">Verify finding</Button></>} />
      <section className="panel"><h2>Buttons</h2><div className="row"><Button kind="primary">Verify finding</Button><Button>Reject finding</Button><Button kind="text">Text button</Button><Button disabled why="Shown on hover">Disabled</Button><Button small>Small</Button></div></section>
      <section className="panel"><h2>Status labels</h2><div className="row">{['Unverified', 'Verified', 'Rejected', 'Approved', 'Issued', 'In review', 'Draft'].map((s) => <Status key={s} s={s} quiet={!['Verified', 'Approved', 'Issued'].includes(s)} />)}</div></section>
      <section className="panel"><h2>Text field</h2><ReqNote /><Field label="Requisition reference" required id="c1" help="As printed on the signed letter." error="Enter the requisition date. It cannot be in the future."><input id="c1" className="input invalid" defaultValue="REQ/CYB/2026/118" /></Field><Saved show /></section>
      <section className="panel"><h2>Filter chips and citations</h2><Chips items={[{ key: 'a', label: 'Subjects A, B' }, { key: 'n', label: 'Night 22:00 to 06:00' }]} onRemove={() => {}} onAdd={() => {}} onClear={() => {}} /><Cites cites={[{ fileId: 'F-0003', row: 120 }, { fileId: 'F-0003', row: 121 }, { fileId: 'F-0003', row: 140 }, { fileId: 'F-0003', row: 150 }, { fileId: 'F-0003', row: 151 }]} /></section>
      <Banner link={{ label: 'Review', to: '/cases/CR-2026-0214/legal' }}>Data outside scope found in 2 files.</Banner>
      <section className="panel"><h2>Tabs and stepper</h2><Tabs active={tab} onChange={setTab} items={[{ key: 'a', label: 'Files', count: 5 }, { key: 'b', label: 'Coverage' }]} /><Stepper steps={['Details', 'Legal', 'Team', 'Playbook']} current={step} maxReached={4} onGo={setStep} /></section>
      <Stats items={[{ v: 5, l: 'evidence files' }, { v: '1,251', l: 'records' }, { v: 3, l: 'subjects' }]} />
      <section className="panel"><h2>Table</h2><Table rows={[{ n: '+91 98293 01930', c: 110 }, { n: '+91 63761 19911', c: 51 }, { n: '+91 90015 52855', c: 24 }]} rowKey={(r) => r.n} sortParam="dsort" defaultSort={{ key: 'c', dir: 'desc' }} cols={[{ key: 'n', label: 'Number', get: (r) => r.n, mono: true }, { key: 'c', label: 'Count', num: true, bar: true, get: (r) => r.c, total: (rs) => rs.reduce((a, r) => a + r.c, 0) }]} /></section>
      <section className="panel"><h2>Charts</h2><Bars rows={[{ key: 'a', label: '+91 98293 01930', value: 110 }, { key: 'b', label: '+91 63761 19911', value: 51 }]} asked={(k) => k === 'a'} /><HourChart hours={[5, 4, 3, 2, 2, 3, 6, 9, 14, 20, 22, 21, 18, 17, 19, 20, 22, 24, 26, 21, 15, 12, 10, 8]} night={(h) => h >= 22 || h < 6} /></section>
      <section className="panel"><h2>Key value</h2><KV rows={[['SHA-256', <span className="mono">3f9a...b21c</span>], ['Rows', '360']]} /></section>
      <section className="panel"><h2>Board card and line</h2><div className="boardcanvas"><svg viewBox="0 0 800 280" width="100%"><BoardScene st={board} /></svg></div><Legend /></section>
      <section className="panel"><h2>Empty, loading</h2><Empty text="No files yet. Add the CDR, IPDR and tower files received from operators." action={<Button kind="primary">Add files</Button>} /><Skeleton lines={3} /></section>
      <div className="row"><Button onClick={() => setPanel(true)}>Open side panel</Button><Button onClick={() => setDlg(true)}>Open dialog</Button></div>
      {panel && <SidePanel title="Selected item" onClose={() => setPanel(false)} footer={<Button>Action</Button>}><p>Title, then facts, then actions. Escape closes.</p></SidePanel>}
      {dlg && <Confirm title="Close case CR-2026-0214?" body={<p>The case becomes read-only and the retention clock starts.</p>} action="Close case" reason onClose={() => setDlg(false)} onConfirm={() => {}} />}
    </div>
  );
}

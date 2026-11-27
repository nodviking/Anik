// E3 Saved view: a named combination of filters and sorting.
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { records } from '../lib/api';
import { Button, Confirm, Load, useApi, Status } from '../components/ui';
import { Explorer } from './E1-records-explorer';
import { describeFilters, parseRecordParams } from '../components/recordFilters';
import { db } from '../server/store';
import { nightLabel } from '../server/analytics';

export default function SavedView() {
  const { caseId = '', viewId = '' } = useParams();
  const q = useApi([caseId, 'view', viewId], () => records.view(caseId, viewId));
  return <Load q={q}>{(d) => <Inner caseId={caseId} d={d} />}</Load>;
}
function Inner({ caseId, d }: { caseId: string; d: Awaited<ReturnType<typeof records.view>> }) {
  const [sp, setSp] = useSearchParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [del, setDel] = useState(false);
  useEffect(() => { if (!sp.toString()) setSp(new URLSearchParams(d.v.params), { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const strip = (x: string) => { const p = new URLSearchParams(x); p.delete('sort'); p.delete('panel'); return p.toString(); };
  const changed = !!sp.toString() && strip(sp.toString()) !== strip(d.v.params);
  const sentence = describeFilters(parseRecordParams(new URLSearchParams(d.v.params)), nightLabel(caseId));
  void db;
  return (
    <>
      <Explorer caseId={caseId} title={d.v.name} sub={<>Saved view {d.v.id} by {d.creator}: {sentence}. {d.v.shared ? 'Shared with all case members.' : 'Visible to you only.'} {changed && <Status s="changed" quiet />}</>}
        extraActions={<>
          {d.mine && changed && <Button onClick={async () => { await records.updateView(caseId, d.v.id, sp.toString()); qc.invalidateQueries({ queryKey: [caseId] }); }}>Update view</Button>}
          {d.mine && !d.v.shared && <Button onClick={async () => { await records.shareView(caseId, d.v.id); qc.invalidateQueries({ queryKey: [caseId, 'view'] }); }}>Share with members</Button>}
          {(d.mine || d.isIo) && <Button kind="text" onClick={() => setDel(true)}>Delete view</Button>}
        </>} />
      {del && <Confirm title={`Delete saved view "${d.v.name}"?`} body={<p>Only the saved filters are removed. Records are not affected.</p>} action="Delete view" onClose={() => setDel(false)} onConfirm={async () => { await records.deleteView(caseId, d.v.id); nav(`/cases/${caseId}/records`); }} />}
    </>
  );
}

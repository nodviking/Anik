// Visual Custom Filter Builder (nested AND/OR bracket groups), Plain-Words Preview, and Save-Filter form.
import { useState } from 'react';
import { FolderPlus, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Button, Banner } from './ui';
import { v5, type FilterCondNode, type FilterFacets, type FilterGroupNode, type SavedFilter, type V5File } from '../lib/v5';
import { type SubjectLike } from './SubjectLabel';
import { t, useLang, type Key } from '../i18n';

const STR_OPS = ['is', 'is_not', 'in', 'contains', 'starts_with', 'is_empty', 'is_not_empty'] as const;
const NUM_OPS = ['is', 'is_not', 'between', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty'] as const;
const DATE_OPS = ['is', 'is_not', 'between', 'before', 'after', 'is_empty', 'is_not_empty'] as const;
const TIME_OPS = ['between', 'is', 'before', 'after'] as const;
const CHOICE_OPS = ['is', 'is_not', 'in'] as const;
const PLACE_OPS = ['contains', 'is', 'is_not', 'starts_with'] as const;

interface FieldMeta {
  id: string;
  labelKey: Key;
  ops: readonly string[];
  placeholder?: string;
}

const FIELDS: FieldMeta[] = [
  { id: 'target', labelKey: 'col.target', ops: STR_OPS, placeholder: '7001100001' },
  { id: 'other', labelKey: 'col.other', ops: STR_OPS, placeholder: '9772650381' },
  { id: 'direction', labelKey: 'col.direction', ops: CHOICE_OPS, placeholder: 'OUT' },
  { id: 'service', labelKey: 'col.service', ops: CHOICE_OPS, placeholder: 'VOICE' },
  { id: 'date', labelKey: 'col.date', ops: DATE_OPS, placeholder: 'DD-MM-YYYY' },
  { id: 'time', labelKey: 'col.time', ops: TIME_OPS, placeholder: '22:00' },
  { id: 'weekday', labelKey: 'flt4.field.weekday', ops: CHOICE_OPS, placeholder: '1' },
  { id: 'duration', labelKey: 'col.duration', ops: NUM_OPS, placeholder: '300' },
  { id: 'tower_place', labelKey: 'flt4.field.tower_place', ops: PLACE_OPS, placeholder: 'Vaishali Nagar' },
  { id: 'cell_first', labelKey: 'col.cell_first', ops: STR_OPS, placeholder: '404-70-1402-21001' },
  { id: 'cell_last', labelKey: 'col.cell_last', ops: STR_OPS, placeholder: '404-70-1402-21002' },
  { id: 'imei', labelKey: 'col.imei', ops: STR_OPS, placeholder: '35461209012345' },
  { id: 'imsi', labelKey: 'col.imsi', ops: STR_OPS, placeholder: '40470' },
  { id: 'roaming', labelKey: 'col.roaming', ops: STR_OPS, placeholder: 'Rajasthan' },
  { id: 'lrn_operator', labelKey: 'col.lrn_operator', ops: STR_OPS },
  { id: 'public_ip', labelKey: 'col.public_ip', ops: STR_OPS, placeholder: '106.0.5.20' },
  { id: 'public_port', labelKey: 'col.public_port', ops: NUM_OPS, placeholder: '443' },
  { id: 'private_ip', labelKey: 'col.private_ip', ops: STR_OPS },
  { id: 'private_port', labelKey: 'col.private_port', ops: NUM_OPS },
  { id: 'dest_ip', labelKey: 'col.dest_ip', ops: STR_OPS },
  { id: 'dest_port', labelKey: 'col.dest_port', ops: NUM_OPS, placeholder: '443' },
  { id: 'bytes_up', labelKey: 'col.bytes_up', ops: NUM_OPS, placeholder: '1024' },
  { id: 'bytes_down', labelKey: 'col.bytes_down', ops: NUM_OPS, placeholder: '1024' },
  { id: 'apn', labelKey: 'col.apn', ops: STR_OPS },
  { id: 'rat', labelKey: 'col.rat', ops: STR_OPS },
  { id: 'connection', labelKey: 'col.connection', ops: STR_OPS },
  { id: 'protocol', labelKey: 'col.protocol', ops: STR_OPS },
  { id: 'file_id', labelKey: 'flt4.field.file_id', ops: CHOICE_OPS },
  { id: 'raw', labelKey: 'flt4.field.raw', ops: ['contains', 'starts_with'] },
  { id: 'damaged', labelKey: 'flt4.field.damaged', ops: ['is'], placeholder: 'true' },
];

export const emptyCondition = (): FilterCondNode => ({ kind: 'cond', field: 'target', operator: 'is', value: '' });
export const emptyGroup = (): FilterGroupNode => ({ kind: 'group', op: 'AND', children: [emptyCondition()] });

function CondRowEditor({
  node,
  subjects,
  files,
  facets,
  onChange,
  onRemove,
}: {
  node: FilterCondNode;
  subjects: readonly SubjectLike[];
  files: readonly V5File[];
  facets?: FilterFacets;
  onChange: (n: FilterCondNode) => void;
  onRemove: () => void;
}) {
  useLang();
  const fmeta = FIELDS.find((f) => f.id === node.field) || FIELDS[0];
  const noVal = node.operator === 'is_empty' || node.operator === 'is_not_empty';
  const listId = `fb-${node.field}`;
  const setField = (nextField: string) => {
    const nextMeta = FIELDS.find((f) => f.id === nextField) || FIELDS[0];
    const nextOp = nextMeta.ops.includes(node.operator) ? node.operator : nextMeta.ops[0];
    onChange({ ...node, field: nextField, operator: nextOp, value: '', value2: undefined });
  };
  return (
    <div className="flt4-cond">
      <select className="input small" style={{ width: 'auto', minWidth: 148 }} aria-label="Field" value={node.field} onChange={(e) => setField(e.target.value)}>
        {FIELDS.map((f) => <option key={f.id} value={f.id}>{t(f.labelKey)}</option>)}
      </select>
      <select className="input small" style={{ width: 'auto', minWidth: 112 }} aria-label="Operator" value={node.operator} onChange={(e) => onChange({ ...node, operator: e.target.value })}>
        {fmeta.ops.map((op) => <option key={op} value={op}>{t(`flt4.op.${op}` as Key)}</option>)}
      </select>
      {!noVal && (
        <>
          <input
            className="input small mono"
            style={{ width: 156 }}
            list={listId}
            placeholder={fmeta.placeholder || ''}
            value={node.value}
            onChange={(e) => onChange({ ...node, value: e.target.value })}
          />
          {node.operator === 'between' && (
            <>
              <span className="small muted">-</span>
              <input
                className="input small mono"
                style={{ width: 136 }}
                placeholder={node.field === 'time' ? '02:00' : fmeta.placeholder || ''}
                value={node.value2 || ''}
                onChange={(e) => onChange({ ...node, value2: e.target.value })}
              />
            </>
          )}
          <datalist id={listId}>
            {(node.field === 'target' || node.field === 'other') && subjects.map((s) => <option key={s.value} value={s.value}>{s.label || s.value}</option>)}
            {node.field === 'direction' && ['OUT', 'IN', 'FWD'].map((x) => <option key={x} value={x} />)}
            {node.field === 'service' && ['VOICE', 'SMS', 'DATA', 'VIDEO'].map((x) => <option key={x} value={x} />)}
            {node.field === 'file_id' && files.filter((f) => f.status === 'imported').map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            {node.field === 'tower_place' && (facets?.towers || []).filter((x) => x.place).slice(0, 30).map((tw) => <option key={tw.cell} value={tw.place} />)}
            {node.field === 'cell_first' && (facets?.towers || []).slice(0, 30).map((tw) => <option key={tw.cell} value={tw.cell}>{tw.place}</option>)}
          </datalist>
        </>
      )}
      <button type="button" className="iconbtn" aria-label={t('flt4.delete')} onClick={onRemove}>
        <Trash2 size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function GroupEditor({
  node,
  depth,
  subjects,
  files,
  facets,
  onChange,
  onRemove,
}: {
  node: FilterGroupNode;
  depth: number;
  subjects: readonly SubjectLike[];
  files: readonly V5File[];
  facets?: FilterFacets;
  onChange: (n: FilterGroupNode) => void;
  onRemove?: () => void;
}) {
  useLang();
  const updateChild = (i: number, next: FilterCondNode | FilterGroupNode) => {
    const ch = [...node.children];
    ch[i] = next;
    onChange({ ...node, children: ch });
  };
  const removeChild = (i: number) => {
    const ch = node.children.filter((_, idx) => idx !== i);
    onChange({ ...node, children: ch });
  };
  return (
    <div className={`flt4-grp${node.op === 'OR' ? ' or' : ''}`}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div className="seg">
          <button type="button" className={node.op === 'AND' ? 'on' : ''} onClick={() => onChange({ ...node, op: 'AND' })}>{t('flt4.and')}</button>
          <button type="button" className={node.op === 'OR' ? 'on' : ''} onClick={() => onChange({ ...node, op: 'OR' })}>{t('flt4.or')}</button>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <Button small icon={<Plus size={13} />} onClick={() => onChange({ ...node, children: [...node.children, emptyCondition()] })}>{t('flt4.addCondition')}</Button>
          {depth < 3 && (
            <Button small icon={<FolderPlus size={13} />} onClick={() => onChange({ ...node, children: [...node.children, { kind: 'group', op: node.op === 'AND' ? 'OR' : 'AND', children: [emptyCondition()] }] })}>
              {t('flt4.addGroup')}
            </Button>
          )}
          {onRemove && (
            <button type="button" className="iconbtn" aria-label={t('flt4.delete')} onClick={onRemove}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {node.children.map((ch, idx) =>
        ch.kind === 'group' ? (
          <GroupEditor
            key={idx}
            node={ch}
            depth={depth + 1}
            subjects={subjects}
            files={files}
            facets={facets}
            onChange={(next) => updateChild(idx, next)}
            onRemove={() => removeChild(idx)}
          />
        ) : (
          <CondRowEditor
            key={idx}
            node={ch}
            subjects={subjects}
            files={files}
            facets={facets}
            onChange={(next) => updateChild(idx, next)}
            onRemove={() => removeChild(idx)}
          />
        ),
      )}
    </div>
  );
}

export function FilterBuilder({
  caseId,
  initialAst,
  subjects,
  files,
  facets,
  currentParams,
  onApplyAst,
  onClearAst,
  onSaved,
}: {
  caseId: string;
  initialAst: FilterGroupNode;
  subjects: readonly SubjectLike[];
  files: readonly V5File[];
  facets?: FilterFacets;
  currentParams: Record<string, string>;
  onApplyAst: (ast: FilterGroupNode) => void;
  onClearAst: () => void;
  onSaved: (f: SavedFilter) => void;
}) {
  useLang();
  const [draft, setDraft] = useState<FilterGroupNode>(initialAst.children.length ? initialAst : emptyGroup());
  const [nlInput, setNlInput] = useState('');
  const [nlBusy, setNlBusy] = useState(false);
  const [nlSummary, setNlSummary] = useState('');
  const [nlErr, setNlErr] = useState('');
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [saveVis, setSaveVis] = useState<'private' | 'team'>('private');
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveErr, setSaveErr] = useState('');

  const previewPlainWords = async () => {
    const q = nlInput.trim();
    if (!q) return;
    setNlBusy(true);
    setNlErr('');
    setNlSummary('');
    try {
      const res = await v5.planFilterText(caseId, q);
      if (res.matched > 0 && res.ast.children.length) {
        setDraft(res.ast);
        setNlSummary(res.summary);
      } else {
        setNlErr(t('flt4.noConditionsMatched'));
      }
    } catch (e) {
      setNlErr((e as Error).message);
    } finally {
      setNlBusy(false);
    }
  };

  const handleSave = async () => {
    const name = saveName.trim();
    if (!name) return;
    setSaveBusy(true);
    setSaveErr('');
    try {
      const hasRules = draft.children.some((c) => c.kind === 'group' || c.value || c.operator === 'is_empty' || c.operator === 'is_not_empty');
      const saved = await v5.saveFilter(caseId, {
        name,
        description: saveDesc.trim(),
        visibility: saveVis,
        params: currentParams,
        ast: hasRules ? draft : { kind: 'group', op: 'AND', children: [] },
      });
      setSaveName('');
      setSaveDesc('');
      setSaveOpen(false);
      onSaved(saved);
    } catch (e) {
      setSaveErr((e as Error).message);
    } finally {
      setSaveBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* Plain-words filter: always previews generated conditions BEFORE applying */}
      <form
        className="flt4-nl-box"
        onSubmit={(e) => { e.preventDefault(); void previewPlainWords(); }}
      >
        <input
          className="input small"
          style={{ flex: 1, minWidth: 240 }}
          placeholder={t('flt4.describePlaceholder')}
          aria-label={t('flt4.describePlaceholder')}
          value={nlInput}
          onChange={(e) => setNlInput(e.target.value)}
        />
        <Button small kind="primary" icon={<Sparkles size={13} />} disabled={nlBusy || !nlInput.trim()} onClick={previewPlainWords}>
          {t('flt4.previewConditions')}
        </Button>
      </form>

      {nlErr && <Banner>{nlErr}</Banner>}
      {nlSummary && (
        <div className="small" style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--lime-soft)', color: 'var(--forest)' }}>
          <strong>{t('flt4.previewNote')}</strong> {nlSummary}
        </div>
      )}

      <GroupEditor node={draft} depth={0} subjects={subjects} files={files} facets={facets} onChange={setDraft} />

      <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 8 }}>
          <Button small kind="primary" onClick={() => onApplyAst(draft)}>{t('flt4.applyRule')}</Button>
          <Button small kind="text" onClick={() => { setDraft(emptyGroup()); setNlSummary(''); onClearAst(); }}>{t('flt4.clearRule')}</Button>
        </div>
        <Button small onClick={() => setSaveOpen((x) => !x)}>{t('flt4.saveCurrent')}</Button>
      </div>

      {saveOpen && (
        <div className="flt4-nl-box">
          <input className="input small" style={{ minWidth: 180 }} placeholder={t('flt4.saveName')} value={saveName} onChange={(e) => setSaveName(e.target.value)} />
          <input className="input small" style={{ flex: 1, minWidth: 160 }} placeholder={t('flt4.saveDesc')} value={saveDesc} onChange={(e) => setSaveDesc(e.target.value)} />
          <select className="input small" style={{ width: 'auto' }} value={saveVis} onChange={(e) => setSaveVis(e.target.value as 'private' | 'team')}>
            <option value="private">{t('flt4.private')}</option>
            <option value="team">{t('flt4.team')}</option>
          </select>
          <Button small kind="primary" disabled={saveBusy || !saveName.trim()} onClick={handleSave}>{t('flt4.saveBtn')}</Button>
          {saveErr && <span className="small" style={{ color: 'var(--danger-ink)' }}>{saveErr}</span>}
        </div>
      )}
    </div>
  );
}

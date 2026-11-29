// Live Margin Scribble & Evidence Highlighter (MarginNotes).
// Non-destructive annotation layer over Analyse & Records routes: Annotate Mode (M), inline popover,
// persistent right-margin bookmark notches, SVG leader lines, and downstream promotion to H2 Boards & I1 Findings.
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bookmark, CheckSquare, Edit3, Pin, Sparkles, Trash2, X } from 'lucide-react';
import {
  MARGIN_TAGS,
  annotationsApi,
  formatIstShort,
  isMarginSupportedPath,
  parseCitations,
  routeCodeFor,
  shortFileLabel,
  type Citation,
  type MarginAnnotation,
  type MarginCreateInput,
  type MarginListResponse,
  type MarginTag,
  type MarginUpdateInput,
} from '../lib/annotations';
import { v5, type V5File } from '../lib/v5';
import { useSession } from '../shells/session';
import { Button, useToast } from './ui';
import { t, useLang, type Key } from '../i18n';

export type { MarginAnnotation, MarginTag, Citation };

export interface AnnotatableSpec {
  kind: MarginAnnotation['targetAnchor']['kind'];
  selectorKey: string;
  label: string;
  citations?: Citation[];
}

export function annotatableProps(spec: AnnotatableSpec) {
  return {
    'data-annotatable': spec.kind,
    'data-selector-key': spec.selectorKey,
    'data-annotate-label': spec.label,
    ...(spec.citations && spec.citations.length ? { 'data-annotate-cites': JSON.stringify(spec.citations) } : {}),
  };
}

interface TargetDraft {
  kind: MarginAnnotation['targetAnchor']['kind'];
  selectorKey: string;
  label: string;
  citations: Citation[];
  rect: DOMRect;
  editing?: MarginAnnotation;
}

interface PositionedTarget {
  selectorKey: string;
  rect: DOMRect;
  annotations: MarginAnnotation[];
}

interface MarginCtxValue {
  caseId: string;
  annotations: MarginAnnotation[];
  datasetVersion: number;
  isLoading: boolean;
  canRead: boolean;
  canWrite: boolean;
  canEditAnnotation: (ann: MarginAnnotation) => boolean;
  annotateMode: boolean;
  setAnnotateMode: (v: boolean | ((prev: boolean) => boolean)) => void;
  toggleAnnotateMode: () => void;
  activeAnnId: string | null;
  setActiveAnnId: (id: string | null) => void;
  openDraftForTarget: (spec: AnnotatableSpec, el?: Element | null) => void;
  openEditDraft: (ann: MarginAnnotation, el?: Element | null) => void;
  createNote: (input: MarginCreateInput) => Promise<MarginAnnotation>;
  updateNote: (id: string, patch: MarginUpdateInput) => Promise<MarginAnnotation>;
  removeNote: (id: string) => Promise<void>;
  promoteNote: (ann: MarginAnnotation, target: 'board' | 'finding') => Promise<void>;
  jumpToAnnotation: (ann: MarginAnnotation) => void;
  fileNames: Record<string, string>;
}

const MarginContext = createContext<MarginCtxValue | null>(null);

export function useMarginAnnotations(): MarginCtxValue | null {
  return useContext(MarginContext);
}

const CARD_WIDTH = 332;

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

interface FloatingBox {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  placement: 'beside-right' | 'beside-left' | 'below' | 'above';
}

function computeFloatingBox(rect: DOMRect, isPopover: boolean): FloatingBox {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_WIDTH, vw - 32);
  const estH = isPopover ? 448 : 324;
  const gap = 14;
  const mainRect = document.querySelector('.main')?.getBoundingClientRect();
  const contentLeft = Math.max(16, mainRect ? Math.round(mainRect.left) : 16);

  if (rect.right + gap + width <= vw - 16) {
    const top = Math.round(clamp(rect.top - 12, 16, Math.max(16, vh - estH - 16)));
    return { left: Math.round(rect.right + gap), top, width, maxHeight: Math.max(220, vh - top - 16), placement: 'beside-right' };
  }
  if (rect.left - gap - width >= contentLeft) {
    const top = Math.round(clamp(rect.top - 12, 16, Math.max(16, vh - estH - 16)));
    return { left: Math.round(rect.left - width - gap), top, width, maxHeight: Math.max(220, vh - top - 16), placement: 'beside-left' };
  }
  const left = Math.round(clamp(rect.right - width, contentLeft, vw - width - 16));
  const spaceBelow = vh - rect.bottom - 18;
  const spaceAbove = rect.top - 18;
  if (spaceBelow >= estH || spaceBelow >= spaceAbove) {
    const top = Math.round(clamp(rect.bottom + 10, 16, Math.max(16, vh - Math.min(estH, Math.max(200, spaceBelow)) - 16)));
    return { left, top, width, maxHeight: Math.max(200, vh - top - 16), placement: 'below' };
  }
  const availAbove = Math.max(200, spaceAbove);
  const heightGuess = Math.min(estH, availAbove);
  const top = Math.round(Math.max(16, rect.top - heightGuess - 10));
  return { left, top, width, maxHeight: Math.max(200, Math.round(rect.top - top - 10)), placement: 'above' };
}

function escapeSelector(val: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(val);
  return val.replace(/["\\]/g, '\\$&');
}

function sameUrl(a: string, b: string): boolean {
  const norm = (u: string) => {
    const [p, qs = ''] = u.split('?');
    const sp = new URLSearchParams(qs);
    const entries = [...sp.entries()].sort(([k1, v1], [k2, v2]) => (k1 === k2 ? v1.localeCompare(v2) : k1.localeCompare(k2)));
    const s = new URLSearchParams(entries).toString();
    return s ? `${p}?${s}` : p;
  };
  return norm(a) === norm(b);
}

export function MarginAnnotationProvider({ caseId, children }: { caseId: string; children: ReactNode }) {
  useLang();
  const session = useSession();
  const loc = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();

  const roles = useMemo(() => session?.roles || [], [session?.roles]);
  const canRead = Boolean(caseId) && roles.some((r) => r === 'IO' || r === 'AN' || r === 'SV' || r === 'RV');
  const hasWriteRole = roles.some((r) => r === 'IO' || r === 'AN');

  const [annotateMode, setAnnotateModeRaw] = useState(false);
  const [draft, setDraft] = useState<TargetDraft | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [activeAnnId, setActiveAnnId] = useState<string | null>(null);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);
  const [positioned, setPositioned] = useState<PositionedTarget[]>([]);
  const [pulseKey, setPulseKey] = useState<string | null>(null);
  const [pendingJump, setPendingJump] = useState<{ selectorKey: string; routeUrl: string; annId: string } | null>(null);
  const hoverTimerRef = useRef<number>(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const listQueryKey = useMemo(() => [caseId, 'margin-annotations'] as const, [caseId]);

  const listQuery = useQuery({
    queryKey: listQueryKey,
    queryFn: () => annotationsApi.list(caseId),
    enabled: canRead,
    retry: false,
  });

  const filesQuery = useQuery({
    queryKey: [caseId, 'v5files'],
    queryFn: () => v5.files(caseId),
    enabled: canRead,
    retry: false,
  });

  const fileNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of (filesQuery.data?.files || []) as V5File[]) {
      map[f.id] = f.name;
    }
    return map;
  }, [filesQuery.data]);

  const latestDatasetVersion = useMemo(() => {
    const fromFiles = (filesQuery.data as { dataset_version?: number } | undefined)?.dataset_version || 0;
    const fromList = listQuery.data?.datasetVersion || 0;
    return Math.max(fromFiles, fromList, 1);
  }, [filesQuery.data, listQuery.data]);

  const annotations = useMemo(() => {
    const raw = listQuery.data?.annotations || [];
    return raw.map((a) => ({
      ...a,
      staleDataset: a.staleDataset || a.datasetVersion < latestDatasetVersion,
    }));
  }, [listQuery.data, latestDatasetVersion]);

  const canWrite = hasWriteRole && (listQuery.data ? listQuery.data.canWrite : true);

  const canEditAnnotation = useCallback(
    (ann: MarginAnnotation) => {
      if (!session) return false;
      if (roles.includes('SV')) return true;
      return canWrite && ann.createdBy.userId === session.officer.id;
    },
    [session, roles, canWrite],
  );

  const setAnnotateMode = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setAnnotateModeRaw((prev) => {
        const val = typeof next === 'function' ? next(prev) : next;
        if (val && !canWrite) return false;
        if (!val) setDraft(null);
        return val;
      });
    },
    [canWrite],
  );

  const toggleAnnotateMode = useCallback(() => {
    setAnnotateMode((prev) => !prev);
  }, [setAnnotateMode]);

  // Reset annotate mode & open cards when switching case
  useEffect(() => {
    setAnnotateModeRaw(false);
    setDraft(null);
    setActiveKey(null);
    setPinnedKey(null);
    setActiveAnnId(null);
  }, [caseId]);

  // Exit annotate mode if navigating away from supported Analyse / Records views
  useEffect(() => {
    if (!isMarginSupportedPath(loc.pathname)) {
      setAnnotateModeRaw(false);
      setDraft(null);
    }
    setActiveKey(null);
    setPinnedKey(null);
  }, [loc.pathname]);

  // Reflect data-annotate-mode on body / root for CSS styling
  useEffect(() => {
    if (annotateMode && canWrite) {
      document.documentElement.setAttribute('data-annotate-mode', 'true');
    } else {
      document.documentElement.removeAttribute('data-annotate-mode');
    }
    return () => {
      document.documentElement.removeAttribute('data-annotate-mode');
    };
  }, [annotateMode, canWrite]);

  // Global keyboard shortcut: M toggles Annotate Mode on supported pages; Escape closes popover or exits Annotate Mode
  useEffect(() => {
    if (!canRead) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!target?.isContentEditable;

      if (e.key === 'Escape') {
        if (draft) {
          e.preventDefault();
          setDraft(null);
          return;
        }
        if (pinnedKey || activeKey) {
          setPinnedKey(null);
          setActiveKey(null);
          setActiveAnnId(null);
          return;
        }
        if (annotateMode) {
          e.preventDefault();
          setAnnotateModeRaw(false);
          return;
        }
      }

      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === 'm' || e.key === 'M') && canWrite && isMarginSupportedPath(loc.pathname)) {
        e.preventDefault();
        setAnnotateMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canRead, canWrite, annotateMode, draft, pinnedKey, activeKey, loc.pathname, setAnnotateMode]);

  // Mutations with optimistic updates
  const createMut = useMutation({
    mutationFn: (input: MarginCreateInput) => annotationsApi.create(caseId, input),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: listQueryKey });
      const prev = qc.getQueryData<MarginListResponse>(listQueryKey);
      const optimistic: MarginAnnotation = {
        id: `ann_opt_${Date.now()}`,
        caseId,
        datasetVersion: latestDatasetVersion,
        routeCode: input.routeCode,
        routeUrl: input.routeUrl,
        targetAnchor: input.targetAnchor,
        ...(input.tag ? { tag: input.tag } : {}),
        noteText: input.noteText.trim(),
        showLeaderLine: input.showLeaderLine,
        createdBy: {
          userId: session?.officer.id || '',
          name: session?.officer.name || '',
          role: roles.includes('IO') ? 'IO' : 'AN',
        },
        createdAtIst: new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 19) + '+05:30',
        staleDataset: false,
      };
      qc.setQueryData<MarginListResponse>(listQueryKey, (old) => ({
        annotations: [optimistic, ...(old?.annotations || [])],
        datasetVersion: old?.datasetVersion || latestDatasetVersion,
        canWrite: old?.canWrite ?? true,
      }));
      return { prev, optimisticId: optimistic.id };
    },
    onSuccess: (created, _vars, ctx) => {
      qc.setQueryData<MarginListResponse>(listQueryKey, (old) => ({
        annotations: [created, ...(old?.annotations || []).filter((a) => a.id !== ctx?.optimisticId && a.id !== created.id)],
        datasetVersion: old?.datasetVersion || latestDatasetVersion,
        canWrite: old?.canWrite ?? true,
      }));
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(listQueryKey, ctx.prev);
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: MarginUpdateInput }) => annotationsApi.update(caseId, id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: listQueryKey });
      const prev = qc.getQueryData<MarginListResponse>(listQueryKey);
      qc.setQueryData<MarginListResponse>(listQueryKey, (old) =>
        old
          ? {
              ...old,
              annotations: old.annotations.map((a) => {
                if (a.id !== id) return a;
                const next: MarginAnnotation = { ...a };
                if (patch.noteText !== undefined) next.noteText = patch.noteText.trim();
                if (patch.clearTag || patch.tag === null) delete next.tag;
                else if (patch.tag !== undefined) next.tag = patch.tag;
                if (patch.showLeaderLine !== undefined) next.showLeaderLine = patch.showLeaderLine;
                return next;
              }),
            }
          : old,
      );
      return { prev };
    },
    onSuccess: (updated) => {
      qc.setQueryData<MarginListResponse>(listQueryKey, (old) =>
        old ? { ...old, annotations: old.annotations.map((a) => (a.id === updated.id ? updated : a)) } : old,
      );
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(listQueryKey, ctx.prev);
    },
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => annotationsApi.remove(caseId, id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: listQueryKey });
      const prev = qc.getQueryData<MarginListResponse>(listQueryKey);
      qc.setQueryData<MarginListResponse>(listQueryKey, (old) =>
        old ? { ...old, annotations: old.annotations.filter((a) => a.id !== id) } : old,
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(listQueryKey, ctx.prev);
    },
  });

  const createNote = useCallback((input: MarginCreateInput) => createMut.mutateAsync(input), [createMut]);
  const updateNote = useCallback((id: string, patch: MarginUpdateInput) => updateMut.mutateAsync({ id, patch }), [updateMut]);
  const removeNote = useCallback(
    async (id: string) => {
      await removeMut.mutateAsync(id);
      if (activeAnnId === id) {
        setActiveAnnId(null);
        setPinnedKey(null);
        setActiveKey(null);
      }
    },
    [removeMut, activeAnnId],
  );

  const promoteNote = useCallback(
    async (ann: MarginAnnotation, target: 'board' | 'finding') => {
      try {
        const res = await annotationsApi.promote(caseId, ann.id, target);
        if (target === 'board') {
          await qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] });
          if (res.boardId) await qc.invalidateQueries({ queryKey: [caseId, 'v5board', res.boardId] });
          toast(
            <span className="row" style={{ gap: 10 }}>
              <span>{t('mn.pinnedOk')}</span>
              <Link to={res.url}>{t('mn.openBoard')}</Link>
            </span>,
          );
        } else {
          await qc.invalidateQueries({ queryKey: [caseId, 'v5findings'] });
          await qc.invalidateQueries({ queryKey: [caseId, 'v5overview'] });
          toast(
            <span className="row" style={{ gap: 10 }}>
              <span>{t('mn.promotedOk')}</span>
              <Link to={res.url}>{t('mn.openFindings')}</Link>
            </span>,
          );
        }
      } catch (e) {
        toast((e as Error).message);
      }
    },
    [caseId, qc, toast],
  );

  const openDraftForTarget = useCallback(
    (spec: AnnotatableSpec, el?: Element | null) => {
      if (!canWrite) return;
      const targetEl = el || document.querySelector(`[data-selector-key="${escapeSelector(spec.selectorKey)}"]`);
      const rect = targetEl ? targetEl.getBoundingClientRect() : new DOMRect(window.innerWidth - 400, 180, 300, 44);
      setPinnedKey(null);
      setActiveKey(null);
      setDraft({
        kind: spec.kind,
        selectorKey: spec.selectorKey,
        label: spec.label,
        citations: spec.citations || [],
        rect,
      });
    },
    [canWrite],
  );

  const openEditDraft = useCallback(
    (ann: MarginAnnotation, el?: Element | null) => {
      if (!canEditAnnotation(ann)) return;
      const targetEl = el || document.querySelector(`[data-selector-key="${escapeSelector(ann.targetAnchor.selectorKey)}"]`);
      const rect = targetEl ? targetEl.getBoundingClientRect() : new DOMRect(window.innerWidth - 400, 180, 300, 44);
      setPinnedKey(null);
      setActiveKey(null);
      setDraft({
        kind: ann.targetAnchor.kind,
        selectorKey: ann.targetAnchor.selectorKey,
        label: ann.targetAnchor.label,
        citations: ann.targetAnchor.citations,
        rect,
        editing: ann,
      });
    },
    [canEditAnnotation],
  );

  // Capture-phase click & keyboard selection when Annotate Mode is active
  useEffect(() => {
    if (!annotateMode || !canWrite) return;
    const handlePick = (el: Element) => {
      const key = el.getAttribute('data-selector-key') || '';
      if (!key) return;
      const kindAttr = el.getAttribute('data-annotatable') as MarginAnnotation['targetAnchor']['kind'] | null;
      const kind: MarginAnnotation['targetAnchor']['kind'] =
        kindAttr === 'chart-mark' || kindAttr === 'tower' || kindAttr === 'range' ? kindAttr : 'row';
      const label = el.getAttribute('data-annotate-label') || el.textContent?.trim().slice(0, 100) || key;
      const citations = parseCitations(el.getAttribute('data-annotate-cites'));
      openDraftForTarget({ kind, selectorKey: key, label, citations }, el);
    };

    const onClickCapture = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (target.closest('[data-margin-ui]')) return;
      const annotatable = target.closest('[data-annotatable][data-selector-key]');
      if (!annotatable) return;
      e.preventDefault();
      e.stopPropagation();
      handlePick(annotatable);
    };

    const onKeyCapture = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target as Element | null;
      if (!target || target.closest('[data-margin-ui]')) return;
      const annotatable = target.closest('[data-annotatable][data-selector-key]');
      if (!annotatable) return;
      e.preventDefault();
      e.stopPropagation();
      handlePick(annotatable);
    };

    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('keydown', onKeyCapture, true);
    return () => {
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('keydown', onKeyCapture, true);
    };
  }, [annotateMode, canWrite, openDraftForTarget]);

  // Group annotations by selectorKey for quick DOM lookup
  const annsByKey = useMemo(() => {
    const map = new Map<string, MarginAnnotation[]>();
    for (const a of annotations) {
      const list = map.get(a.targetAnchor.selectorKey);
      if (list) list.push(a);
      else map.set(a.targetAnchor.selectorKey, [a]);
    }
    return map;
  }, [annotations]);

  // Track visible annotated elements and recalculate rects on ResizeObserver, scroll, and DOM mutations
  const recomputePositions = useCallback(() => {
    if (!canRead) {
      setPositioned([]);
      return;
    }
    const allAnnotatable = document.querySelectorAll('[data-annotatable][data-selector-key]');
    const next: PositionedTarget[] = [];
    const seenKeys = new Set<string>();
    allAnnotatable.forEach((el) => {
      const key = el.getAttribute('data-selector-key') || '';
      const list = annsByKey.get(key);
      if (list && list.length > 0) {
        el.setAttribute('data-annotated', 'true');
        const rect = el.getBoundingClientRect();
        const scrollBox = el.closest('.list-ruled[style*="overflow"]');
        const clipRect = scrollBox ? scrollBox.getBoundingClientRect() : null;
        const inScrollClip = !clipRect || (rect.bottom >= clipRect.top && rect.top <= clipRect.bottom);
        if (rect.width > 0 && rect.height > 0 && rect.bottom >= 0 && rect.top <= window.innerHeight && inScrollClip && !seenKeys.has(key)) {
          seenKeys.add(key);
          next.push({ selectorKey: key, rect, annotations: list });
        }
      } else {
        el.removeAttribute('data-annotated');
      }
      if (pulseKey && key === pulseKey) {
        el.setAttribute('data-jump-pulse', 'true');
      } else {
        el.removeAttribute('data-jump-pulse');
      }
    });
    setPositioned(next);

    // Also keep draft rect fresh if target moved/scrolled
    setDraft((prev) => {
      if (!prev) return prev;
      const el = document.querySelector(`[data-selector-key="${escapeSelector(prev.selectorKey)}"]`);
      if (!el) return prev;
      const r = el.getBoundingClientRect();
      if (
        Math.abs(r.top - prev.rect.top) < 1 &&
        Math.abs(r.left - prev.rect.left) < 1 &&
        Math.abs(r.width - prev.rect.width) < 1 &&
        Math.abs(r.height - prev.rect.height) < 1
      ) {
        return prev;
      }
      return { ...prev, rect: r };
    });
  }, [canRead, annsByKey, pulseKey]);

  useEffect(() => {
    if (!canRead) return;
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        recomputePositions();
      });
    };

    recomputePositions();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    const mainEl = document.querySelector('.main') || document.body;
    ro?.observe(mainEl);
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(schedule) : null;
    mo?.observe(mainEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-selector-key'] });
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [canRead, recomputePositions, loc.pathname, loc.search]);

  // Close pinned card when clicking outside
  useEffect(() => {
    if (!pinnedKey) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest('[data-margin-ui]')) return;
      setPinnedKey(null);
      setActiveKey(null);
      setActiveAnnId(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [pinnedKey]);

  // Jump & restore handler
  const jumpToAnnotation = useCallback(
    (ann: MarginAnnotation) => {
      setDraft(null);
      setAnnotateModeRaw(false);
      setPendingJump({ selectorKey: ann.targetAnchor.selectorKey, routeUrl: ann.routeUrl, annId: ann.id });
      const curFull = loc.pathname + loc.search;
      if (!sameUrl(curFull, ann.routeUrl)) {
        nav(ann.routeUrl);
      }
    },
    [loc.pathname, loc.search, nav],
  );

  // Fulfill pendingJump once target route & DOM node appear
  useEffect(() => {
    if (!pendingJump) return;
    const curFull = loc.pathname + loc.search;
    if (!sameUrl(curFull, pendingJump.routeUrl)) return;

    let done = false;
    const tryScroll = () => {
      if (done) return false;
      const el = document.querySelector(`[data-selector-key="${escapeSelector(pendingJump.selectorKey)}"]`);
      if (!el) return false;
      done = true;
      const reduceMotion =
        document.documentElement.dataset.motion === 'reduce' ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
      el.setAttribute('data-jump-pulse', 'true');
      setPulseKey(pendingJump.selectorKey);
      setPinnedKey(pendingJump.selectorKey);
      setActiveKey(pendingJump.selectorKey);
      setActiveAnnId(pendingJump.annId);
      window.setTimeout(() => {
        recomputePositions();
      }, 220);
      window.setTimeout(() => {
        setPulseKey((cur) => (cur === pendingJump.selectorKey ? null : cur));
      }, 2400);
      setPendingJump(null);
      return true;
    };

    if (tryScroll()) return;
    const mainEl = document.querySelector('.main') || document.body;
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => {
      if (tryScroll()) mo?.disconnect();
    }) : null;
    mo?.observe(mainEl, { childList: true, subtree: true });
    const timer = window.setInterval(() => {
      if (tryScroll()) window.clearInterval(timer);
    }, 180);
    const giveUp = window.setTimeout(() => {
      mo?.disconnect();
      window.clearInterval(timer);
      setPendingJump(null);
    }, 12000);
    return () => {
      mo?.disconnect();
      window.clearInterval(timer);
      window.clearTimeout(giveUp);
    };
  }, [pendingJump, loc.pathname, loc.search, recomputePositions]);

  const openKey = pinnedKey || activeKey;
  const openPos = useMemo(() => positioned.find((p) => p.selectorKey === openKey) || null, [positioned, openKey]);
  const openAnns = useMemo(() => openPos?.annotations || [], [openPos]);
  const selectedOpenAnn = useMemo(
    () => openAnns.find((a) => a.id === activeAnnId) || openAnns[0] || null,
    [openAnns, activeAnnId],
  );

  // Leader lines calculation (supports side-by-side, left-docked, and non-obscuring right-margin arcs)
  const leaderLines = useMemo(() => {
    const lines: { id: string; d: string; x1: number; y1: number; active: boolean }[] = [];
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;

    const addActiveCurve = (id: string, rect: DOMRect, box: FloatingBox) => {
      const y1 = Math.round(clamp(rect.top + Math.min(rect.height / 2, 22), 8, window.innerHeight - 8));
      if (box.placement === 'beside-right') {
        const x1 = Math.round(rect.right - 2);
        const x2 = box.left;
        const y2 = box.top + 26;
        const mx = Math.round((x1 + x2) / 2);
        lines.push({ id, d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`, x1, y1, active: true });
      } else if (box.placement === 'beside-left') {
        const x1 = Math.round(rect.left + 2);
        const x2 = box.left + box.width;
        const y2 = box.top + 26;
        const mx = Math.round((x1 + x2) / 2);
        lines.push({ id, d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`, x1, y1, active: true });
      } else {
        const x1 = Math.round(Math.min(vw - 10, rect.right));
        const x2 = box.left + box.width;
        const y2 = box.placement === 'below' ? box.top + 24 : box.top + Math.min(box.maxHeight - 24, 220);
        const cx = Math.round(Math.min(vw - 4, Math.max(x1, x2) + 20));
        lines.push({ id, d: `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`, x1, y1, active: true });
      }
    };

    if (draft) {
      addActiveCurve('draft-leader', draft.rect, computeFloatingBox(draft.rect, true));
    }
    for (const pos of positioned) {
      const hasLeader = pos.annotations.some((a) => a.showLeaderLine);
      if (!hasLeader) continue;
      const isOpen = openPos?.selectorKey === pos.selectorKey;
      if (isOpen && selectedOpenAnn?.showLeaderLine) {
        addActiveCurve(`open-${pos.selectorKey}`, pos.rect, computeFloatingBox(pos.rect, false));
      } else {
        const y1 = Math.round(clamp(pos.rect.top + Math.min(pos.rect.height / 2, 22), 14, window.innerHeight - 14));
        const edgeX = Math.round(Math.min(vw - 14, pos.rect.right));
        lines.push({
          id: `rest-${pos.selectorKey}`,
          d: `M ${edgeX} ${y1 - 8} Q ${edgeX + 7} ${y1} ${edgeX} ${y1 + 8}`,
          x1: edgeX,
          y1,
          active: false,
        });
      }
    }
    return lines;
  }, [draft, positioned, openPos, selectedOpenAnn]);

  const ctxValue: MarginCtxValue = useMemo(
    () => ({
      caseId,
      annotations,
      datasetVersion: latestDatasetVersion,
      isLoading: listQuery.isLoading,
      canRead,
      canWrite,
      canEditAnnotation,
      annotateMode,
      setAnnotateMode,
      toggleAnnotateMode,
      activeAnnId,
      setActiveAnnId,
      openDraftForTarget,
      openEditDraft,
      createNote,
      updateNote,
      removeNote,
      promoteNote,
      jumpToAnnotation,
      fileNames,
    }),
    [
      caseId,
      annotations,
      latestDatasetVersion,
      listQuery.isLoading,
      canRead,
      canWrite,
      canEditAnnotation,
      annotateMode,
      setAnnotateMode,
      toggleAnnotateMode,
      activeAnnId,
      openDraftForTarget,
      openEditDraft,
      createNote,
      updateNote,
      removeNote,
      promoteNote,
      jumpToAnnotation,
      fileNames,
    ],
  );

  return (
    <MarginContext.Provider value={ctxValue}>
      {children}

      {/* Pointer-events-none SVG leader line overlay */}
      {canRead && leaderLines.length > 0 && (
        <svg className="margin-leader-svg" aria-hidden="true">
          {leaderLines.map((ln) => (
            <g key={ln.id} className={ln.active ? 'margin-leader active' : 'margin-leader'}>
              <path d={ln.d} fill="none" />
              {ln.active && <circle cx={ln.x1} cy={ln.y1} r={3.5} />}
            </g>
          ))}
        </svg>
      )}

      {/* Persistent right-edge bookmark badges for annotated elements currently in view */}
      {canRead &&
        positioned.map((pos) => {
          const top = clamp(pos.rect.top + Math.min(6, Math.max(0, (pos.rect.height - 22) / 2)), 8, window.innerHeight - 36);
          const left = clamp(pos.rect.right + 28, 44, window.innerWidth - 6);
          const count = pos.annotations.length;
          const isOpen = openPos?.selectorKey === pos.selectorKey;
          const first = pos.annotations[0];
          return (
            <button
              key={pos.selectorKey}
              type="button"
              data-margin-ui="badge"
              className={`margin-bookmark-pill ${isOpen ? 'on' : ''}`}
              style={{ top, left }}
              aria-label={t('mn.badgeLabel', { label: first.targetAnchor.label })}
              aria-expanded={isOpen}
              onMouseEnter={() => {
                window.clearTimeout(hoverTimerRef.current);
                setActiveKey(pos.selectorKey);
                setActiveAnnId(first.id);
              }}
              onMouseLeave={() => {
                if (pinnedKey === pos.selectorKey) return;
                hoverTimerRef.current = window.setTimeout(() => {
                  setActiveKey((cur) => (cur === pos.selectorKey ? null : cur));
                }, 280);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (pinnedKey === pos.selectorKey) {
                  setPinnedKey(null);
                  setActiveKey(null);
                  setActiveAnnId(null);
                } else {
                  setPinnedKey(pos.selectorKey);
                  setActiveKey(pos.selectorKey);
                  setActiveAnnId(first.id);
                }
              }}
            >
              <Bookmark size={12} aria-hidden="true" />
              <span className="mono">{count}</span>
            </button>
          );
        })}

      {/* Floating Saved Margin Note Card in margin gutter / adjacent to target */}
      {canRead && openPos && selectedOpenAnn && !draft && (() => {
        const box = computeFloatingBox(openPos.rect, false);
        return (
        <div
          ref={cardRef}
          data-margin-ui="card"
          role="dialog"
          aria-label={selectedOpenAnn.targetAnchor.label}
          className="margin-floating-card"
          style={{
            top: box.top,
            left: box.left,
            width: box.width,
            maxHeight: box.maxHeight,
          }}
          onMouseEnter={() => window.clearTimeout(hoverTimerRef.current)}
          onMouseLeave={() => {
            if (pinnedKey === openPos.selectorKey) return;
            hoverTimerRef.current = window.setTimeout(() => {
              setActiveKey((cur) => (cur === openPos.selectorKey ? null : cur));
            }, 280);
          }}
        >
          <div className="margin-card-head">
            <div className="margin-card-meta">
              <strong>{selectedOpenAnn.createdBy.name}</strong>
              <span className="tag mono">{selectedOpenAnn.createdBy.role}</span>
              <span className="small muted mono">{formatIstShort(selectedOpenAnn.createdAtIst)}</span>
              {selectedOpenAnn.updatedAtIst && <span className="small muted">({t('mn.edited')})</span>}
            </div>
            <button
              type="button"
              className="iconbtn"
              style={{ width: 28, height: 28 }}
              aria-label={t('ui.close')}
              onClick={() => {
                setPinnedKey(null);
                setActiveKey(null);
                setActiveAnnId(null);
              }}
            >
              <X size={14} />
            </button>
          </div>

          {openAnns.length > 1 && (
            <div className="margin-multi-tabs">
              {openAnns.map((a, idx) => (
                <button
                  key={a.id}
                  type="button"
                  className={`chip ${a.id === selectedOpenAnn.id ? 'on' : ''}`}
                  onClick={() => setActiveAnnId(a.id)}
                >
                  #{idx + 1} {a.tag || a.createdBy.role}
                </button>
              ))}
            </div>
          )}

          <div className="margin-card-target small muted">{selectedOpenAnn.targetAnchor.label}</div>

          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {selectedOpenAnn.tag && (
              <span className="tag acc">{t(`mn.tag.${selectedOpenAnn.tag}` as Key)}</span>
            )}
            {selectedOpenAnn.staleDataset && (
              <span className="margin-stale-badge">
                <AlertTriangle size={12} aria-hidden="true" />
                {t('mn.staleBadge')}
              </span>
            )}
          </div>

          <p className="margin-card-body" data-data>
            {selectedOpenAnn.noteText}
          </p>

          {selectedOpenAnn.targetAnchor.citations.length > 0 && (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {selectedOpenAnn.targetAnchor.citations.map((c, idx) => (
                <Link
                  key={`${c.fileId}:${c.row}:${idx}`}
                  className="cite"
                  to={`/cases/${caseId}/records?files=${encodeURIComponent(c.fileId)}&line=${c.row}`}
                  onClick={() => {
                    setPinnedKey(null);
                    setActiveKey(null);
                  }}
                >
                  {t('mn.lineCite', { file: shortFileLabel(c.fileId, fileNames), row: c.row })}
                </Link>
              ))}
            </div>
          )}

          <div className="margin-card-actions">
            {canWrite && (
              <>
                <Button small icon={<Pin size={13} />} onClick={() => void promoteNote(selectedOpenAnn, 'board')}>
                  {t('mn.pinBoard')}
                </Button>
                <Button
                  small
                  icon={<CheckSquare size={13} />}
                  disabled={!selectedOpenAnn.targetAnchor.citations.length}
                  why={t('mn.promoteNeedCite')}
                  onClick={() => void promoteNote(selectedOpenAnn, 'finding')}
                >
                  {t('mn.promoteFinding')}
                </Button>
              </>
            )}
            {canEditAnnotation(selectedOpenAnn) && (
              <div className="row" style={{ gap: 4, marginLeft: 'auto' }}>
                <button
                  type="button"
                  className="iconbtn"
                  style={{ width: 30, height: 30 }}
                  aria-label={t('mn.edit')}
                  title={t('mn.edit')}
                  onClick={() => openEditDraft(selectedOpenAnn)}
                >
                  <Edit3 size={14} />
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  style={{ width: 30, height: 30, color: 'var(--danger)' }}
                  aria-label={t('mn.delete')}
                  title={t('mn.delete')}
                  onClick={() => void removeNote(selectedOpenAnn.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Inline Margin Popover (Create / Edit note) */}
      {canRead && draft && (
        <MarginPopover
          ref={popoverRef}
          caseId={caseId}
          draft={draft}
          fileNames={fileNames}
          routeCode={routeCodeFor(loc.pathname)}
          routeUrl={loc.pathname + loc.search}
          onClose={() => setDraft(null)}
          onCreate={createNote}
          onUpdate={updateNote}
        />
      )}
    </MarginContext.Provider>
  );
}

const MarginPopover = forwardRef<
  HTMLDivElement,
  {
    caseId: string;
    draft: TargetDraft;
    fileNames: Record<string, string>;
    routeCode: string;
    routeUrl: string;
    onClose: () => void;
    onCreate: (input: MarginCreateInput) => Promise<MarginAnnotation>;
    onUpdate: (id: string, patch: MarginUpdateInput) => Promise<MarginAnnotation>;
  }
>(function MarginPopover({ caseId, draft, fileNames, routeCode, routeUrl, onClose, onCreate, onUpdate }, ref) {
  useLang();
  const editing = draft.editing;
  const [tag, setTag] = useState<MarginTag | undefined>(editing?.tag);
  const [noteText, setNoteText] = useState(editing?.noteText || '');
  const [showLeaderLine, setShowLeaderLine] = useState(editing ? editing.showLeaderLine : true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    taRef.current?.focus();
  }, [draft.selectorKey, editing?.id]);

  const submit = async () => {
    const trimmed = noteText.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErr(null);
    try {
      if (editing) {
        await onUpdate(editing.id, {
          noteText: trimmed,
          tag: tag ?? null,
          clearTag: !tag,
          showLeaderLine,
        });
      } else {
        await onCreate({
          routeCode,
          routeUrl,
          targetAnchor: {
            kind: draft.kind,
            selectorKey: draft.selectorKey,
            label: draft.label,
            citations: draft.citations,
          },
          ...(tag ? { tag } : {}),
          noteText: trimmed,
          showLeaderLine,
        });
      }
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const box = computeFloatingBox(draft.rect, true);

  return (
    <div
      ref={ref}
      data-margin-ui="popover"
      role="dialog"
      aria-label={editing ? t('mn.editTitle') : t('mn.addTitle')}
      className="margin-floating-card margin-popover"
      style={{ top: box.top, left: box.left, width: box.width, maxHeight: box.maxHeight }}
    >
      <div className="margin-card-head">
        <span className="row" style={{ gap: 6 }}>
          <Sparkles size={14} style={{ color: 'var(--accent)' }} aria-hidden="true" />
          <strong style={{ fontSize: 13 }}>{editing ? t('mn.editTitle') : t('mn.addTitle')}</strong>
        </span>
        <button type="button" className="iconbtn" style={{ width: 28, height: 28 }} aria-label={t('ui.close')} onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      {/* Auto-captured context header */}
      <div className="margin-context-box">
        <div className="small" style={{ fontWeight: 600 }} data-data>
          {draft.label}
        </div>
        {draft.citations.length > 0 && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {draft.citations.map((c, idx) => (
              <Link
                key={`${c.fileId}:${c.row}:${idx}`}
                className="cite"
                to={`/cases/${caseId}/records?files=${encodeURIComponent(c.fileId)}&line=${c.row}`}
                onClick={onClose}
              >
                {t('mn.lineCite', { file: shortFileLabel(c.fileId, fileNames), row: c.row })}
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Quick tag pills */}
      <div>
        <div className="small muted" style={{ marginBottom: 4 }}>
          {t('mn.tagOptional')}
        </div>
        <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
          {MARGIN_TAGS.map((tg) => {
            const on = tag === tg;
            return (
              <button
                key={tg}
                type="button"
                className={`chip ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={() => setTag(on ? undefined : tg)}
              >
                {t(`mn.tag.${tg}` as Key)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Note textarea */}
      <div>
        <div className="row-between" style={{ marginBottom: 4 }}>
          <label htmlFor="margin-note-input" className="small" style={{ fontWeight: 600 }}>
            {t('mn.noteLabel')}
          </label>
          <span className="small muted mono">{t('mn.charsLeft', { n: noteText.length })}</span>
        </div>
        <textarea
          id="margin-note-input"
          ref={taRef}
          className="input"
          rows={2}
          maxLength={280}
          style={{ minHeight: 52, padding: '6px 9px' }}
          placeholder={t('mn.notePlaceholder')}
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void submit();
            }
          }}
        />
      </div>

      {/* Leader line toggle */}
      <label className="check small" style={{ minHeight: 22, alignItems: 'center' }}>
        <input type="checkbox" checked={showLeaderLine} onChange={(e) => setShowLeaderLine(e.target.checked)} />
        <span>{t('mn.leaderToggle')}</span>
      </label>

      {err && (
        <p className="small" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>
          {err}
        </p>
      )}

      <div className="margin-popover-footer">
        <span className="muted mono margin-shortcut-hint">{t('mn.shortcutHint')}</span>
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap', marginLeft: 'auto' }}>
          <Button small onClick={onClose}>
            {t('mn.cancel')}
          </Button>
          <button
            type="button"
            className="btn small margin-save-btn"
            disabled={busy || !noteText.trim()}
            onClick={() => void submit()}
          >
            {busy ? t('mn.saving') : t('mn.save')}
          </button>
        </div>
      </div>
    </div>
  );
});

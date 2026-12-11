import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Columns2,
  Contrast,
  Crosshair,
  FileCode2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Ruler,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildPreloadedDicomVolume,
  calculateRecistDistanceMm,
  CLINICAL_WINDOW_PRESETS,
  intensityUnit,
  parseDicomPart10Buffer,
  renderSliceToRgba,
  sampleLineMeanHu,
  storedValueToHu,
  type DicomSeriesVolume,
} from '../lib/dicomEngine';
import { evaluateRecistResponse } from '../lib/clinicalRules';
import { FORM_CONTROL, FORM_LABEL } from '../lib/access';
import { api } from '../services/api';
import type {
  AiDicomImpressionResult,
  DicomFileMeta,
  ImagingAnnotation,
  PatientCase,
  PresenterSyncState,
} from '../types';
import { AI_DISCLAIMER } from './AiAssistPanel';
import { CLINICAL_SPRING, SlidingHighlight, SpringModal } from './MotionPrimitives';
import { useToast } from './ToastProvider';

type ViewerTool = 'probe' | 'wl' | 'ruler';
type ParsedDicom = ReturnType<typeof parseDicomPart10Buffer>;

const seriesKeyOf = (f: DicomFileMeta) => f.seriesUid ?? 'unknown';
// Stored and freshly uploaded series share one id, so measurements stay attached to their series across reloads.
const storedSeriesId = (caseId: string, key: string) => `STORED-${caseId}-${key}`;
const normaliseId = (value: string) => value.toLowerCase().replace(/[\s-]+/g, '');
const SYNTHETIC_NOTICE = "Synthetic demonstration series. Not the patient's study.";
const SYNTHETIC_SAVE_HELP = "Upload the patient's study to save measurements.";

// Files that share a SeriesInstanceUID are one series; the viewer shows one series at a time.
function groupBySeries(files: DicomFileMeta[]) {
  const groups = new Map<string, { key: string; label: string; files: DicomFileMeta[] }>();
  for (const f of files) {
    const key = seriesKeyOf(f);
    const group = groups.get(key) ?? { key, label: f.seriesLabel ?? 'Unlabelled series', files: [] };
    group.files.push(f);
    groups.set(key, group);
  }
  return [...groups.values()];
}

// Slice order: InstanceNumber, else SliceLocation, else file order (Array.sort is stable, so ties keep file order).
function buildUploadedVolume(parsed: ParsedDicom[], seriesId: string): DicomSeriesVolume {
  const sorted = [...parsed];
  if (sorted.every((p) => p.slice.instanceNumber !== null)) {
    sorted.sort((a, b) => (a.slice.instanceNumber ?? 0) - (b.slice.instanceNumber ?? 0));
  } else if (sorted.every((p) => p.slice.sliceLocationMm !== null)) {
    sorted.sort((a, b) => (a.slice.sliceLocationMm ?? 0) - (b.slice.sliceLocationMm ?? 0));
  }
  const first = sorted[0];
  return {
    seriesId,
    studyDescription: first.studyDescription,
    seriesDescription: first.seriesDescription,
    modality: first.modality,
    patientName: first.patientName,
    patientId: first.patientId,
    studyDate: first.studyDate,
    institution: first.institution,
    isUploadedDicom: true,
    calibrated: sorted.every((p) => p.slice.calibrated),
    defaultWindowCenter: first.slice.defaultWindowCenter,
    defaultWindowWidth: first.slice.defaultWindowWidth,
    slices: sorted.map((p) => p.slice),
  };
}

interface DicomViewerProps {
  clinician: import('../types').Clinician | null;
  patientCase: PatientCase;
  annotations: ImagingAnnotation[];
  onAnnotationAdded: (annotation: ImagingAnnotation) => void;
  onAnnotationDeleted: (annotationId: string) => void;
  externalSync?: PresenterSyncState | null;
  followPresenter?: boolean;
  onBroadcastSync?: (state: {
    sliceIndex: number;
    windowCenter: number;
    windowWidth: number;
  }) => void;
  compact?: boolean;
  /** True while the viewer stays mounted but is hidden (another dossier tab is open); pauses cine. */
  suspended?: boolean;
}

interface DraftMeasurement {
  /** The slice the line was drawn on; a draft never follows the viewer to another slice. */
  sliceIndex: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthMm: number;
  meanHu: number;
}

export function DicomViewer({
  clinician,
  patientCase,
  annotations,
  onAnnotationAdded,
  onAnnotationDeleted,
  externalSync,
  followPresenter = false,
  onBroadcastSync,
  compact = false,
  suspended = false,
}: DicomViewerProps) {
  const { pushToast } = useToast();
  const canEdit = clinician?.specialty === 'Diagnostic Radiology' && clinician.accessApproved && !patientCase.archivedAt && !patientCase.consensus;
  const preloadedCurrent = useMemo(
    () =>
      buildPreloadedDicomVolume(
        patientCase.dicomPreset,
        patientCase.mrn,
        patientCase.patientInitials,
        false,
      ),
    [patientCase.dicomPreset, patientCase.mrn, patientCase.patientInitials],
  );

  const preloadedPrior = useMemo(
    () =>
      buildPreloadedDicomVolume(
        patientCase.dicomPreset,
        patientCase.mrn,
        patientCase.patientInitials,
        true,
      ),
    [patientCase.dicomPreset, patientCase.mrn, patientCase.patientInitials],
  );

  const [uploadedVolume, setUploadedVolume] = useState<DicomSeriesVolume | null>(null);
  const [activeSource, setActiveSource] = useState<'current' | 'uploaded'>('current');
  const [comparePrior, setComparePrior] = useState(false);

  const activeVolume = activeSource === 'uploaded' && uploadedVolume ? uploadedVolume : preloadedCurrent;
  const isSynthetic = !activeVolume.isUploadedDicom;
  const intensity = intensityUnit(activeVolume.modality);
  // The prior baseline is synthetic, so it is never shown beside an uploaded series.
  const showPrior = comparePrior && isSynthetic;

  const [sliceIndex, setSliceIndex] = useState(11);
  const [windowCenter, setWindowCenter] = useState(activeVolume.defaultWindowCenter);
  const [windowWidth, setWindowWidth] = useState(activeVolume.defaultWindowWidth);
  const [zoom, setZoom] = useState(1);
  const [invert, setInvert] = useState(false);
  const [tool, setTool] = useState<ViewerTool>('probe');
  const [cinePlaying, setCinePlaying] = useState(false);

  useEffect(() => {
    if (!canEdit) {
      if (tool === 'ruler') setTool('probe');
      setDraftRuler(null);
    }
  }, [canEdit, tool]);
  const [showTags, setShowTags] = useState(false);

  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; hu: number } | null>(null);
  const [draftRuler, setDraftRuler] = useState<DraftMeasurement | null>(null);
  // A ref, not state: the first pointermove can arrive before the pointerdown render is flushed.
  const dragStartRef = useRef<{ x: number; y: number; wc: number; ww: number } | null>(null);

  const [annotLabel, setAnnotLabel] = useState('');
  const [annotType, setAnnotType] = useState<ImagingAnnotation['lesionType']>('Target (RECIST)');
  const [savingAnnot, setSavingAnnot] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [storedFiles, setStoredFiles] = useState<DicomFileMeta[]>([]);
  const [seriesKey, setSeriesKey] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const storedFilesRef = useRef<DicomFileMeta[]>([]);
  // The series key whose slices are on screen right now; the load effect skips a key that is already shown.
  const loadedSeriesKeyRef = useRef<string | null>(null);
  const caseIdRef = useRef(patientCase.id);
  const seriesGroups = useMemo(() => groupBySeries(storedFiles), [storedFiles]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  // The impression is kept with the slice and source it was requested for, not the live viewer state.
  const [aiResult, setAiResult] = useState<{
    impression: AiDicomImpressionResult;
    slice: number;
    synthetic: boolean;
  } | null>(null);
  const aiImpression = aiResult?.impression ?? null;
  const aiRequestRef = useRef(0);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const priorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wheelAreaRef = useRef<HTMLDivElement | null>(null);

  // Ask the server what imaging this case holds, then pick the biggest series to show first.
  // Every clinician therefore sees the same stored series, and a reload keeps it.
  useEffect(() => {
    let active = true;
    caseIdRef.current = patientCase.id;
    loadedSeriesKeyRef.current = null;
    setUploadedVolume(null);
    setActiveSource('current');
    setUploadStatus(null);
    setUploadError(null);
    setUploading(false);
    setLoadingSeries(false);
    storedFilesRef.current = [];
    setStoredFiles([]);
    setSeriesKey(null);

    api
      .getDicomFiles(patientCase.id)
      .then(({ files }) => {
        if (!active || files.length === 0) return;
        storedFilesRef.current = files;
        setStoredFiles(files);
        const biggest = groupBySeries(files).reduce((best, g) => (g.files.length >= best.files.length ? g : best));
        setSeriesKey(biggest.key);
      })
      .catch((err) => {
        if (active) {
          setUploadError(
            `Stored imaging could not be loaded: ${err instanceof Error ? err.message : 'unknown error'}`,
          );
        }
      });
    return () => {
      active = false;
    };
  }, [patientCase.id]);

  // Download and decode the selected series (again after an upload, so the view always matches what is stored).
  useEffect(() => {
    if (!seriesKey) return;
    if (loadedSeriesKeyRef.current === seriesKey) {
      // Already on screen (for example the user switched back while another series was still loading).
      setLoadingSeries(false);
      setUploadStatus((s) => (s?.startsWith('Loading ') ? null : s));
      return;
    }
    let active = true;
    const files = storedFilesRef.current.filter((f) => seriesKeyOf(f) === seriesKey);
    if (files.length === 0) return;
    const previousKey = loadedSeriesKeyRef.current;

    const load = async () => {
      try {
        setUploadError(null);
        setLoadingSeries(true);
        setUploadStatus(`Loading ${files.length} stored slice(s) from the server...`);
        const parsed: ParsedDicom[] = new Array(files.length);
        let next = 0;
        const worker = async () => {
          while (active && next < files.length) {
            const i = next++;
            const buffer = await api.downloadDicomFile(files[i].id);
            parsed[i] = parseDicomPart10Buffer(buffer, files[i].filename);
          }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
        if (!active) return;
        const vol = buildUploadedVolume(parsed, storedSeriesId(patientCase.id, seriesKey));
        loadedSeriesKeyRef.current = seriesKey;
        setUploadedVolume(vol);
        setActiveSource('uploaded');
        setUploadStatus(
          `Loaded ${vol.slices.length} stored slice(s) from the server — ${vol.modality} (${vol.seriesDescription}).`,
        );
      } catch (err) {
        if (!active) return;
        setUploadStatus(previousKey ? 'Still showing the previously loaded series.' : null);
        setUploadError(
          `Stored imaging could not be loaded: ${err instanceof Error ? err.message : 'unknown error'}`,
        );
        // Put the dropdown back on the series that is still on screen.
        if (previousKey) setSeriesKey(previousKey);
      } finally {
        if (active) setLoadingSeries(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [patientCase.id, seriesKey, reloadTick]);

  // Reset viewport when switching patient case or series source
  useEffect(() => {
    const mid = Math.min(Math.floor(activeVolume.slices.length / 2), activeVolume.slices.length - 1);
    setSliceIndex(mid);
    setWindowCenter(activeVolume.defaultWindowCenter);
    setWindowWidth(activeVolume.defaultWindowWidth);
    setZoom(1);
    setInvert(false);
    setDraftRuler(null);
    setAiResult(null);
    setAiError(null);
    setAiLoading(false);
    // Leaving this series (or the case, or unmounting) drops any AI response still in flight for it.
    return () => {
      aiRequestRef.current += 1;
    };
  }, [activeVolume]);

  // A draft ruler belongs to the slice it was drawn on.
  useEffect(() => {
    setDraftRuler((d) => (d && d.sliceIndex !== sliceIndex ? null : d));
  }, [sliceIndex]);

  // Apply Presenter Sync when following another clinician in a Live Board Room
  useEffect(() => {
    if (!followPresenter || !externalSync || externalSync.caseId !== patientCase.id) return;
    const clamped = Math.max(0, Math.min(activeVolume.slices.length - 1, externalSync.sliceIndex));
    setSliceIndex(clamped);
    setWindowCenter(externalSync.windowCenter);
    setWindowWidth(externalSync.windowWidth);
  }, [followPresenter, externalSync, patientCase.id, activeVolume.slices.length]);

  // Cine playback loop (never while a measurement is being drawn, and never while the viewer is hidden)
  useEffect(() => {
    if (!cinePlaying) return;
    if (suspended || draftRuler) {
      setCinePlaying(false);
      return;
    }
    const timer = setInterval(() => {
      setSliceIndex((prev) => (prev + 1) % activeVolume.slices.length);
    }, 180);
    return () => clearInterval(timer);
  }, [cinePlaying, suspended, draftRuler, activeVolume.slices.length]);

  const currentSlice = activeVolume.slices[Math.min(sliceIndex, activeVolume.slices.length - 1)];
  const priorSlice = preloadedPrior.slices[Math.min(sliceIndex, preloadedPrior.slices.length - 1)];

  const recistSummary = useMemo(
    () => evaluateRecistResponse(patientCase.baselineSumMm, annotations),
    [patientCase.baselineSumMm, annotations],
  );

  // Render primary DICOM canvas + calibrated RECIST overlays
  useEffect(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas || !currentSlice) return;
    canvas.width = currentSlice.cols;
    canvas.height = currentSlice.rows;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rgba = renderSliceToRgba(currentSlice, windowCenter, windowWidth, invert);
    const imgData = new ImageData(new Uint8ClampedArray(rgba), currentSlice.cols, currentSlice.rows);
    ctx.putImageData(imgData, 0, 0);

    // Draw saved annotations on this slice of this series (a measurement from another series never lands here)
    const sliceAnnots = annotations.filter(
      (a) => a.sliceIndex === sliceIndex && a.seriesId === activeVolume.seriesId,
    );
    for (const a of sliceAnnots) {
      ctx.save();
      ctx.strokeStyle = a.lesionType === 'Target (RECIST)' ? '#38BDF8' : '#F59E0B';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      ctx.lineTo(a.x2, a.y2);
      ctx.stroke();

      // End ticks
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(a.x1, a.y1, 2.5, 0, Math.PI * 2);
      ctx.arc(a.x2, a.y2, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Compact label tag
      ctx.font = '600 10px "JetBrains Mono", monospace';
      const txt = `${a.lengthMm.toFixed(1)}mm`;
      const tx = Math.min(currentSlice.cols - 48, Math.max(4, (a.x1 + a.x2) / 2 - 18));
      const ty = Math.max(14, Math.min(a.y1, a.y2) - 6);
      ctx.fillStyle = 'rgba(5, 7, 11, 0.8)';
      ctx.fillRect(tx - 3, ty - 10, txt.length * 6.4 + 6, 13);
      ctx.fillStyle = '#38BDF8';
      ctx.fillText(txt, tx, ty);
      ctx.restore();
    }

    // Draw active draft ruler (only on the slice it was drawn on)
    if (draftRuler && draftRuler.sliceIndex === sliceIndex) {
      ctx.save();
      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 2]);
      ctx.beginPath();
      ctx.moveTo(draftRuler.x1, draftRuler.y1);
      ctx.lineTo(draftRuler.x2, draftRuler.y2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#22C55E';
      ctx.beginPath();
      ctx.arc(draftRuler.x1, draftRuler.y1, 3, 0, Math.PI * 2);
      ctx.arc(draftRuler.x2, draftRuler.y2, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 10px "JetBrains Mono", monospace';
      const txt = `${draftRuler.lengthMm.toFixed(1)}${currentSlice.calibrated ? 'mm' : 'px'} (${draftRuler.meanHu} ${intensity})`;
      const tx = Math.min(currentSlice.cols - 95, Math.max(4, draftRuler.x2 + 6));
      const ty = Math.max(14, draftRuler.y2 - 6);
      ctx.fillStyle = 'rgba(5, 7, 11, 0.85)';
      ctx.fillRect(tx - 3, ty - 10, txt.length * 6.2 + 6, 13);
      ctx.fillStyle = '#4ADE80';
      ctx.fillText(txt, tx, ty);
      ctx.restore();
    }
  }, [currentSlice, windowCenter, windowWidth, invert, annotations, sliceIndex, draftRuler, activeVolume.seriesId, intensity]);

  // Render prior comparison canvas when side-by-side mode is enabled
  useEffect(() => {
    if (!showPrior) return;
    const canvas = priorCanvasRef.current;
    if (!canvas || !priorSlice) return;
    canvas.width = priorSlice.cols;
    canvas.height = priorSlice.rows;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rgba = renderSliceToRgba(priorSlice, windowCenter, windowWidth, invert);
    const imgData = new ImageData(new Uint8ClampedArray(rgba), priorSlice.cols, priorSlice.rows);
    ctx.putImageData(imgData, 0, 0);
  }, [showPrior, priorSlice, windowCenter, windowWidth, invert]);

  // x/y snap to the nearest pixel edge (line drawing); px/py are the pixel the pointer is inside (HU probe).
  const getCanvasPixelCoords = useCallback(
    (e: PointerEvent<HTMLCanvasElement>): { x: number; y: number; px: number; py: number } => {
      const canvas = mainCanvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      if (!rect || !rect.width || !rect.height || !currentSlice) return { x: 0, y: 0, px: 0, py: 0 };
      const fx = (e.clientX - rect.left) * (currentSlice.cols / rect.width);
      const fy = (e.clientY - rect.top) * (currentSlice.rows / rect.height);
      const clampX = (v: number) => Math.min(currentSlice.cols - 1, Math.max(0, v));
      const clampY = (v: number) => Math.min(currentSlice.rows - 1, Math.max(0, v));
      return {
        x: clampX(Math.round(fx)),
        y: clampY(Math.round(fy)),
        px: clampX(Math.floor(fx)),
        py: clampY(Math.floor(fy)),
      };
    },
    [currentSlice],
  );

  const probeAt = (pos: { px: number; py: number }) => {
    const raw = currentSlice.pixelData[pos.py * currentSlice.cols + pos.px] ?? 0;
    const hu = Math.round(storedValueToHu(raw, currentSlice.rescaleSlope, currentSlice.rescaleIntercept));
    setHoverInfo({ x: pos.px, y: pos.py, hu });
  };

  const handleCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!currentSlice || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = getCanvasPixelCoords(e);
    probeAt(pos);
    dragStartRef.current = { x: e.clientX, y: e.clientY, wc: windowCenter, ww: windowWidth };
    if (tool === 'ruler') {
      setDraftRuler({
        sliceIndex,
        x1: pos.x,
        y1: pos.y,
        x2: pos.x,
        y2: pos.y,
        lengthMm: 0,
        meanHu: sampleLineMeanHu(currentSlice, pos.x, pos.y, pos.x, pos.y),
      });
    }
  };

  const handleCanvasPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!currentSlice) return;
    const pos = getCanvasPixelCoords(e);
    probeAt(pos);

    const start = dragStartRef.current;
    if (!start) return;

    if (tool === 'wl') {
      setWindowWidth(Math.max(20, Math.round(start.ww + (e.clientX - start.x) * 4)));
      setWindowCenter(Math.round(start.wc - (e.clientY - start.y) * 3));
    } else if (tool === 'ruler') {
      setDraftRuler((d) =>
        d && {
          ...d,
          x2: pos.x,
          y2: pos.y,
          lengthMm: calculateRecistDistanceMm(d.x1, d.y1, pos.x, pos.y, currentSlice.pixelSpacingMm),
          meanHu: sampleLineMeanHu(currentSlice, d.x1, d.y1, pos.x, pos.y),
        },
      );
    }
  };

  const handleCanvasPointerEnd = (e: PointerEvent<HTMLCanvasElement>) => {
    dragStartRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const handleCanvasPointerLeave = (e: PointerEvent<HTMLCanvasElement>) => {
    // A finger lifting also "leaves"; keep the last touch reading on screen.
    if (e.pointerType === 'mouse') setHoverInfo(null);
  };

  // React attaches wheel handlers as passive, so preventDefault (stop the page scrolling while scrubbing)
  // only works from a native non-passive listener.
  useEffect(() => {
    const el = wheelAreaRef.current;
    if (!el) return;
    const lastSlice = activeVolume.slices.length - 1;
    const onWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 1 : -1;
      setSliceIndex((prev) => Math.max(0, Math.min(lastSlice, prev + delta)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [activeVolume.slices.length]);

  const handleDicomFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || uploading) return;
    // Copy first: the input is cleared right after this call returns.
    const list = Array.from(files);
    // Everything below is bound to the case the files were picked for; once the viewer moves to another case
    // the upload still finishes, but no result is applied to the new case's screen.
    const caseId = patientCase.id;
    const mrn = patientCase.mrn;
    const board = patientCase.organBoard;
    const stale = () => caseIdRef.current !== caseId;
    setUploading(true);
    setUploadError(null);
    setUploadStatus(null);

    try {
      let vol: DicomSeriesVolume;
      let localKey: string;
      let singleSeries: boolean;
      try {
        const parsedSlices: ParsedDicom[] = [];
        for (let i = 0; i < list.length; i++) {
          const buffer = await list[i].arrayBuffer();
          parsedSlices.push(parseDicomPart10Buffer(buffer, list[i].name));
        }
        localKey = parsedSlices[0].seriesUid ?? 'unknown';
        singleSeries = parsedSlices.every((p) => (p.seriesUid ?? 'unknown') === localKey);
        vol = buildUploadedVolume(parsedSlices, storedSeriesId(caseId, localKey));
      } catch (err) {
        if (!stale()) setUploadError(err instanceof Error ? err.message : 'Unable to parse uploaded DICOM files.');
        return;
      }
      if (stale()) return;

      const loadedMessage = `Loaded ${vol.slices.length} real DICOM slice(s) — ${vol.modality} (${vol.seriesDescription}).`;
      setUploadedVolume(vol);
      setActiveSource('uploaded');
      setUploadStatus(loadedMessage);
      pushToast({
        title: `Loaded ${vol.slices.length} DICOM slice(s)`,
        description: `${vol.modality} · ${vol.seriesDescription}`,
        variant: 'success',
        organBoard: board,
      });

      // Keep a copy on the server so the series is still there after a reload and for the rest of the board.
      let stored = 0;
      try {
        for (const file of list) {
          if (!stale()) setUploadStatus(`${loadedMessage} Storing on the server: ${stored} of ${list.length}...`);
          await api.uploadDicomFile(caseId, file, stored + 1, list.length);
          stored += 1;
        }
        const filesBefore = storedFilesRef.current;
        const { files: all } = await api.getDicomFiles(caseId);
        pushToast({
          title: `Stored ${stored} DICOM file(s)`,
          description: `Available to clinicians with access to ${mrn}.`,
          variant: 'success',
          organBoard: board,
        });
        if (stale()) return;
        const knownIds = new Set(filesBefore.map((f) => f.id));
        const knownKeys = new Set(filesBefore.map(seriesKeyOf));
        const added = all.filter((f) => !knownIds.has(f.id));
        storedFilesRef.current = all;
        setStoredFiles(all);
        setUploadStatus(`${loadedMessage} Stored ${stored} file(s) on the server.`);
        if (added.length > 0) {
          const addedKey = seriesKeyOf(added[0]);
          // The screen already shows exactly what was stored when this upload created one new series by itself:
          // reloading would only reset the slice, window/level, zoom and any draft measurement.
          const localIsStored =
            singleSeries && addedKey === localKey && !knownKeys.has(addedKey) && added.every((f) => seriesKeyOf(f) === addedKey);
          loadedSeriesKeyRef.current = localIsStored ? addedKey : null;
          setSeriesKey(addedKey);
          if (!localIsStored) setReloadTick((t) => t + 1);
        }
      } catch (err) {
        if (stale()) return;
        setUploadStatus(loadedMessage);
        setUploadError(
          `Viewing locally, but server storage stopped after ${stored} of ${list.length} file(s): ${
            err instanceof Error ? err.message : 'unknown error'
          }`,
        );
      }
    } finally {
      if (!stale()) setUploading(false);
    }
  };

  const handleDeleteStored = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const { deleted } = await api.deleteDicomFiles(patientCase.id);
      loadedSeriesKeyRef.current = null;
      setUploadedVolume(null);
      setActiveSource('current');
      storedFilesRef.current = [];
      setStoredFiles([]);
      setSeriesKey(null);
      setUploadStatus(null);
      setUploadError(null);
      setDeleteOpen(false);
      pushToast({
        title: `Deleted ${deleted} stored DICOM file(s)`,
        description: `${patientCase.mrn} is back on the preloaded series.`,
        variant: 'info',
        organBoard: patientCase.organBoard,
      });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete the stored series.');
    } finally {
      setDeleting(false);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleDicomFiles(e.target.files);
    e.target.value = '';
  };

  const handleSaveAnnotation = async () => {
    if (!draftRuler || !canSaveDraft) return;
    setSavingAnnot(true);
    try {
      const label =
        annotLabel.trim() ||
        `Target Lesion S${draftRuler.sliceIndex + 1} (${draftRuler.lengthMm.toFixed(1)} mm)`;
      const { annotation } = await api.saveAnnotation(patientCase.id, {
        seriesId: activeVolume.seriesId,
        sliceIndex: draftRuler.sliceIndex,
        label,
        lesionType: annotType,
        x1: draftRuler.x1,
        y1: draftRuler.y1,
        x2: draftRuler.x2,
        y2: draftRuler.y2,
        lengthMm: draftRuler.lengthMm,
        meanHu: draftRuler.meanHu,
      });
      onAnnotationAdded(annotation);
      setDraftRuler(null);
      setAnnotLabel('');
      pushToast({
        title: 'RECIST measurement saved',
        description: `${annotation.label} (${annotation.lengthMm.toFixed(1)} mm) persisted to chart.`,
        variant: 'success',
        organBoard: patientCase.organBoard,
      });
    } catch (err) {
      pushToast({
        title: 'Measurement not saved',
        description: err instanceof Error ? err.message : 'Unable to save this measurement.',
        variant: 'warning',
        organBoard: patientCase.organBoard,
      });
    } finally {
      setSavingAnnot(false);
    }
  };

  const handleDeleteAnnotation = async (id: string) => {
    try {
      await api.deleteAnnotation(id);
    } catch (err) {
      pushToast({
        title: 'Measurement not removed',
        description: err instanceof Error ? err.message : 'Unable to remove this measurement.',
        variant: 'warning',
        organBoard: patientCase.organBoard,
      });
      return;
    }
    onAnnotationDeleted(id);
    pushToast({
      title: 'Measurement removed',
      description: 'Lesion caliper removed from patient chart.',
      variant: 'info',
      organBoard: patientCase.organBoard,
    });
  };

  const handleRunAiDicomAssist = async () => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    // Bound to the slice, series and case at click time; a response that arrives after any of them changed is dropped.
    const requestToken = ++aiRequestRef.current;
    const requestedSlice = sliceIndex;
    const requestedSynthetic = isSynthetic;
    setAiLoading(true);
    setAiError(null);
    try {
      const snapshotBase64 = canvas.toDataURL('image/png');
      const { impression } = await api.aiDicomAssist({
        caseId: patientCase.id,
        snapshotBase64,
        sliceMeta: {
          modality: activeVolume.modality,
          sliceIndex: requestedSlice,
          totalSlices: activeVolume.slices.length,
          windowCenter,
          windowWidth,
          seriesDescription: activeVolume.seriesDescription,
        },
      });
      if (requestToken !== aiRequestRef.current) return;
      setAiResult({ impression, slice: requestedSlice, synthetic: requestedSynthetic });
    } catch (err) {
      if (requestToken !== aiRequestRef.current) return;
      setAiError(err instanceof Error ? err.message : 'Unable to run AI slice impression assist.');
    } finally {
      if (requestToken === aiRequestRef.current) setAiLoading(false);
    }
  };

  const toolLabel = tool === 'probe' ? `${intensity} Probe` : tool === 'wl' ? 'W/L Drag' : 'RECIST Ruler';
  const lengthUnit = currentSlice.calibrated ? 'mm' : 'px';
  // Only a measurement the user dragged out on a calibrated, real study can reach the chart.
  const saveBlockedReason = isSynthetic
    ? SYNTHETIC_SAVE_HELP
    : !currentSlice.calibrated
      ? 'This series has no PixelSpacing, so lengths are in pixels and cannot be saved to the chart.'
      : null;
  const canSaveDraft = Boolean(canEdit && draftRuler && draftRuler.lengthMm > 0 && !saveBlockedReason);
  const patientIdMismatch =
    activeVolume.isUploadedDicom &&
    (activeVolume.patientId === null || normaliseId(activeVolume.patientId) !== normaliseId(patientCase.mrn));
  const sameSeries = (a: ImagingAnnotation) => a.seriesId === activeVolume.seriesId;
  const statusIsBusy = uploading || loadingSeries || Boolean(uploadError);

  return (
    <div className="space-y-4">
      {/* PACS Diagnostic Toolbar */}
      <div className="p-3 rounded-lg bg-panel border border-hairline flex flex-wrap items-center justify-between gap-2.5">
        <div data-tour="dicom-toolbar" className="flex flex-wrap items-center gap-1.5">
          {/* Primary PACS Interaction Tools with Gliding Spring Indicator */}
          <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-900">
            {(
              [
                { id: 'probe', label: `${intensity} Probe`, Icon: Crosshair },
                { id: 'wl', label: 'Window/Level', Icon: Contrast },
                ...(canEdit ? [{ id: 'ruler' as const, label: 'RECIST Ruler', Icon: Ruler }] : []),
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = tool === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTool(id)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'text-ink'
                      : 'text-ink-muted hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <SlidingHighlight
                      layoutId={`dicom-tool-${compact ? 'compact' : 'full'}`}
                      className="bg-white dark:bg-slate-800 shadow-xs"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Viewport Actions */}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(1))))}
            aria-label="Zoom in DICOM viewport"
            className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(1))))}
            aria-label="Zoom out DICOM viewport"
            className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={invert}
            onClick={() => setInvert((v) => !v)}
            className={`px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap ${
              invert
                ? 'border-blue-600 text-blue-700 dark:border-sky-400 dark:text-sky-300 bg-blue-50 dark:bg-sky-500/10'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Invert
          </button>
          <button
            type="button"
            onClick={() => setCinePlaying((p) => !p)}
            disabled={Boolean(draftRuler) && !cinePlaying}
            title={draftRuler ? 'Save or discard the measurement before playing cine.' : undefined}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
          >
            {cinePlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{cinePlaying ? 'Pause Cine' : 'Cine Loop'}</span>
          </button>
          <button
            type="button"
            aria-pressed={showPrior}
            aria-disabled={!isSynthetic}
            title={!isSynthetic ? 'The prior is a synthetic demonstration baseline, so it is not shown beside an uploaded series.' : undefined}
            onClick={() => {
              if (isSynthetic) setComparePrior((v) => !v);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap ${
              !isSynthetic ? 'opacity-50 cursor-not-allowed ' : ''
            }${
              showPrior
                ? 'border-blue-600 text-blue-700 dark:border-sky-400 dark:text-sky-300 bg-blue-50 dark:bg-sky-500/10'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Compare Prior</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setWindowCenter(activeVolume.defaultWindowCenter);
              setWindowWidth(activeVolume.defaultWindowWidth);
              setZoom(1);
              setInvert(false);
            }}
            aria-label="Reset window level and zoom"
            className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right Controls: Real .dcm Upload, Tags, AI Slice Assist, Broadcast */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".dcm,application/dicom"
            multiple
            onChange={handleFileInputChange}
            className="hidden"
          />
          <button
            type="button"
            hidden={!canEdit} disabled={uploading} onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{uploading ? 'Uploading...' : 'Upload .DCM Files'}</span>
          </button>
          {seriesGroups.length > 1 && (
            <>
              <label htmlFor="stored-series" className="sr-only">
                Stored series
              </label>
              <select
                id="stored-series"
                value={seriesKey ?? ''}
                onChange={(e) => setSeriesKey(e.target.value)}
                className="px-3 py-1.5 rounded-md text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
              >
                {seriesGroups.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label} ({g.files.length})
                  </option>
                ))}
              </select>
            </>
          )}
          {canEdit && clinician?.boards.includes(patientCase.organBoard) && storedFiles.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Stored Series</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowTags((s) => !s)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>DICOM Tags</span>
          </button>
          {onBroadcastSync && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                onBroadcastSync({ sliceIndex, windowCenter, windowWidth });
                pushToast({
                  title: `Broadcasted Slice ${sliceIndex + 1} to Board`,
                  description: `Synced WW ${windowWidth} / WL ${windowCenter} to connected specialists.`,
                  variant: 'info',
                  organBoard: patientCase.organBoard,
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sync Slice to Board</span>
            </motion.button>
          )}
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={handleRunAiDicomAssist}
            hidden={clinician?.specialty !== 'Diagnostic Radiology'} disabled={aiLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold whitespace-nowrap disabled:opacity-50 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{aiLoading ? 'Analysing Slice...' : 'AI Slice Assist'}</span>
          </motion.button>
        </div>
      </div>

      {/* Upload Feedback */}
      {uploadError && (
        <div role="alert" className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {uploadError}
        </div>
      )}
      {uploadStatus && (
        <div
          role="status"
          className={`p-3 rounded-md border text-xs flex items-center justify-between gap-2 ${
            statusIsBusy
              ? 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-ink-muted'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <span>{uploadStatus}</span>
          <button
            type="button"
            onClick={() => setActiveSource(activeSource === 'uploaded' ? 'current' : 'uploaded')}
            className="underline font-medium"
          >
            {activeSource === 'uploaded' ? 'Switch back to the demonstration series' : 'View uploaded series'}
          </button>
        </div>
      )}
      {patientIdMismatch && (
        <p role="status" className="text-[11px] text-amber-700 dark:text-amber-400">
          {activeVolume.patientId === null
            ? 'Series PatientID is not recorded. Confirm this is the correct study.'
            : 'Series PatientID does not match this case MRN. Confirm this is the correct study.'}
        </p>
      )}

      {/* Main Split Stage: Obsidian Diagnostic Viewport + Right Clinical Sidecar */}
      <div className={`grid grid-cols-1 ${compact ? 'xl:grid-cols-12' : 'lg:grid-cols-12'} gap-4`}>
        {/* Left/Center: Diagnostic Black PACS Viewport */}
        <div className={`${compact ? 'xl:col-span-8' : 'lg:col-span-8'} flex flex-col rounded-lg bg-[#05070B] border border-slate-800 overflow-hidden`}>
          {/* Window/Level Preset Bar */}
          <div data-tour="dicom-presets" className="px-3 py-2 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2 bg-[#090D16] text-xs">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] font-mono text-slate-400 mr-1">W/L Presets:</span>
              {CLINICAL_WINDOW_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setWindowCenter(preset.windowCenter);
                    setWindowWidth(preset.windowWidth);
                  }}
                  className="px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="font-mono text-[11px] tabular-nums text-sky-400">
              WW: {windowWidth} · WL: {windowCenter} · Zoom: {Math.round(zoom * 100)}%
            </div>
          </div>

          {/* Canvas Container (Mouse Wheel Scrubbing) */}
          <div
            ref={wheelAreaRef}
            data-tour="dicom-viewport"
            className={`relative flex-1 min-h-[380px] ${compact ? 'h-[400px]' : 'h-[470px]'} bg-[#05070B] grid ${
              showPrior ? 'grid-cols-2 divide-x divide-slate-800' : 'grid-cols-1'
            } select-none overflow-hidden`}
          >
            {/* Primary Study Viewport (size container: the canvas box is sized from the image ratio, see canvas style) */}
            <div className="relative flex items-center justify-center overflow-hidden p-6 [container-type:size]">
              {/* Top-Left DICOM Patient Overlay (study and series lines are secondary and hide on narrow screens) */}
              <div className="pointer-events-none absolute top-3 left-3 right-28 z-10 font-mono text-[11px] leading-tight text-slate-300 space-y-0.5">
                <div className="truncate font-semibold text-white">
                  {activeVolume.patientId ?? 'ID not recorded'} · {activeVolume.patientName}
                </div>
                <div className="hidden sm:block truncate text-slate-400">{activeVolume.studyDescription}</div>
                <div className="hidden sm:block truncate text-slate-400">{activeVolume.seriesDescription}</div>
              </div>

              {/* Top-Right Modality & Date */}
              <div className="pointer-events-none absolute top-3 right-3 z-10 font-mono text-[11px] leading-tight text-right text-slate-300 space-y-0.5 tabular-nums">
                <div className="text-sky-400 font-semibold">
                  {activeVolume.modality}
                  {isSynthetic ? ' AXIAL' : ''}
                </div>
                <div className="hidden sm:block">{activeVolume.studyDate}</div>
                <div>
                  Im: {sliceIndex + 1}/{activeVolume.slices.length}
                </div>
              </div>

              <canvas
                ref={mainCanvasRef}
                data-testid="dicom-main-canvas"
                role="img"
                aria-label={`Slice ${sliceIndex + 1} of ${activeVolume.slices.length}, ${activeVolume.seriesDescription}. Active tool: ${toolLabel}.`}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerEnd}
                onPointerCancel={handleCanvasPointerEnd}
                onLostPointerCapture={handleCanvasPointerEnd}
                onPointerLeave={handleCanvasPointerLeave}
                style={{
                  transform: `scale(${zoom})`,
                  aspectRatio: `${currentSlice.cols} / ${currentSlice.rows}`,
                  width: `min(100cqw, calc(100cqh * ${currentSlice.cols} / ${currentSlice.rows}))`,
                }}
                className={`shrink-0 touch-none ${tool === 'wl' ? 'cursor-ew-resize' : 'cursor-crosshair'}`}
              />

              {/* Bottom-Left HUD: series notices, slice location, spacing and probe reading */}
              <div className="pointer-events-none absolute bottom-3 left-3 right-3 sm:right-36 z-10 font-mono text-[11px] tabular-nums text-slate-300 space-y-0.5">
                {isSynthetic && <div className="text-amber-300">{SYNTHETIC_NOTICE}</div>}
                {!currentSlice.calibrated && (
                  <div className="text-amber-300">Uncalibrated: no PixelSpacing, lengths are shown in px.</div>
                )}
                <div>
                  <span className="hidden sm:inline">
                    Loc: {currentSlice.sliceLocationMm === null ? 'Not recorded' : `${currentSlice.sliceLocationMm.toFixed(1)} mm`}
                    <span className="mx-2 text-slate-600">|</span>
                  </span>
                  <span>
                    Spacing:{' '}
                    {currentSlice.calibrated
                      ? `${currentSlice.pixelSpacingMm[0]}×${currentSlice.pixelSpacingMm[1]} mm`
                      : 'Not recorded'}
                  </span>
                  {hoverInfo && (
                    <>
                      <span className="mx-2 text-slate-600">|</span>
                      <span className="text-sky-400">
                        ({hoverInfo.x}, {hoverInfo.y}) {hoverInfo.hu} {intensity}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Bottom-Right Tool Marker */}
              <div className="pointer-events-none absolute bottom-3 right-3 z-10 hidden sm:block font-mono text-[11px] text-slate-400">
                Tool: {toolLabel}
              </div>
            </div>

            {/* Prior Baseline Comparison Viewport */}
            {showPrior && (
              <div className="relative flex items-center justify-center overflow-hidden p-3 bg-[#05070B] [container-type:size]">
                <div className="pointer-events-none absolute top-3 left-3 z-10 font-mono text-[11px] leading-tight text-amber-300 space-y-0.5">
                  <div className="font-semibold">Baseline prior comparison</div>
                  <div className="text-slate-400">{preloadedPrior.studyDate}</div>
                </div>
                <canvas
                  ref={priorCanvasRef}
                  data-testid="dicom-prior-canvas"
                  style={{
                    transform: `scale(${zoom})`,
                    aspectRatio: '1 / 1',
                    width: 'min(100cqw, 100cqh)',
                  }}
                  className="shrink-0"
                />
                <div className="pointer-events-none absolute bottom-3 left-3 z-10 font-mono text-[11px] tabular-nums text-slate-400">
                  Synced Slice {sliceIndex + 1}/{preloadedPrior.slices.length}
                </div>
              </div>
            )}
          </div>

          {/* Slice Scrubber Rail */}
          <div className="px-4 py-2.5 bg-[#090D16] border-t border-slate-800 flex items-center gap-3">
            <label htmlFor="dicom-slice-slider" className="text-xs font-mono text-slate-300 whitespace-nowrap tabular-nums">
              Slice {sliceIndex + 1} / {activeVolume.slices.length}
            </label>
            <input
              id="dicom-slice-slider"
              type="range"
              min={0}
              max={activeVolume.slices.length - 1}
              value={sliceIndex}
              onChange={(e) => setSliceIndex(Number(e.target.value))}
              className="flex-1 accent-sky-400"
            />
          </div>
        </div>

        {/* Right Sidecar: RECIST 1.1 Tracker, Draft Save, Saved Annotations & DICOM Tags */}
        <div className={`${compact ? 'xl:col-span-4' : 'lg:col-span-4'} space-y-4`}>
          {/* RECIST 1.1 Quantitative Summary */}
          <div data-tour="dicom-recist" className="p-4 rounded-lg bg-panel border border-hairline space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xs font-semibold text-ink">
                RECIST 1.1 Target Response
              </h3>
              <span
                className={`font-mono text-xs font-semibold ${
                  recistSummary.responseCode === 'PR' || recistSummary.responseCode === 'CR'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : recistSummary.responseCode === 'PD'
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {recistSummary.responseCode}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center py-2 border-y border-hairline">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Baseline</p>
                <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                  {recistSummary.baselineSumMm} mm
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Current Sum</p>
                <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                  {recistSummary.currentSumMm} mm
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Delta</p>
                <p className="font-mono text-sm font-semibold tabular-nums text-blue-700 dark:text-sky-400">
                  {recistSummary.percentChange > 0 ? '+' : ''}
                  {recistSummary.percentChange}%
                </p>
              </div>
            </div>
            <p className="text-xs text-ink-muted">{recistSummary.responseLabel}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Compared with the baseline sum. Nadir is not tracked.
            </p>
          </div>

          {/* Draft RECIST Measurement Save Form (Diagnostic Radiology only) */}
          <AnimatePresence>
            {canEdit && draftRuler && draftRuler.lengthMm > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={CLINICAL_SPRING}
                className="p-4 rounded-lg bg-panel border border-blue-500/60 dark:border-sky-500/60 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-ink">
                    {saveBlockedReason ? 'Measurement (Not Saveable)' : 'Save Calibrated Measurement'}
                  </h3>
                  <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {draftRuler.lengthMm.toFixed(1)} {lengthUnit} · {draftRuler.meanHu} {intensity}
                  </span>
                </div>
                {saveBlockedReason && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">{saveBlockedReason}</p>
                )}
                <div>
                  <label htmlFor="annot-label" className={FORM_LABEL}>
                    Lesion Label
                  </label>
                  <input
                    id="annot-label"
                    type="text"
                    value={annotLabel}
                    onChange={(e) => setAnnotLabel(e.target.value)}
                    placeholder="e.g. TL-2: Station 4R Mediastinal Node"
                    className={FORM_CONTROL}
                  />
                </div>
                <div>
                  <label htmlFor="annot-type" className={FORM_LABEL}>
                    Classification
                  </label>
                  <select
                    id="annot-type"
                    value={annotType}
                    onChange={(e) => setAnnotType(e.target.value as ImagingAnnotation['lesionType'])}
                    className={FORM_CONTROL}
                  >
                    <option value="Target (RECIST)">Target (RECIST)</option>
                    <option value="Non-Target">Non-Target</option>
                    <option value="New Lesion">New Lesion</option>
                    <option value="ROI Note">ROI Note</option>
                  </select>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftRuler(null)}
                    className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                  >
                    Discard
                  </button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    disabled={savingAnnot || !canSaveDraft}
                    onClick={handleSaveAnnotation}
                    hidden={!canEdit}
                    className="px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50"
                  >
                    {savingAnnot ? 'Saving...' : 'Save to Chart'}
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Saved Annotations List */}
          <div data-tour="dicom-saved" className="p-4 rounded-lg bg-panel border border-hairline space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xs font-semibold text-ink">
                Saved Lesion Measurements ({annotations.length})
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                Click to jump
              </span>
            </div>
            {annotations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                {canEdit
                  ? 'Select RECIST Ruler, then drag across the lesion on the image to measure it.'
                  : 'No lesion measurements recorded for this study.'}
              </p>
            ) : (
              <div className="divide-y divide-hairline max-h-56 overflow-y-auto">
                <AnimatePresence initial={false}>
                  {annotations.map((a) => (
                    <motion.div
                      key={a.id}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      transition={{ duration: 0.16 }}
                      className="py-2.5 flex items-start justify-between gap-2"
                    >
                      <button
                        type="button"
                        disabled={!sameSeries(a)}
                        title={sameSeries(a) ? undefined : 'Measured on a different series. Switch to that series to jump to it.'}
                        onClick={() => setSliceIndex(Math.min(activeVolume.slices.length - 1, a.sliceIndex))}
                        className="text-left min-w-0 flex-1 group disabled:cursor-not-allowed"
                      >
                        <p className="text-xs font-medium text-ink group-hover:text-blue-700 dark:group-hover:text-sky-400 truncate transition-colors">
                          {a.label}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {a.lengthMm.toFixed(1)} mm · Slice {a.sliceIndex + 1}
                          {a.meanHu !== null && sameSeries(a) ? ` · ${a.meanHu} ${intensity}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {a.lesionType} · {a.authorName}
                          {sameSeries(a) ? '' : ' · Other series'}
                        </p>
                      </button>
                      <button
                        type="button"
                        hidden={!canEdit || a.authorId !== clinician?.id} onClick={() => handleDeleteAnnotation(a.id)}
                        aria-label={`Delete annotation ${a.label}`}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>

          {/* DICOM Metadata Tag Inspector */}
          <AnimatePresence>
            {showTags && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={CLINICAL_SPRING}
                className="p-4 rounded-lg bg-panel border border-hairline space-y-2"
              >
                <h3 className="font-display text-xs font-semibold text-ink">
                  DICOM Header Tags (Slice {sliceIndex + 1})
                </h3>
                <div className="max-h-52 overflow-y-auto divide-y divide-hairline font-mono text-[11px]">
                  {currentSlice.tags.map((t) => (
                    <div key={t.tag} className="py-1.5 flex items-start justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">
                        {t.tag} {t.name}
                      </span>
                      <span className="text-ink text-right break-all">
                        {t.value}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Multimodal AI Slice Impression Output */}
      {aiError && (
        <div role="alert" className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {aiError}
        </div>
      )}
      <AnimatePresence>
        {aiResult && aiImpression && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={CLINICAL_SPRING}
            className="p-4 rounded-lg bg-panel border border-hairline space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-ink">
                AI Radiological Decision-Support Observation — {aiImpression.anatomicalRegion}
              </h3>
              <span className="text-xs font-mono text-blue-700 dark:text-sky-400">
                Slice {aiResult.slice + 1} Snapshot{aiResult.synthetic ? ' · Synthetic series' : ''}
              </span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {aiImpression.lesionCharacterization}
            </p>
            <ul className="list-disc pl-4 space-y-1 text-xs text-ink-muted">
              {aiImpression.keyObservations.map((obs, idx) => (
                <li key={idx}>{obs}</li>
              ))}
            </ul>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              <strong className="font-semibold">Suggested Follow-Up:</strong>{' '}
              {aiImpression.suggestedFollowUpImaging}
            </p>
            <div className="pt-1 border-t border-hairline space-y-0.5">
              {aiImpression.disclaimer?.trim() && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">{aiImpression.disclaimer}</p>
              )}
              <p className="text-[11px] text-amber-700 dark:text-amber-400">{AI_DISCLAIMER}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <SpringModal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        labelledBy="delete-dicom-title"
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <div>
            <h2 id="delete-dicom-title" className="font-display text-base font-semibold text-ink">
              Delete Stored Series
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {patientCase.mrn} · cannot be undone
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDeleteOpen(false)}
            disabled={deleting}
            aria-label="Close delete dialog"
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          {deleteError && (
            <div role="alert" className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {deleteError}
            </div>
          )}
          <p className="text-xs leading-relaxed text-ink-muted">
            This permanently removes {storedFiles.length} stored DICOM file(s)
            {seriesGroups.length > 1 ? ` across ${seriesGroups.length} series` : ''} from the server for every clinician.
            Saved measurements stay. Diagnostic Radiology can delete stored imaging in the case’s owning board.
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteStored}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {deleting ? 'Deleting...' : 'Delete Stored Series'}
            </button>
          </div>
        </div>
      </SpringModal>
    </div>
  );
}

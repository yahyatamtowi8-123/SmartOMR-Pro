import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  Focus,
  ImageUp,
  RefreshCw,
  Save,
  ScanLine,
  Sparkles,
  Sun,
  SwitchCamera,
  UserCheck,
} from 'lucide-react';
import {
  AnswerLetter,
  AuthSession,
  BubbleReadState,
  ExamConfig,
  PackageCode,
  ScanResult,
  SchoolSettings,
  StudentRecord,
} from '../../types/omr';
import { buildLjkGeometry } from '../../utils/ljkLayout';
import {
  computeFrameSharpness,
  evaluateFrameStability,
  FrameQualityMetrics,
} from '../../utils/omrCameraStability';
import {
  CANONICAL_PX_PER_MM,
  detectCornerAnchors,
  DetectedAnchors,
  generateSimulatedLjkCanvas,
  OmrProcessingResult,
  processImageSourceInBrowser,
  toGrayscale,
} from '../../utils/omrImageProcessor';
import { calculateExamScore } from '../../utils/omrScoring';
import { saveScanImageToIdb } from '../../utils/safeStorage';

interface OmrScannerProps {
  session: AuthSession;
  exams: ExamConfig[];
  selectedExamId: string;
  onSelectExam: (examId: string) => void;
  students: StudentRecord[];
  existingResults: ScanResult[];
  school: SchoolSettings;
  onSaveScanResult: (result: ScanResult, replaceExistingId?: string) => void;
}

type FlashMode = 'auto' | 'on' | 'off';

export const OmrScanner: React.FC<OmrScannerProps> = ({
  session,
  exams,
  selectedExamId,
  onSelectExam,
  students,
  existingResults,
  school,
  onSaveScanResult,
}) => {
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;

  const [sensitivity, setSensitivity] = useState(school.defaultOmrSensitivity);
  const sensitivityTouchedRef = useRef(false);
  useEffect(() => {
    if (!sensitivityTouchedRef.current) {
      setSensitivity(school.defaultOmrSensitivity);
    }
  }, [school.defaultOmrSensitivity]);

  const [lowLightBoost, setLowLightBoost] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [streamVersion, setStreamVersion] = useState(0);
  const [cameraAspect, setCameraAspect] = useState<number>(3 / 4);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [videoDeviceIds, setVideoDeviceIds] = useState<string[]>([]);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState<number>(0);

  const [torchSupported, setTorchSupported] = useState(false);
  const [flashMode, setFlashMode] = useState<FlashMode>('auto');
  const [torchHardwareActive, setTorchHardwareActive] = useState(false);

  const [autoCapture, setAutoCapture] = useState(true);
  const [cornersAligned, setCornersAligned] = useState(false);
  const [stabilityStreak, setStabilityStreak] = useState(0);
  const [isBurstCapturing, setIsBurstCapturing] = useState(false);
  const [liveAnchorsOverlay, setLiveAnchorsOverlay] = useState<{
    anchors: DetectedAnchors;
    width: number;
    height: number;
  } | null>(null);
  const [frameQuality, setFrameQuality] = useState<FrameQualityMetrics>({
    sharpnessScore: 0,
    brightnessScore: 70,
    motionDelta: 0,
    isSharp: false,
    isSteady: false,
    isLowLight: false,
    anchorsLocked: false,
  });

  const [scanOutput, setScanOutput] = useState<OmrProcessingResult | null>(null);
  const [manualCornerMode, setManualCornerMode] = useState(false);
  const [draftAnchors, setDraftAnchors] = useState<DetectedAnchors | null>(null);
  const [activeDragCorner, setActiveDragCorner] = useState<'tl' | 'tr' | 'bl' | 'br' | null>(null);
  const [editableNisnDigits, setEditableNisnDigits] = useState<string[]>(Array(10).fill('0'));
  const [editablePackage, setEditablePackage] = useState<PackageCode>('A');
  const [editableAnswers, setEditableAnswers] = useState<BubbleReadState[]>([]);
  const [manuallyCorrected, setManuallyCorrected] = useState(false);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [simIndex, setSimIndex] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cornerSvgRef = useRef<SVGSVGElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoCapTimerRef = useRef<number | null>(null);
  const prevGrayRef = useRef<Uint8Array | null>(null);
  const prevAnchorsRef = useRef<DetectedAnchors | null>(null);
  const streakRef = useRef(0);
  const burstLockRef = useRef(false);
  const autoFlashLatchedRef = useRef(false);
  const usedManualAnchorsRef = useRef(false);
  const lastAppliedTuningRef = useRef<{ sensitivity: number; lowLightBoost: boolean } | null>(null);

  const activeExamRef = useRef(activeExam);
  activeExamRef.current = activeExam;
  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;
  const lowLightBoostRef = useRef(lowLightBoost);
  lowLightBoostRef.current = lowLightBoost;
  const flashModeRef = useRef(flashMode);
  flashModeRef.current = flashMode;
  const isLowLightRef = useRef(frameQuality.isLowLight);
  isLowLightRef.current = frameQuality.isLowLight;

  const stopCamera = useCallback(() => {
    if (autoCapTimerRef.current) {
      window.clearInterval(autoCapTimerRef.current);
      autoCapTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    prevGrayRef.current = null;
    prevAnchorsRef.current = null;
    streakRef.current = 0;
    burstLockRef.current = false;
    autoFlashLatchedRef.current = false;
    setCameraActive(false);
    setTorchHardwareActive(false);
    setTorchSupported(false);
    setCornersAligned(false);
    setLiveAnchorsOverlay(null);
    setStabilityStreak(0);
    setIsBurstCapturing(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;
    const vid = videoRef.current;
    if (vid.srcObject !== streamRef.current) {
      vid.srcObject = streamRef.current;
    }
    void vid.play().catch(() => {});
  }, [cameraActive, streamVersion]);

  const applyProcessingResult = useCallback(
    (
      res: OmrProcessingResult,
      options?: {
        manualAnchorsUsed?: boolean;
        tuning?: { sensitivity: number; lowLightBoost: boolean };
      }
    ) => {
      usedManualAnchorsRef.current = Boolean(options?.manualAnchorsUsed);
      lastAppliedTuningRef.current = options?.tuning ?? {
        sensitivity: sensitivityRef.current,
        lowLightBoost: lowLightBoostRef.current,
      };
      setScanOutput(res);
      setManualCornerMode(false);
      setDraftAnchors(res.anchors);
      setActiveDragCorner(null);
      setEditableNisnDigits(res.nisnDigits);
      setEditablePackage(res.packageCode);
      setEditableAnswers(res.answers);
      setManuallyCorrected(false);
      setProcessingError(null);
      setSavedBanner(null);
    },
    []
  );

  const syncHardwareTorch = useCallback(
    async (shouldEnable: boolean) => {
      const track = streamRef.current?.getVideoTracks()[0];
      if (!track || !torchSupported) return;
      try {
        await track.applyConstraints({
          advanced: [{ torch: shouldEnable } as MediaTrackConstraintSet],
        });
        setTorchHardwareActive(shouldEnable);
      } catch {
        setTorchHardwareActive(false);
      }
    },
    [torchSupported]
  );

  useEffect(() => {
    if (!cameraActive) return;
    if (flashMode !== 'auto') {
      autoFlashLatchedRef.current = false;
    } else if (frameQuality.isLowLight) {
      // Latch auto-flash ON during session so its own light does not cause strobing
      autoFlashLatchedRef.current = true;
    }

    if (!torchSupported) return;
    const shouldTurnOn =
      flashMode === 'on' || (flashMode === 'auto' && autoFlashLatchedRef.current);
    if (shouldTurnOn !== torchHardwareActive) {
      void syncHardwareTorch(shouldTurnOn);
    }
  }, [
    cameraActive,
    flashMode,
    frameQuality.isLowLight,
    syncHardwareTorch,
    torchHardwareActive,
    torchSupported,
  ]);

  const startCamera = async (
    requestedFacing: 'environment' | 'user' = facingMode,
    explicitDeviceId?: string
  ) => {
    setCameraError(null);
    setProcessingError(null);
    stopCamera();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraError(
        'Kamera tidak tersedia pada peramban ini atau halaman dibuka tanpa HTTPS. Gunakan tombol "Unggah Foto LJK dari Galeri" atau "Simulasi Pindai LJK".'
      );
      return;
    }

    const constraintAttempts: MediaStreamConstraints[] = [];
    if (explicitDeviceId) {
      constraintAttempts.push(
        {
          video: {
            deviceId: { exact: explicitDeviceId },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
          audio: false,
        },
        {
          video: {
            deviceId: { exact: explicitDeviceId },
          },
          audio: false,
        }
      );
    }
    constraintAttempts.push(
      {
        video: {
          facingMode: { ideal: requestedFacing },
          width: { ideal: 1920 },
          height: { ideal: 1440 },
        },
        audio: false,
      },
      {
        video: {
          facingMode: { ideal: requestedFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      },
      {
        video: {
          facingMode: { ideal: requestedFacing },
        },
        audio: false,
      },
      {
        video: true,
        audio: false,
      }
    );

    try {
      let stream: MediaStream | null = null;
      let lastErr: unknown = null;

      for (const constraints of constraintAttempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (attemptErr) {
          lastErr = attemptErr;
          const name = attemptErr instanceof DOMException ? attemptErr.name : '';
          if (
            name === 'NotAllowedError' ||
            name === 'PermissionDeniedError' ||
            name === 'NotFoundError' ||
            name === 'DevicesNotFoundError'
          ) {
            throw attemptErr;
          }
        }
      }

      if (!stream) {
        throw lastErr ?? new Error('Stream kamera gagal dibuka.');
      }

      streamRef.current = stream;
      setCameraActive(true);
      setStreamVersion((v) => v + 1);

      const videoTrack = stream.getVideoTracks()[0];
      const activeSettings = videoTrack?.getSettings?.();
      if (activeSettings?.width && activeSettings?.height) {
        const ratio = Math.max(9 / 16, Math.min(16 / 9, activeSettings.width / activeSettings.height));
        setCameraAspect(ratio);
      }

      if (navigator.mediaDevices.enumerateDevices) {
        void navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            const cams = devices
              .filter((d) => d.kind === 'videoinput' && d.deviceId)
              .map((d) => d.deviceId);
            if (cams.length > 0) {
              setVideoDeviceIds(cams);
              const currentId = activeSettings?.deviceId;
              const matchedIdx = currentId ? cams.indexOf(currentId) : -1;
              if (matchedIdx >= 0) setActiveDeviceIndex(matchedIdx);
            }
          })
          .catch(() => {});
      }

      const capabilities =
        videoTrack && typeof videoTrack.getCapabilities === 'function'
          ? (videoTrack.getCapabilities() as MediaTrackCapabilities & {
              torch?: boolean;
              focusMode?: string[];
            })
          : null;

      setTorchSupported(Boolean(capabilities?.torch));

      // Attempt continuous autofocus if supported by hardware camera
      if (capabilities?.focusMode?.includes('continuous') && videoTrack) {
        try {
          await videoTrack.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          });
        } catch {
          // Ignore if unsupported
        }
      }
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError(
          'Izin akses kamera ditolak. Aktifkan izin kamera pada ikon gembok di bilah alamat peramban lalu muat ulang, atau gunakan Unggah Foto / Mode Simulasi.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraError(
          'Perangkat kamera tidak ditemukan pada komputer/ponsel ini. Anda tetap dapat mengoreksi LJK menggunakan "Unggah Foto LJK dari Galeri" atau "Simulasi Pindai LJK".'
        );
      } else {
        setCameraError(
          'Kamera tidak dapat dimulai. Gunakan mode Unggah Foto LJK atau Simulasi Pindai LJK.'
        );
      }
    }
  };

  /**
   * Anti-Blur Verified Best-Frame Burst Capture:
   * Samples up to 4 full-resolution frames and scores both 4-corner anchor lock
   * and Laplacian sharpness so autofocus-hunting or shifted frames are rejected.
   */
  const handleCaptureFromVideo = useCallback(async () => {
    const currentExam = activeExamRef.current;
    if (!videoRef.current || !currentExam || burstLockRef.current) return;
    burstLockRef.current = true;
    setIsBurstCapturing(true);

    try {
      const vid = videoRef.current;
      const fullW = vid.videoWidth || 1280;
      const fullH = vid.videoHeight || 960;
      const probeScale = Math.min(
        1,
        520 / Math.max(1, Math.min(fullW, fullH)),
        960 / Math.max(1, Math.max(fullW, fullH))
      );
      const pw = Math.max(240, Math.round(fullW * probeScale));
      const ph = Math.max(240, Math.round(fullH * probeScale));
      const probe = document.createElement('canvas');
      probe.width = pw;
      probe.height = ph;
      const pCtx = probe.getContext('2d', { willReadFrequently: true });

      let bestCanvas: HTMLCanvasElement | null = null;
      let bestCompositeScore = -1;

      for (let shot = 0; shot < 4; shot++) {
        if (!videoRef.current || videoRef.current.readyState < 2) break;
        const c = document.createElement('canvas');
        c.width = fullW;
        c.height = fullH;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(videoRef.current, 0, 0, fullW, fullH);
          if (pCtx) {
            pCtx.drawImage(c, 0, 0, pw, ph);
            const pData = pCtx.getImageData(0, 0, pw, ph).data;
            const sharp = computeFrameSharpness(toGrayscale(pData, pw, ph), pw, ph);
            const probeAnchors = detectCornerAnchors(
              pData,
              pw,
              ph,
              currentExam.paperSize ?? 'a4'
            );
            const compositeScore = (probeAnchors.autoDetected ? 1000 : 0) + sharp;
            if (compositeScore > bestCompositeScore) {
              bestCompositeScore = compositeScore;
              bestCanvas = c;
            }
            if (probeAnchors.autoDetected && sharp >= 56 && shot >= 1) {
              break;
            }
          } else if (!bestCanvas) {
            bestCanvas = c;
          }
        }
        if (shot < 3) {
          await new Promise((r) => setTimeout(r, 65));
        }
      }

      const targetSource = bestCanvas ?? vid;
      const shouldBoostLight =
        lowLightBoostRef.current ||
        isLowLightRef.current ||
        autoFlashLatchedRef.current ||
        flashModeRef.current === 'on';

      const res = processImageSourceInBrowser(
        targetSource,
        currentExam,
        sensitivityRef.current,
        undefined,
        shouldBoostLight
      );
      applyProcessingResult(res, {
        manualAnchorsUsed: false,
        tuning: {
          sensitivity: sensitivityRef.current,
          lowLightBoost: lowLightBoostRef.current,
        },
      });
      stopCamera();
    } catch {
      setProcessingError(
        'Gagal memproses bingkai kamera. Pastikan pencahayaan cukup dan 4 sudut kertas terlihat.'
      );
      burstLockRef.current = false;
      setIsBurstCapturing(false);
    }
  }, [applyProcessingResult, stopCamera]);

  // AR Corner alignment + Anti-Blur Stability & Low-Light Detection loop
  useEffect(() => {
    if (!cameraActive || !activeExam) return;
    const probeCanvas = document.createElement('canvas');
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    streakRef.current = 0;

    autoCapTimerRef.current = window.setInterval(() => {
      const vid = videoRef.current;
      const currentExam = activeExamRef.current;
      if (!vid || vid.readyState < 2 || !probeCtx || !currentExam || burstLockRef.current) return;

      const vw = vid.videoWidth || 640;
      const vh = vid.videoHeight || 480;
      // Preserve exact stream aspect ratio across landscape webcams & portrait mobile cameras
      const probeScale = Math.min(
        1,
        520 / Math.max(1, Math.min(vw, vh)),
        960 / Math.max(1, Math.max(vw, vh))
      );
      const w = Math.max(240, Math.round(vw * probeScale));
      const h = Math.max(240, Math.round(vh * probeScale));

      probeCanvas.width = w;
      probeCanvas.height = h;
      probeCtx.drawImage(vid, 0, 0, w, h);
      const data = probeCtx.getImageData(0, 0, w, h);
      const currGray = toGrayscale(data.data, w, h);
      const currAnchors = detectCornerAnchors(
        data.data,
        w,
        h,
        currentExam.paperSize ?? 'a4'
      );

      const quality = evaluateFrameStability({
        currGray,
        prevGray: prevGrayRef.current,
        width: w,
        height: h,
        currAnchors,
        prevAnchors: prevAnchorsRef.current,
      });

      prevGrayRef.current = currGray;
      prevAnchorsRef.current = currAnchors;

      setCornersAligned(currAnchors.autoDetected);
      setLiveAnchorsOverlay({ anchors: currAnchors, width: w, height: h });
      setFrameQuality(quality);

      if (quality.anchorsLocked) {
        streakRef.current = Math.min(2, streakRef.current + 1);
      } else {
        streakRef.current = 0;
      }
      setStabilityStreak(streakRef.current);

      if (autoCapture && streakRef.current >= 2) {
        void handleCaptureFromVideo();
      }
    }, 320);

    return () => {
      if (autoCapTimerRef.current) {
        window.clearInterval(autoCapTimerRef.current);
        autoCapTimerRef.current = null;
      }
    };
  }, [activeExam?.id, activeExam?.paperSize, autoCapture, cameraActive, handleCaptureFromVideo]);

  // Automatically re-score the current captured/uploaded LJK when sensitivity or lowLightBoost changes
  useEffect(() => {
    if (!scanOutput?.rawImageDataUrl || !activeExam || manualCornerMode || manuallyCorrected) {
      return;
    }
    const prev = lastAppliedTuningRef.current;
    if (
      prev &&
      Math.abs(prev.sensitivity - sensitivity) < 0.001 &&
      prev.lowLightBoost === lowLightBoost
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        try {
          const keepManual = usedManualAnchorsRef.current;
          const res = processImageSourceInBrowser(
            img,
            activeExam,
            sensitivity,
            keepManual ? scanOutput.anchors : undefined,
            lowLightBoost
          );
          applyProcessingResult(res, {
            manualAnchorsUsed: keepManual,
            tuning: { sensitivity, lowLightBoost },
          });
        } catch {
          // Preserve existing scan output if re-scoring fails
        }
      };
      img.src = scanOutput.rawImageDataUrl!;
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeExam,
    applyProcessingResult,
    lowLightBoost,
    manualCornerMode,
    manuallyCorrected,
    scanOutput?.anchors,
    scanOutput?.rawImageDataUrl,
    sensitivity,
  ]);

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setProcessingError(null);
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || !activeExam) return;

    stopCamera();

    if (typeof createImageBitmap === 'function') {
      let bitmap: ImageBitmap | null = null;
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const res = processImageSourceInBrowser(
          bitmap,
          activeExam,
          sensitivity,
          undefined,
          lowLightBoost
        );
        applyProcessingResult(res, { manualAnchorsUsed: false });
        return;
      } catch {
        // Fall through to HTMLImageElement loader below
      } finally {
        bitmap?.close?.();
      }
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const res = processImageSourceInBrowser(
          img,
          activeExam,
          sensitivity,
          undefined,
          lowLightBoost
        );
        applyProcessingResult(res, { manualAnchorsUsed: false });
      } catch {
        setProcessingError(
          'Gambar LJK tidak dapat diproses. Coba gunakan foto yang lebih jelas.'
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setProcessingError('Berkas gambar rusak atau format tidak didukung.');
    };
    img.src = url;
  };

  const handleRunSimulation = () => {
    if (!activeExam) return;
    setProcessingError(null);
    stopCamera();

    const candidateStudents = students.filter((s) =>
      activeExam.targetClasses.includes(s.className)
    );
    const pool = candidateStudents.length > 0 ? candidateStudents : students;
    const scannedNisns = new Set(
      existingResults.filter((r) => r.examId === activeExam.id).map((r) => r.nisn)
    );
    const unscannedPool = pool.filter((s) => !scannedNisns.has(s.nisn));
    const chosenPool = unscannedPool.length > 0 ? unscannedPool : pool;
    const targetStudent = chosenPool[simIndex % Math.max(1, chosenPool.length)] ?? {
      id: 'sim-01',
      nisn: '0084512390',
      name: 'Siswa Simulasi',
      className: activeExam.targetClasses[0] || 'X-1',
      gender: 'L' as const,
    };
    setSimIndex((prev) => prev + 1);

    const pkgCode: PackageCode =
      activeExam.packageMode === 'multi'
        ? (['A', 'B', 'C'][simIndex % 3] as PackageCode)
        : 'A';

    const key = activeExam.answerKeys[pkgCode] ?? activeExam.answerKeys.A;
    const letters =
      activeExam.choiceCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

    const simAnswers: BubbleReadState[] = key.map((expected, idx) => {
      if (idx === activeExam.questionCount - 2) return 'KOSONG';
      if ((idx + simIndex) % 6 === 0) {
        const wrongIdx = (letters.indexOf(expected) + 1) % letters.length;
        return letters[wrongIdx] as AnswerLetter;
      }
      return (expected === 'BONUS' ? 'A' : expected) as AnswerLetter;
    });

    const simCanvas = generateSimulatedLjkCanvas({
      exam: activeExam,
      school,
      nisn: targetStudent.nisn,
      studentName: targetStudent.name,
      className: targetStudent.className,
      packageCode: pkgCode,
      answers: simAnswers,
    });

    try {
      const res = processImageSourceInBrowser(
        simCanvas,
        activeExam,
        sensitivity,
        undefined,
        lowLightBoost
      );
      applyProcessingResult(res);
    } catch {
      setProcessingError('Gagal menjalankan simulasi OMR.');
    }
  };

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm text-slate-600">
          Buat ujian terlebih dahulu pada menu &quot;Ujian &amp; Kunci Jawaban Saya&quot; sebelum memindai LJK.
        </p>
      </div>
    );
  }

  const currentNisn = editableNisnDigits.join('');
  const matchedStudent = students.find((s) => s.nisn === currentNisn) ?? null;
  const duplicateScan = existingResults.find(
    (r) => r.examId === activeExam.id && r.nisn === currentNisn
  );
  const liveScore = calculateExamScore(editableAnswers, activeExam, editablePackage);

  const spec = buildLjkGeometry(
    activeExam.questionCount,
    activeExam.choiceCount,
    activeExam.packageMode === 'multi',
    scanOutput?.paperSize ?? activeExam.paperSize ?? 'a4'
  );
  const activeKey = activeExam.answerKeys[editablePackage] ?? activeExam.answerKeys.A;
  const bonusSet = new Set(activeExam.bonusQuestions);

  const handleToggleNisnDigit = (colIdx: number, digit: string) => {
    setEditableNisnDigits((prev) => {
      const next = [...prev];
      next[colIdx] = digit;
      return next;
    });
    setManuallyCorrected(true);
  };

  const handleToggleAnswer = (qIdx: number, letter: AnswerLetter) => {
    setEditableAnswers((prev) => {
      const next = [...prev];
      next[qIdx] = next[qIdx] === letter ? 'KOSONG' : letter;
      return next;
    });
    setManuallyCorrected(true);
  };

  const handleSaveResult = async () => {
    if (!scanOutput) return;
    const resultId = duplicateScan ? duplicateScan.id : `scn-${Date.now()}`;
    const imageId = `img-${resultId}`;
    await saveScanImageToIdb(imageId, scanOutput.warpedCanvasDataUrl);

    const record: ScanResult = {
      id: resultId,
      examId: activeExam.id,
      teacherId: session.userId,
      nisn: currentNisn,
      studentId: matchedStudent?.id ?? null,
      studentName: matchedStudent?.name ?? 'Siswa Belum Terdaftar di Master',
      className: matchedStudent?.className ?? (activeExam.targetClasses[0] || '-'),
      packageCode: editablePackage,
      answers: [...editableAnswers],
      correctCount: liveScore.correctCount,
      wrongCount: liveScore.wrongCount,
      blankCount: liveScore.blankCount,
      doubleCount: liveScore.doubleCount,
      finalScore: liveScore.finalScore,
      passed: liveScore.passed,
      confidence: scanOutput.confidence,
      manuallyCorrected,
      scannedAt: new Date().toISOString(),
      imageId,
    };

    onSaveScanResult(record, duplicateScan?.id);
    setSavedBanner(
      `Nilai ${record.studentName} (${record.nisn}) sebesar ${record.finalScore} berhasil disimpan ke rekap ujian.`
    );
  };

  const screenFillLightActive =
    cameraActive &&
    !torchSupported &&
    (flashMode === 'on' || (flashMode === 'auto' && frameQuality.isLowLight));

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-2xl dark:text-white">
            Pindai Kamera OMR &amp; Koreksi Instan
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
            Deteksi otomatis 4 sudut kertas, pengunci anti-blur, Flash otomatis, dan koreksi ketuk langsung.
          </p>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={handleRunSimulation}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--app-accent)] bg-[var(--app-accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--app-accent-text)] hover:opacity-90 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Simulasi LJK
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ImageUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Unggah Foto
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadPhoto}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => (cameraActive ? stopCamera() : startCamera())}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:col-span-1 whitespace-nowrap"
          >
            <Camera className="h-4 w-4" />
            {cameraActive ? 'Matikan Kamera' : 'Buka Kamera OMR'}
          </button>
        </div>
      </div>

      {/* Exam & Advanced Sensitivity Calibration Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:gap-4 sm:p-4 md:grid-cols-12 md:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 md:col-span-5">
          <label htmlFor="scan-exam-sel" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Ujian Aktif
          </label>
          <select
            id="scan-exam-sel"
            value={activeExam.id}
            onChange={(e) => {
              onSelectExam(e.target.value);
              setScanOutput(null);
            }}
            className="mt-1 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.subject} · {ex.questionCount} soal · KKM {ex.kkm})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="scan-sens" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Sensitivitas OMR: <span className="font-mono">{Math.round(sensitivity * 100)}%</span>
            </label>
            <div className="flex gap-1">
              {[
                { label: 'Tipis', val: 0.2 },
                { label: 'Standar', val: 0.3 },
                { label: 'Tebal', val: 0.4 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    sensitivityTouchedRef.current = true;
                    setSensitivity(preset.val);
                  }}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    Math.abs(sensitivity - preset.val) < 0.03
                      ? 'bg-[var(--app-accent)] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <input
            id="scan-sens"
            type="range"
            min={0.14}
            max={0.55}
            step={0.02}
            value={sensitivity}
            onChange={(e) => {
              sensitivityTouchedRef.current = true;
              setSensitivity(Number(e.target.value));
            }}
            className="mt-2 w-full accent-[var(--app-accent)]"
          />
        </div>

        <div className="md:col-span-3">
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <Sun className="h-3.5 w-3.5 text-amber-600" />
              Penguat Cahaya Redup
            </span>
            <input
              type="checkbox"
              checked={lowLightBoost}
              onChange={(e) => setLowLightBoost(e.target.checked)}
              className="h-4 w-4 accent-[var(--app-accent)]"
            />
          </label>
        </div>
      </div>

      {/* Camera Guidance / Fallback Banner */}
      {cameraError && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-2">
              <p className="font-semibold">Akses Kamera Tidak Tersedia</p>
              <p className="text-xs leading-relaxed text-amber-800">{cameraError}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-900"
                >
                  Unggah Foto LJK dari Galeri
                </button>
                <button
                  type="button"
                  onClick={handleRunSimulation}
                  className="rounded-lg border border-amber-700 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Coba Mode Simulasi LJK
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {processingError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-800">
          {processingError}
        </div>
      )}

      {savedBanner && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* Live Camera Viewport with Anti-Blur Stability HUD & Flash Options */}
      {cameraActive && (
        <section
          className={`overflow-hidden rounded-xl border p-4 text-white transition-all ${
            screenFillLightActive
              ? 'border-white bg-slate-900 ring-8 ring-white'
              : 'border-slate-800 bg-slate-950'
          }`}
        >
          {/* Stability & Lighting Telemetry Strip */}
          <div className="mx-auto mb-3 grid max-w-md grid-cols-3 gap-2 text-center text-[11px]">
            <div className="rounded-lg bg-slate-900/90 px-2 py-1.5">
              <span className="block text-slate-400">Ketajaman</span>
              <span
                className={`font-mono font-bold ${
                  frameQuality.isSharp ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {frameQuality.sharpnessScore}% {frameQuality.isSharp ? '(Tajam)' : '(Blur)'}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/90 px-2 py-1.5">
              <span className="block text-slate-400">Stabilitas</span>
              <span
                className={`font-mono font-bold ${
                  stabilityStreak > 0 ? 'text-emerald-400' : 'text-slate-300'
                }`}
              >
                {frameQuality.anchorsLocked ? `Terkunci ${stabilityStreak}/2` : 'Tahan...'}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/90 px-2 py-1.5">
              <span className="block text-slate-400">Cahaya</span>
              <span
                className={`font-mono font-bold ${
                  frameQuality.isLowLight ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {frameQuality.brightnessScore}% {frameQuality.isLowLight ? '(Redup)' : '(Cukup)'}
              </span>
            </div>
          </div>

          {frameQuality.isLowLight && (
            <div className="mx-auto mb-3 flex max-w-md items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/70 px-3 py-2 text-xs text-amber-200">
              <span className="inline-flex items-center gap-1.5">
                <Flashlight className="h-4 w-4 text-amber-400" />
                Cahaya kurang memadai —{' '}
                {flashMode === 'off'
                  ? 'aktifkan Flash untuk hasil akurat.'
                  : torchSupported
                    ? 'Flash kamera diaktifkan otomatis.'
                    : 'Mode pencahayaan layar & penguat cahaya aktif.'}
              </span>
              {flashMode === 'off' && (
                <button
                  type="button"
                  onClick={() => setFlashMode('on')}
                  className="shrink-0 rounded bg-amber-500 px-2 py-1 text-[11px] font-bold text-slate-950"
                >
                  Nyalakan Flash
                </button>
              )}
            </div>
          )}

          <div
            className="relative mx-auto max-h-[62dvh] w-full max-w-xl overflow-hidden rounded-lg bg-black sm:max-h-[540px]"
            style={{ aspectRatio: String(cameraAspect) }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                  setCameraAspect(Math.max(9 / 16, Math.min(16 / 9, vid.videoWidth / vid.videoHeight)));
                }
                void vid.play().catch(() => {});
              }}
              onResize={(e) => {
                const vid = e.currentTarget;
                if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                  setCameraAspect(Math.max(9 / 16, Math.min(16 / 9, vid.videoWidth / vid.videoHeight)));
                }
              }}
              className="h-full w-full object-contain"
            />
            {/* Live Tracked 4-Corner Anchor Polygon */}
            {liveAnchorsOverlay?.anchors.autoDetected && (
              <svg
                viewBox={`0 0 ${liveAnchorsOverlay.width} ${liveAnchorsOverlay.height}`}
                preserveAspectRatio="xMidYMid meet"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <polygon
                  points={`${liveAnchorsOverlay.anchors.tl.x},${liveAnchorsOverlay.anchors.tl.y} ${liveAnchorsOverlay.anchors.tr.x},${liveAnchorsOverlay.anchors.tr.y} ${liveAnchorsOverlay.anchors.br.x},${liveAnchorsOverlay.anchors.br.y} ${liveAnchorsOverlay.anchors.bl.x},${liveAnchorsOverlay.anchors.bl.y}`}
                  fill="rgba(16, 185, 129, 0.08)"
                  stroke={frameQuality.anchorsLocked ? '#10b981' : '#f59e0b'}
                  strokeWidth={Math.max(2, liveAnchorsOverlay.width * 0.005)}
                  strokeDasharray={frameQuality.anchorsLocked ? undefined : '8 6'}
                />
                {(
                  [
                    liveAnchorsOverlay.anchors.tl,
                    liveAnchorsOverlay.anchors.tr,
                    liveAnchorsOverlay.anchors.bl,
                    liveAnchorsOverlay.anchors.br,
                  ] as const
                ).map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={pt.x}
                    cy={pt.y}
                    r={Math.max(5, liveAnchorsOverlay.width * 0.012)}
                    fill={frameQuality.anchorsLocked ? '#10b981' : '#f59e0b'}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                ))}
              </svg>
            )}
            {/* AR 4-Corner Alignment Frame */}
            <div className="pointer-events-none absolute inset-4">
              <div
                className={`absolute top-0 left-0 h-8 w-8 border-t-4 border-l-4 transition-colors ${
                  frameQuality.anchorsLocked
                    ? 'border-emerald-400'
                    : cornersAligned
                      ? 'border-amber-400'
                      : 'border-white/75'
                }`}
              />
              <div
                className={`absolute top-0 right-0 h-8 w-8 border-t-4 border-r-4 transition-colors ${
                  frameQuality.anchorsLocked
                    ? 'border-emerald-400'
                    : cornersAligned
                      ? 'border-amber-400'
                      : 'border-white/75'
                }`}
              />
              <div
                className={`absolute bottom-0 left-0 h-8 w-8 border-b-4 border-l-4 transition-colors ${
                  frameQuality.anchorsLocked
                    ? 'border-emerald-400'
                    : cornersAligned
                      ? 'border-amber-400'
                      : 'border-white/75'
                }`}
              />
              <div
                className={`absolute bottom-0 right-0 h-8 w-8 border-b-4 border-r-4 transition-colors ${
                  frameQuality.anchorsLocked
                    ? 'border-emerald-400'
                    : cornersAligned
                      ? 'border-amber-400'
                      : 'border-white/75'
                }`}
              />
              <div className="absolute inset-x-0 bottom-3 text-center">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
                    frameQuality.anchorsLocked
                      ? 'bg-emerald-600/95 text-white'
                      : cornersAligned
                        ? 'bg-amber-600/90 text-white'
                        : 'bg-slate-900/75 text-slate-200'
                  }`}
                >
                  <Focus className="h-3.5 w-3.5" />
                  {isBurstCapturing
                    ? 'Memilih Bingkai Paling Tajam...'
                    : frameQuality.anchorsLocked
                      ? `Stabil & Tajam (${stabilityStreak}/2) — Mengunci...`
                      : cornersAligned
                        ? '4 Sudut Terdeteksi — Tahan Kamera agar Tidak Blur'
                        : 'Sejajarkan 4 kotak hitam LJK ke dalam bingkai'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                const isCoarsePointer =
                  typeof window !== 'undefined' &&
                  window.matchMedia?.('(pointer: coarse)').matches;
                if (!isCoarsePointer && videoDeviceIds.length > 1) {
                  const nextIdx = (activeDeviceIndex + 1) % videoDeviceIds.length;
                  setActiveDeviceIndex(nextIdx);
                  const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(nextFacing);
                  void startCamera(nextFacing, videoDeviceIds[nextIdx]);
                } else {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  void startCamera(next);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200"
            >
              <SwitchCamera className="h-4 w-4" />
              Ganti Kamera
            </button>

            {/* Always-available Flash / Lampu Kilat selector */}
            <div
              role="group"
              aria-label="Pengaturan Flash Kamera"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 p-1 text-xs"
            >
              <span className="inline-flex items-center gap-1 px-2 text-slate-300">
                <Flashlight className="h-3.5 w-3.5 text-amber-400" />
                Flash:
              </span>
              {(
                [
                  { id: 'auto', label: 'Otomatis' },
                  { id: 'on', label: 'Nyala' },
                  { id: 'off', label: 'Mati' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFlashMode(opt.id)}
                  className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                    flashMode === opt.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200">
              <input
                type="checkbox"
                checked={autoCapture}
                onChange={(e) => setAutoCapture(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Kunci Stabil Otomatis
            </label>

            <button
              type="button"
              disabled={isBurstCapturing}
              onClick={() => void handleCaptureFromVideo()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <ScanLine className="h-4 w-4" />
              {isBurstCapturing ? 'Memproses...' : 'Ambil & Koreksi'}
            </button>
          </div>
        </section>
      )}

      {/* Results & Interactive Tap-to-Correct Overlay */}
      {scanOutput ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Warped LJK + Interactive Color Overlay */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Pratinjau Hasil Lurus &amp; Koreksi Ketuk Langsung
              </h2>
              <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Benar
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                  Salah / Kunci Hijau
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  Kosong / Ganda
                </span>
                {scanOutput.rawImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftAnchors(scanOutput.anchors);
                      setManualCornerMode((prev) => !prev);
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      manualCornerMode
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {manualCornerMode ? 'Batal Atur Sudut' : 'Atur 4 Sudut'}
                  </button>
                )}
              </div>
            </div>

            {!scanOutput.anchors.autoDetected && !manualCornerMode && (
              <div
                role="alert"
                className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    4 kotak hitam di sudut kertas belum terkunci sempurna. Geser 4 titik sudut secara manual atau foto ulang dengan cahaya merata.
                  </span>
                </div>
                {scanOutput.rawImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftAnchors(scanOutput.anchors);
                      setManualCornerMode(true);
                    }}
                    className="shrink-0 rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-800"
                  >
                    Sesuaikan 4 Sudut
                  </button>
                )}
              </div>
            )}

            {manualCornerMode && scanOutput.rawImageDataUrl && draftAnchors && scanOutput.sourceWidth && scanOutput.sourceHeight ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
                  Seret 4 titik hijau (<strong className="font-mono">TL, TR, BL, BR</strong>) tepat ke tengah 4 kotak hitam di sudut kertas LJK, lalu klik <strong>Terapkan &amp; Koreksi Ulang</strong>.
                </div>
                <div className="relative mx-auto max-w-[580px] overflow-hidden rounded-lg border border-slate-300 bg-slate-900 touch-none">
                  <svg
                    ref={cornerSvgRef}
                    viewBox={`0 0 ${scanOutput.sourceWidth} ${scanOutput.sourceHeight}`}
                    className="h-auto w-full select-none"
                    onPointerMove={(e) => {
                      if (!activeDragCorner || !cornerSvgRef.current) return;
                      const rect = cornerSvgRef.current.getBoundingClientRect();
                      const nx = Math.max(
                        0,
                        Math.min(
                          scanOutput.sourceWidth!,
                          ((e.clientX - rect.left) / Math.max(1, rect.width)) * scanOutput.sourceWidth!
                        )
                      );
                      const ny = Math.max(
                        0,
                        Math.min(
                          scanOutput.sourceHeight!,
                          ((e.clientY - rect.top) / Math.max(1, rect.height)) * scanOutput.sourceHeight!
                        )
                      );
                      setDraftAnchors((prev) =>
                        prev ? { ...prev, [activeDragCorner]: { x: nx, y: ny }, autoDetected: true } : prev
                      );
                    }}
                    onPointerUp={() => setActiveDragCorner(null)}
                    onPointerLeave={() => setActiveDragCorner(null)}
                  >
                    <image
                      href={scanOutput.rawImageDataUrl}
                      width={scanOutput.sourceWidth}
                      height={scanOutput.sourceHeight}
                    />
                    <polygon
                      points={`${draftAnchors.tl.x},${draftAnchors.tl.y} ${draftAnchors.tr.x},${draftAnchors.tr.y} ${draftAnchors.br.x},${draftAnchors.br.y} ${draftAnchors.bl.x},${draftAnchors.bl.y}`}
                      fill="rgba(16, 185, 129, 0.12)"
                      stroke="#10b981"
                      strokeWidth={Math.max(2, scanOutput.sourceWidth * 0.004)}
                    />
                    {(['tl', 'tr', 'bl', 'br'] as const).map((cornerKey) => {
                      const pt = draftAnchors[cornerKey];
                      const r = Math.max(14, scanOutput.sourceWidth! * 0.022);
                      return (
                        <g
                          key={cornerKey}
                          onPointerDown={(e) => {
                            e.currentTarget.setPointerCapture?.(e.pointerId);
                            setActiveDragCorner(cornerKey);
                          }}
                          className="cursor-grab active:cursor-grabbing"
                        >
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={r}
                            fill="rgba(16, 185, 129, 0.35)"
                            stroke="#10b981"
                            strokeWidth={3}
                          />
                          <circle cx={pt.x} cy={pt.y} r={4} fill="#ffffff" />
                          <text
                            x={pt.x}
                            y={pt.y - r - 6}
                            textAnchor="middle"
                            fontSize={Math.max(16, scanOutput.sourceWidth! * 0.022)}
                            fontWeight="bold"
                            fill="#10b981"
                          >
                            {cornerKey.toUpperCase()}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setManualCornerMode(false)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!scanOutput.rawImageDataUrl || !draftAnchors || !activeExam) return;
                      const img = new Image();
                      img.onload = () => {
                        try {
                          const res = processImageSourceInBrowser(
                            img,
                            activeExam,
                            sensitivity,
                            { ...draftAnchors, autoDetected: true },
                            lowLightBoost
                          );
                          applyProcessingResult(res, { manualAnchorsUsed: true });
                        } catch {
                          setProcessingError('Gagal meluruskan sudut manual.');
                        }
                      };
                      img.src = scanOutput.rawImageDataUrl;
                    }}
                    className="rounded-lg bg-[var(--app-accent)] px-4 py-1.5 text-xs font-bold text-white hover:bg-[var(--app-accent-hover)]"
                  >
                    Terapkan &amp; Koreksi Ulang
                  </button>
                </div>
              </div>
            ) : (
            <div className="ljk-paper-surface relative mx-auto max-w-[580px] overflow-hidden rounded-lg border border-slate-300 bg-slate-100">
              <svg
                viewBox={`0 0 ${scanOutput.canonicalWidth} ${scanOutput.canonicalHeight}`}
                className="h-auto w-full select-none"
                data-testid="omr-overlay-svg"
              >
                <image
                  href={scanOutput.warpedCanvasDataUrl}
                  width={scanOutput.canonicalWidth}
                  height={scanOutput.canonicalHeight}
                />

                {/* Interactive NISN 10x10 Bubble Overlays */}
                {spec.nisnColumns.map((col, cIdx) => {
                  const activeDigit = editableNisnDigits[cIdx];
                  return col.bubbles.map((b, bIdx) => {
                    const sample = scanOutput.nisnFillSamples[cIdx]?.[bIdx];
                    const isSelected = activeDigit === b.label;
                    const cx = sample?.xPx ?? b.xMm * CANONICAL_PX_PER_MM;
                    const cy = sample?.yPx ?? b.yMm * CANONICAL_PX_PER_MM;
                    const r = (sample?.radiusPx ?? b.radiusMm * CANONICAL_PX_PER_MM) * 1.25;
                    const pct = sample ? Math.round(sample.fillRatio * 100) : 0;
                    return (
                      <circle
                        key={`nisn-${cIdx}-${b.label}`}
                        cx={cx}
                        cy={cy}
                        r={r}
                        onClick={() => handleToggleNisnDigit(cIdx, b.label)}
                        className="cursor-pointer"
                        fill={isSelected ? 'rgba(79, 70, 229, 0.28)' : 'transparent'}
                        stroke={isSelected ? '#4338ca' : 'transparent'}
                        strokeWidth={isSelected ? 3 : 0}
                      >
                        <title>{`NISN kolom ${cIdx + 1} angka ${b.label} (${pct}%)`}</title>
                      </circle>
                    );
                  });
                })}

                {/* Interactive Answer Bubble Overlays */}
                {spec.answerRows.map((row, qIdx) => {
                  const studentAns = editableAnswers[qIdx] ?? 'KOSONG';
                  const expectedKey = activeKey[qIdx] ?? 'A';
                  const isBonus = bonusSet.has(row.questionNumber) || expectedKey === 'BONUS';
                  const isBlankOrDouble = studentAns === 'KOSONG' || studentAns === 'GANDA';

                  return row.bubbles.map((b, bIdx) => {
                    const sample = scanOutput.answerSamples[qIdx]?.[bIdx];
                    const cx = sample?.xPx ?? b.xMm * CANONICAL_PX_PER_MM;
                    const cy = sample?.yPx ?? b.yMm * CANONICAL_PX_PER_MM;
                    const r = (sample?.radiusPx ?? b.radiusMm * CANONICAL_PX_PER_MM) * 1.25;
                    const pct = sample ? Math.round(sample.fillRatio * 100) : 0;
                    const isStudentChoice = studentAns === b.label;
                    const isCorrectChoice = expectedKey === b.label;

                    let stroke = 'transparent';
                    let fill = 'transparent';
                    let strokeWidth = 0;

                    if (isStudentChoice) {
                      if (isBonus || isCorrectChoice) {
                        stroke = '#16a34a';
                        fill = 'rgba(22, 163, 74, 0.25)';
                        strokeWidth = 3.5;
                      } else {
                        stroke = '#dc2626';
                        fill = 'rgba(220, 38, 38, 0.25)';
                        strokeWidth = 3.5;
                      }
                    } else if (isBlankOrDouble && isCorrectChoice && !isBonus) {
                      stroke = '#d97706';
                      fill = 'rgba(217, 119, 6, 0.22)';
                      strokeWidth = 3;
                    } else if (!isBonus && isCorrectChoice && studentAns !== expectedKey) {
                      stroke = '#16a34a';
                      fill = 'rgba(22, 163, 74, 0.14)';
                      strokeWidth = 2.5;
                    }

                    return (
                      <g
                        key={`ans-${qIdx}-${b.label}`}
                        onClick={() => handleToggleAnswer(qIdx, b.label as AnswerLetter)}
                        className="cursor-pointer"
                      >
                        <title>{`No. ${row.questionNumber} opsi ${b.label} (${pct}%)`}</title>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={strokeWidth}
                        />
                        {!isBonus && isCorrectChoice && studentAns !== expectedKey && (
                          <circle cx={cx} cy={cy} r={3.5} fill="#16a34a" />
                        )}
                      </g>
                    );
                  });
                })}
              </svg>
            </div>
            )}
          </section>

          {/* Right: Student Match, Score Summary & Quick Editor */}
          <section className="space-y-4 lg:col-span-5">
            {/* NISN & Student Lookup Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs dark:text-slate-400">
                  Identitas Terbaca (NISN)
                </span>
                <span className="font-mono text-[11px] text-slate-500 sm:text-xs">
                  Akurasi {scanOutput.confidence}%
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-10 gap-1 sm:mt-3">
                {editableNisnDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    type="text"
                    maxLength={1}
                    aria-label={`Digit NISN ke-${idx + 1}`}
                    value={digit}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '');
                      if (val) handleToggleNisnDigit(idx, val[0]);
                    }}
                    className={`h-8 w-full rounded-md border text-center font-mono text-xs font-bold sm:h-9 sm:text-sm ${
                      digit === '?'
                        ? 'border-amber-400 bg-amber-50 text-amber-800'
                        : 'border-slate-300 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                    }`}
                  />
                ))}
              </div>

              <div className="mt-3.5 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:mt-4 sm:p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
                {matchedStudent ? (
                  <div className="flex items-start gap-2.5">
                    <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{matchedStudent.name}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Kelas <span className="font-mono font-semibold">{matchedStudent.className}</span>
                        <span className="mx-1.5">·</span>
                        NISN <span className="font-mono">{matchedStudent.nisn}</span>
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
                    <div className="text-xs">
                      <p className="font-semibold">NISN ({currentNisn}) belum ditemukan di Master Siswa.</p>
                      <p className="mt-0.5">Ketuk bulatan NISN pada gambar atau koreksi digit di atas.</p>
                    </div>
                  </div>
                )}
              </div>

              {duplicateScan && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Peringatan: NISN <strong>{currentNisn}</strong> sudah pernah dipindai pada ujian ini (Nilai sebelumnya: {duplicateScan.finalScore}). Menyimpan akan memperbarui nilai siswa tersebut.
                  </span>
                </div>
              )}

              {activeExam.packageMode === 'multi' && (
                <div className="mt-3.5 flex items-center justify-between sm:mt-4">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Paket Soal:</span>
                  <div className="flex gap-1">
                    {(['A', 'B', 'C'] as PackageCode[]).map((pkg) => (
                      <button
                        key={pkg}
                        type="button"
                        onClick={() => {
                          setEditablePackage(pkg);
                          setManuallyCorrected(true);
                        }}
                        className={`rounded-md px-3 py-1 font-mono text-xs font-bold ${
                          editablePackage === pkg
                            ? 'bg-[var(--app-accent)] text-white'
                            : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {pkg}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Score Summary Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-end justify-between">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs dark:text-slate-400">
                    Nilai Akhir
                  </span>
                  <p className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-slate-900 sm:text-4xl dark:text-white">
                    {liveScore.finalScore}
                  </p>
                </div>
                <span
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold sm:px-3 sm:text-xs ${
                    liveScore.passed
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {liveScore.passed ? 'TUNTAS' : 'REMEDIAL'} (KKM {activeExam.kkm})
                </span>
              </div>

              <div className="mt-3.5 grid grid-cols-4 gap-2 border-t border-slate-100 pt-3.5 text-center sm:mt-4 sm:pt-4 dark:border-slate-800">
                <div>
                  <p className="text-[11px] text-slate-500">Benar</p>
                  <p className="font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {liveScore.correctCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Salah</p>
                  <p className="font-mono text-base font-bold tabular-nums text-rose-700 dark:text-rose-400">
                    {liveScore.wrongCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Kosong</p>
                  <p className="font-mono text-base font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {liveScore.blankCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Ganda</p>
                  <p className="font-mono text-base font-bold tabular-nums text-slate-700 dark:text-slate-300">
                    {liveScore.doubleCount}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2 sm:mt-5">
                <button
                  type="button"
                  onClick={handleSaveResult}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:text-sm"
                >
                  <Save className="h-4 w-4" />
                  {duplicateScan ? 'Perbarui Nilai Siswa' : 'Simpan Hasil ke Rekap Nilai'}
                </button>
                <button
                  type="button"
                  onClick={() => setScanOutput(null)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Bersihkan &amp; Pindai Berikutnya
                </button>
              </div>
            </div>

            {/* Compact Quick Answer List for easy tap correction */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Koreksi Cepat per Nomor Soal
              </h3>
              <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                {editableAnswers.map((ans, qIdx) => {
                  const keyLetter = activeKey[qIdx] ?? 'A';
                  const isBonus = bonusSet.has(qIdx + 1) || keyLetter === 'BONUS';
                  const ok = isBonus || ans === keyLetter;
                  return (
                    <div
                      key={qIdx}
                      className="flex items-center justify-between rounded border border-slate-100 bg-slate-50 px-2 py-1 text-xs dark:border-slate-800 dark:bg-slate-800/60"
                    >
                      <span className="font-mono font-bold text-slate-600 dark:text-slate-400">
                        {String(qIdx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          ok
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : ans === 'KOSONG' || ans === 'GANDA'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {ans === 'KOSONG' ? '-' : ans === 'GANDA' ? '2x' : ans}
                        <span className="ml-1 text-[10px] text-slate-400">
                          ({isBonus ? 'BNS' : keyLetter})
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-10 dark:border-slate-700 dark:bg-slate-900">
          <ScanLine className="mx-auto h-9 w-9 text-[var(--app-accent-text)] sm:h-10 sm:w-10" />
          <h2 className="mt-2.5 font-display text-base font-bold text-slate-900 sm:mt-3 sm:text-lg dark:text-white">
            Siap Memindai Lembar Jawaban
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600 sm:mt-1.5 sm:text-sm dark:text-slate-400">
            Buka kamera perangkat untuk memindai langsung dengan pengunci anti-blur &amp; Flash otomatis, unggah foto LJK, atau klik <strong>Simulasi LJK</strong>.
          </p>
        </div>
      )}
    </div>
  );
};

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
    EXPLANATION_RUBRIC,
    type Analysis,
    type CardRecord,
    type Gap,
    type QuizQuestion,
    type SessionRecord,
    type YoutubeExplanation,
    type VideoPlace,
} from './types';
import { ArrowIcon, Badge, Button, Dot, Kbd, FeynmanScene, PlayIcon, cx } from './ui';
import { WORLD_COUNTRY_PATHS } from './world-map';

const VisualLesson = lazy(() => import('./visual-lesson'));

type GeoPoint = readonly [latitude: number, longitude: number];
type RobinsonRow = readonly [latitude: number, xScale: number, yScale: number];

const ROBINSON: RobinsonRow[] = [
    [0, 1, 0],
    [5, 0.9986, 0.062],
    [10, 0.9954, 0.124],
    [15, 0.99, 0.186],
    [20, 0.9822, 0.248],
    [25, 0.973, 0.31],
    [30, 0.96, 0.372],
    [35, 0.9427, 0.434],
    [40, 0.9216, 0.4958],
    [45, 0.8962, 0.5571],
    [50, 0.8679, 0.6176],
    [55, 0.835, 0.6769],
    [60, 0.7986, 0.7346],
    [65, 0.7597, 0.7903],
    [70, 0.7186, 0.8435],
    [75, 0.6732, 0.8936],
    [80, 0.6213, 0.9394],
    [85, 0.5722, 0.9761],
    [90, 0.5322, 1],
];

function inverseRobinson(x: number, y: number): GeoPoint {
    const normalizedY = Math.min(1, Math.abs((y - 253.5) / 253.5));
    let lower = ROBINSON[0];
    let upper = ROBINSON[ROBINSON.length - 1];
    for (let index = 1; index < ROBINSON.length; index += 1) {
        if (ROBINSON[index][2] >= normalizedY) {
            lower = ROBINSON[index - 1];
            upper = ROBINSON[index];
            break;
        }
    }
    const progress = (normalizedY - lower[2]) / Math.max(upper[2] - lower[2], 0.0001);
    const latitude = (lower[0] + (upper[0] - lower[0]) * progress) * (y < 253.5 ? 1 : -1);
    const xScale = lower[1] + (upper[1] - lower[1]) * progress;
    const longitude = Math.max(-180, Math.min(180, ((x - 500) / (500 * xScale)) * 180));
    return [latitude, longitude];
}

const COUNTRY_RINGS = Object.entries(WORLD_COUNTRY_PATHS).flatMap(([code, path]) => {
    const rings: GeoPoint[][] = [];
    let ring: GeoPoint[] = [];
    for (const match of path.matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)) {
        if (match[0][0] === 'M' && ring.length > 2) {
            rings.push(ring);
            ring = [];
        }
        ring.push(inverseRobinson(Number(match[1]), Number(match[2])));
    }
    if (ring.length > 2) rings.push(ring);
    return rings.map((points, index) => ({ key: `${code}-${index}`, points }));
});

function projectGeoPoint(
    [latitude, longitude]: GeoPoint,
    rotation: { latitude: number; longitude: number },
    radius = 128,
) {
    const lat0 = rotation.latitude * (Math.PI / 180);
    const lat = latitude * (Math.PI / 180);
    const delta = (longitude - rotation.longitude) * (Math.PI / 180);
    return {
        x: 160 + radius * Math.cos(lat) * Math.sin(delta),
        y: 160 - radius * (Math.cos(lat0) * Math.sin(lat) - Math.sin(lat0) * Math.cos(lat) * Math.cos(delta)),
        depth: Math.sin(lat0) * Math.sin(lat) + Math.cos(lat0) * Math.cos(lat) * Math.cos(delta),
    };
}

function projectGeoLine(points: GeoPoint[], rotation: { latitude: number; longitude: number }) {
    let d = '';
    let visible = false;
    for (const coordinate of points) {
        const point = projectGeoPoint(coordinate, rotation);
        if (point.depth > 0) {
            d += `${visible ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
            visible = true;
        } else {
            visible = false;
        }
    }
    return d;
}

const GRATICULE_LINES: GeoPoint[][] = [];
for (let latitude = -75; latitude <= 75; latitude += 15) {
    GRATICULE_LINES.push(Array.from({ length: 73 }, (_, index) => [latitude, index * 5 - 180] as const));
}
for (let longitude = -180; longitude < 180; longitude += 30) {
    GRATICULE_LINES.push(Array.from({ length: 61 }, (_, index) => [index * 3 - 90, longitude] as const));
}

function VideoGlobe({ places, note }: { places: VideoPlace[]; note: string }) {
    const [selectedName, setSelectedName] = useState(places[0]?.name ?? '');
    const [rotation, setRotation] = useState({ latitude: 8, longitude: 0 });
    const dragPoint = useRef<{ x: number; y: number } | null>(null);
    const selected = places.find((place) => place.name === selectedName) ?? places[0] ?? null;

    return (
        <aside className="flex h-[400px] shrink-0 flex-col overflow-hidden border-b border-[var(--line)] bg-[var(--panel)] lg:h-auto lg:w-[420px] lg:border-b-0 lg:border-l xl:w-[460px]">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--line)] px-4 py-3">
                <div>
                    <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--subtle)] uppercase">
                        video geography
                    </p>
                    <p className="mt-1 text-sm font-medium text-[var(--ink-strong)]">
                        {places.length ? `${places.length} places in the story` : 'Geography in context'}
                    </p>
                </div>
                <span className="font-mono text-[10px] text-[var(--subtle)]">
                    {places.length ? 'AI identified' : 'no locations'}
                </span>
            </div>

            <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-3 py-1 lg:justify-start lg:py-4">
                <svg
                    viewBox="0 0 320 320"
                    role="img"
                    aria-label={
                        places.length
                            ? `Interactive globe showing ${places.length} places from the video`
                            : 'Interactive globe with no places highlighted'
                    }
                    onPointerDown={(event) => {
                        dragPoint.current = { x: event.clientX, y: event.clientY };
                        event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={(event) => {
                        if (!dragPoint.current) return;
                        const deltaX = event.clientX - dragPoint.current.x;
                        const deltaY = event.clientY - dragPoint.current.y;
                        dragPoint.current = { x: event.clientX, y: event.clientY };
                        setRotation((value) => ({
                            longitude: value.longitude - deltaX * 0.55,
                            latitude: Math.max(-78, Math.min(78, value.latitude + deltaY * 0.45)),
                        }));
                    }}
                    onPointerUp={() => {
                        dragPoint.current = null;
                    }}
                    onPointerCancel={() => {
                        dragPoint.current = null;
                    }}
                    className="h-[230px] w-auto max-w-full shrink-0 touch-none cursor-grab active:cursor-grabbing lg:h-[380px]"
                >
                    <defs>
                        <radialGradient id="video-globe-fill" cx="34%" cy="28%" r="78%">
                            <stop offset="0%" stopColor="#17364a" />
                            <stop offset="100%" stopColor="#07111d" />
                        </radialGradient>
                        <clipPath id="video-globe-clip">
                            <circle cx="160" cy="160" r="128" />
                        </clipPath>
                    </defs>
                    <circle cx="160" cy="160" r="131" fill="none" stroke="#38bdf8" strokeOpacity=".25" />
                    <circle
                        cx="160"
                        cy="160"
                        r="128"
                        fill="url(#video-globe-fill)"
                        stroke="#67e8f9"
                        strokeOpacity=".38"
                    />
                    <g clipPath="url(#video-globe-clip)">
                        {COUNTRY_RINGS.map(({ key, points }) => {
                            const projected = projectGeoLine(points, rotation);
                            if (!projected) return null;
                            const isVisible = points.every((point) => projectGeoPoint(point, rotation).depth > 0);
                            return (
                                <path
                                    key={key}
                                    d={isVisible ? `${projected}Z` : projected}
                                    fill={isVisible ? '#174b3d' : 'none'}
                                    fillOpacity=".88"
                                    stroke="#8dbda7"
                                    strokeOpacity=".45"
                                    strokeWidth=".65"
                                />
                            );
                        })}
                        {GRATICULE_LINES.map((line, index) => (
                            <path
                                key={`grid-${index}`}
                                d={projectGeoLine(line, rotation)}
                                fill="none"
                                stroke="#48b8c8"
                                strokeOpacity=".18"
                                strokeWidth=".65"
                            />
                        ))}
                        {places.map((place, index) => {
                            const point = projectGeoPoint([place.latitude, place.longitude], rotation);
                            const active = selected?.name === place.name;
                            if (point.depth <= 0) return null;
                            return (
                                <g
                                    key={`${place.name}-${index}`}
                                    role="button"
                                    tabIndex={0}
                                    aria-label={`${place.name}: ${place.significance}`}
                                    onClick={() => setSelectedName(place.name)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter' || event.key === ' ') setSelectedName(place.name);
                                    }}
                                    className="cursor-pointer"
                                >
                                    <circle
                                        cx={point.x}
                                        cy={point.y}
                                        r={active ? 12 : 9}
                                        fill="#22d3ee"
                                        fillOpacity=".2"
                                    />
                                    <circle
                                        cx={point.x}
                                        cy={point.y}
                                        r={active ? 4.5 : 3.5}
                                        fill={active ? '#fef08a' : '#67e8f9'}
                                        stroke="#082f49"
                                        strokeWidth="1.5"
                                    />
                                    <title>
                                        {place.name}: {place.significance}
                                    </title>
                                </g>
                            );
                        })}
                    </g>
                </svg>
                <p className="mb-1 shrink-0 font-mono text-[9px] tracking-wide text-[var(--subtle)]">drag to rotate</p>

                {selected && places.length === 1 ? (
                    <div className="w-full max-w-sm border-t border-[var(--line)] px-2 py-3 lg:mt-2">
                        <p className="font-mono text-[10px] tracking-wider text-cyan-500 uppercase">{selected.name}</p>
                        <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{selected.significance}</p>
                    </div>
                ) : (
                    <p className="w-full max-w-sm border-t border-[var(--line)] px-2 py-3 text-xs leading-5 text-[var(--muted)] lg:mt-2">
                        {note ||
                            'This video does not rely on a specific place. The globe stays available for videos where geography helps explain the story.'}
                    </p>
                )}

                {places.length > 1 && (
                    <ul className="max-h-56 w-full max-w-sm space-y-1 overflow-y-auto px-2 pb-2 lg:max-h-80">
                        {places.map((place, index) => (
                            <li key={`${place.name}-list-${index}`}>
                                <button
                                    type="button"
                                    onClick={() => setSelectedName(place.name)}
                                    className={cx(
                                        'w-full rounded px-2 py-2 text-left transition',
                                        selected?.name === place.name ? 'bg-cyan-400/10' : 'hover:bg-[var(--editor)]',
                                    )}
                                >
                                    <span className="font-mono text-[10px] text-cyan-500">
                                        {String(index + 1).padStart(2, '0')} / {place.name}
                                    </span>
                                    <span className="mt-0.5 block text-xs leading-5 text-[var(--muted)]">
                                        {place.significance}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </aside>
    );
}

const PANE_HEADER =
    'flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--panel)] pr-2';
const TAB_ACTIVE =
    'flex h-full items-center gap-2 border-r border-[var(--line)] bg-[var(--canvas)] px-3 font-mono text-[12px] text-[var(--ink-strong)]';
const STATUS_BAR =
    'flex h-8 shrink-0 items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--panel)] px-3 font-mono text-[11px] text-[var(--muted)]';
const CONTROL =
    'w-full rounded-[5px] border border-[var(--line-strong)] bg-[var(--editor)] px-3 py-2 font-mono text-[13px] text-[var(--ink)] placeholder:text-[var(--subtle)] focus:border-[var(--blue)] focus:outline-none';

function PaneHeader({ file, path, meta }: { file: string; path: string; meta?: React.ReactNode }) {
    return (
        <div className={PANE_HEADER}>
            <div className="flex h-full items-center">
                <span className={TAB_ACTIVE}>
                    <Dot tone="blue" />
                    {file}
                </span>
                <span className="ml-3 hidden font-mono text-[11px] text-[var(--subtle)] select-none sm:inline">
                    {path}
                </span>
            </div>
            <div className="flex items-center gap-2">{meta}</div>
        </div>
    );
}

function RubricGuide({ compact = false }: { compact?: boolean }) {
    return (
        <ul className={cx(compact ? 'grid gap-x-4 gap-y-2 sm:grid-cols-2' : 'space-y-4')}>
            {EXPLANATION_RUBRIC.map((item) => (
                <li key={item.id} className="font-mono text-[11px] leading-relaxed">
                    <div className="flex items-baseline justify-between gap-2 text-[var(--ink)]">
                        <span>{item.label}</span>
                        <span className="shrink-0 text-[var(--blue)]">{item.points} pts</span>
                    </div>
                    <p className="mt-0.5 text-[var(--subtle)]">{item.prompt}</p>
                </li>
            ))}
        </ul>
    );
}

function Gutter({ lines, marks }: { lines: number; marks?: Record<number, 'red' | 'yellow'> }) {
    return (
        <div
            aria-hidden
            className="shrink-0 border-r border-[var(--line)] bg-[var(--editor)] py-4 pr-2.5 pl-3 text-right font-mono text-[12px] leading-6 text-[var(--subtle)] select-none"
        >
            {Array.from({ length: lines }, (_, index) => {
                const tone = marks?.[index + 1];

                return (
                    <div key={index} className="flex items-center justify-end gap-2">
                        {tone && (
                            <span style={{ color: `var(--${tone})` }} className="text-[9px]">
                                ●
                            </span>
                        )}
                        {index + 1}
                    </div>
                );
            })}
        </div>
    );
}

function WordCount({ value }: { value: string }) {
    const words = value.trim() ? value.trim().split(/\s+/).length : 0;

    return <span>{words} words</span>;
}

interface SpeechRecognitionResultLike {
    isFinal: boolean;
    length: number;
    [index: number]: { transcript: string };
}

interface SpeechRecognitionEventLike extends Event {
    resultIndex: number;
    results: {
        length: number;
        [index: number]: SpeechRecognitionResultLike;
    };
}

interface SpeechRecognitionLike {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: () => void;
    stop: () => void;
    abort: () => void;
    onresult: ((event: SpeechRecognitionEventLike) => void) | null;
    onerror: ((event: Event & { error: string }) => void) | null;
    onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function HomeScreen({
    topic,
    notes,
    onTopic,
    onNotes,
    onStart,
    onYoutube,
    youtubeLoading,
    youtubeError,
}: {
    topic: string;
    notes: string;
    onTopic: (value: string) => void;
    onNotes: (value: string) => void;
    onStart: () => void;
    onYoutube: (url: string) => void;
    youtubeLoading: boolean;
    youtubeError: string;
}) {
    const [showNotes, setShowNotes] = useState(notes.length > 0);
    const [inputMode, setInputMode] = useState<'topic' | 'youtube'>('topic');
    const [youtubeUrl, setYoutubeUrl] = useState('');

    return (
        <div className="animate-rise flex min-h-full flex-col">
            <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
                <div className="text-center">
                    <FeynmanScene className="mx-auto mb-6" />
                    <p className="font-mono text-[11px] text-[var(--subtle)]">learn by explaining</p>
                    <h1 className="mx-auto mt-3 max-w-xl text-[26px] leading-[1.15] font-semibold tracking-tight text-[var(--ink-strong)] sm:text-[32px]">
                        Explain it. Find out what needs fixing.
                    </h1>
                    <p className="mx-auto mt-3 max-w-lg text-[13px] leading-relaxed text-[var(--muted)]">
                        Explain a topic in your own words. Feynman shows what you know, what you missed, and how to
                        remember it better.
                    </p>
                </div>

                <div className="mt-7 overflow-hidden rounded-[6px] border border-[var(--line-strong)] bg-[var(--editor)]">
                    <div className="flex border-b border-[var(--line)] px-2 pt-2">
                        <button
                            type="button"
                            onClick={() => setInputMode('topic')}
                            className={cx(
                                'rounded-t-[5px] border border-b-0 px-3 py-1.5 font-mono text-[11px]',
                                inputMode === 'topic'
                                    ? 'border-[var(--line-strong)] bg-[var(--editor)] text-[var(--ink-strong)]'
                                    : 'border-transparent text-[var(--muted)]',
                            )}
                        >
                            type a topic
                        </button>
                        <button
                            type="button"
                            onClick={() => setInputMode('youtube')}
                            className={cx(
                                'rounded-t-[5px] border border-b-0 px-3 py-1.5 font-mono text-[11px]',
                                inputMode === 'youtube'
                                    ? 'border-[var(--line-strong)] bg-[var(--editor)] text-[var(--ink-strong)]'
                                    : 'border-transparent text-[var(--muted)]',
                            )}
                        >
                            YouTube link
                        </button>
                    </div>
                    {inputMode === 'topic' ? (
                        <>
                            <div className="flex items-center gap-2 border-b border-[var(--line)] px-3 py-2 font-mono text-[12px]">
                                <span className="text-[var(--subtle)] select-none">choose a topic</span>
                                <input
                                    value={topic}
                                    onChange={(event) => onTopic(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter' && topic.trim()) {
                                            event.preventDefault();
                                            onStart();
                                        }
                                    }}
                                    placeholder="osmosis"
                                    aria-label="Concept to explain"
                                    autoComplete="off"
                                    className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-[var(--ink-strong)] placeholder:text-[var(--subtle)] focus:outline-none"
                                />
                                <span className="caret h-3.5 w-[7px] bg-[var(--blue)]" aria-hidden />
                                <Kbd>↵</Kbd>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                                {['osmosis', 'photosynthesis', 'supply and demand', 'recursion'].map((suggestion) => (
                                    <button
                                        key={suggestion}
                                        type="button"
                                        onClick={() => onTopic(suggestion)}
                                        className="rounded-[3px] border border-[var(--line)] px-1.5 py-[2px] font-mono text-[11px] text-[var(--muted)] transition hover:border-[var(--blue)] hover:text-[var(--blue)]"
                                    >
                                        {suggestion}
                                    </button>
                                ))}
                                <span className="ml-auto flex items-center gap-2">
                                    <Button variant="ghost" size="sm" onClick={() => setShowNotes((open) => !open)}>
                                        {showNotes ? '− notes' : '+ add notes'}
                                    </Button>
                                    <Button
                                        size="sm"
                                        onClick={onStart}
                                        disabled={!topic.trim()}
                                        data-action="open-buffer"
                                    >
                                        Start explaining <ArrowIcon />
                                    </Button>
                                </span>
                            </div>
                        </>
                    ) : (
                        <div className="px-3 py-3">
                            <label
                                htmlFor="youtube-url"
                                className="mb-1.5 block font-mono text-[11px] text-[var(--subtle)]"
                            >
                                YouTube video link
                            </label>
                            <div className="flex items-center gap-2">
                                <input
                                    id="youtube-url"
                                    value={youtubeUrl}
                                    onChange={(event) => setYoutubeUrl(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter' && youtubeUrl.trim()) {
                                            event.preventDefault();
                                            onYoutube(youtubeUrl);
                                        }
                                    }}
                                    placeholder="https://youtube.com/watch?v=..."
                                    aria-label="YouTube video link"
                                    inputMode="url"
                                    className="min-w-0 flex-1 rounded-[5px] border border-[var(--line-strong)] bg-[var(--editor)] px-3 py-2 font-mono text-[12px] text-[var(--ink-strong)] placeholder:text-[var(--subtle)] focus:border-[var(--blue)] focus:outline-none"
                                />
                                <Button
                                    size="sm"
                                    onClick={() => onYoutube(youtubeUrl)}
                                    disabled={!youtubeUrl.trim() || youtubeLoading}
                                >
                                    {youtubeLoading ? 'checking…' : 'explain video'}
                                    {!youtubeLoading && <ArrowIcon />}
                                </Button>
                            </div>
                            {youtubeError && (
                                <p
                                    role="alert"
                                    className="mt-2 rounded-[4px] border border-[var(--red)]/30 bg-[var(--red-wash)] px-2.5 py-2 text-[12px] text-[var(--red)]"
                                >
                                    {youtubeError}
                                </p>
                            )}
                        </div>
                    )}
                </div>

                {showNotes && (
                    <div className="mt-3">
                        <label htmlFor="notes" className="mb-1 block font-mono text-[11px] text-[var(--subtle)]">
                            {'notes or facts from class (optional)'}
                        </label>
                        <textarea
                            id="notes"
                            value={notes}
                            onChange={(event) => onNotes(event.target.value)}
                            rows={3}
                            placeholder="Paste the definition or key facts from class."
                            className={cx(CONTROL, 'resize-y leading-6')}
                        />
                    </div>
                )}
            </div>

            <div className="border-t border-[var(--line)] px-5 py-2 font-mono text-[10px] text-[var(--subtle)] sm:px-8">
                Your answer, notes, or video transcript are sent to the configured AI provider. Saved sessions stay in
                this browser.
            </div>
        </div>
    );
}

export function TeachBackScreen({
    topic,
    explanation,
    submitError,
    loading,
    quizCount,
    onExplanation,
    onQuizCount,
    onSubmit,
    onBack,
}: {
    topic: string;
    explanation: string;
    submitError: string;
    loading: boolean;
    quizCount: number;
    onExplanation: (value: string) => void;
    onQuizCount: (value: number) => void;
    onSubmit: () => void;
    onBack: () => void;
}) {
    const [showHint, setShowHint] = useState(false);
    const [listening, setListening] = useState(false);
    const [voiceMessage, setVoiceMessage] = useState('');
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const explanationRef = useRef(explanation);
    const lineCount = Math.max(12, explanation.split('\n').length + 2);
    const words = explanation.trim() ? explanation.trim().split(/\s+/).length : 0;

    useEffect(() => {
        explanationRef.current = explanation;
    }, [explanation]);

    useEffect(() => {
        return () => {
            recognitionRef.current?.abort();
            recognitionRef.current = null;
        };
    }, []);

    const toggleVoice = async () => {
        if (listening) {
            recognitionRef.current?.stop();
            setListening(false);
            setVoiceMessage('Voice input stopped.');
            return;
        }

        if (!window.isSecureContext) {
            setVoiceMessage('Voice input needs a secure page (HTTPS or localhost). You can keep typing.');
            return;
        }

        const speechWindow = window as Window & {
            SpeechRecognition?: SpeechRecognitionConstructor;
            webkitSpeechRecognition?: SpeechRecognitionConstructor;
        };
        const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

        if (!Recognition) {
            setVoiceMessage('Voice input is not available in this browser. You can keep typing.');
            return;
        }

        let microphone: MediaStream | null = null;

        try {
            microphone = await navigator.mediaDevices?.getUserMedia({ audio: true });
        } catch (error) {
            const denied =
                error instanceof DOMException &&
                (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError');
            setVoiceMessage(
                denied
                    ? 'Microphone access was blocked. Allow microphone access in browser settings, then try again.'
                    : 'A microphone could not be found. Connect one or keep typing.',
            );
            return;
        }

        if (!microphone) {
            setVoiceMessage('A microphone could not be found. Connect one or keep typing.');
            return;
        }

        microphone.getTracks().forEach((track) => track.stop());

        const recognition = new Recognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = navigator.language || 'en-US';

        recognition.onresult = (event) => {
            let finalText = '';

            for (let index = event.resultIndex; index < event.results.length; index += 1) {
                const result = event.results[index];
                const transcript = result[0]?.transcript?.trim() ?? '';

                if (result.isFinal) {
                    finalText += `${transcript} `;
                }
            }

            if (finalText.trim()) {
                const current = explanationRef.current.trim();
                const next = current ? `${current} ${finalText.trim()}` : finalText.trim();
                explanationRef.current = next;
                onExplanation(next);
            }
        };

        recognition.onerror = (event) => {
            const messages: Record<string, string> = {
                'not-allowed': 'Microphone access was blocked. Allow it in browser settings or keep typing.',
                'audio-capture': 'No microphone was found. You can keep typing.',
                'no-speech': 'No speech was heard. Try again or keep typing.',
                network: 'Voice service is unavailable. You can keep typing.',
                aborted: 'Voice input stopped.',
            };

            setListening(false);
            setVoiceMessage(messages[event.error] ?? 'Voice input stopped. You can try again or keep typing.');
        };

        recognition.onend = () => {
            if (recognitionRef.current !== recognition) {
                return;
            }

            setListening(false);
            recognitionRef.current = null;
            setVoiceMessage((message) =>
                message.startsWith('Listening') ? 'Voice input stopped. You can try again.' : message,
            );
        };

        recognitionRef.current = recognition;

        try {
            recognition.start();
            setListening(true);
            setVoiceMessage('Listening… speak clearly.');
        } catch {
            setListening(false);
            setVoiceMessage('Voice input could not start. You can keep typing.');
        }
    };

    return (
        <div className="animate-rise flex h-full flex-col">
            <PaneHeader
                file={topic}
                path="practice"
                meta={
                    <>
                        <span className="font-mono text-[11px] text-[var(--subtle)]">editing</span>
                        <Dot tone="yellow" />
                    </>
                }
            />

            <div className="flex min-h-0 flex-1">
                <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex min-h-[46vh] flex-1 flex-col sm:min-h-[52vh]">
                        <div className="border-b border-[var(--line)] px-4 pt-4 pb-3">
                            <p className="font-mono text-[11px] text-[var(--subtle)]">explain it</p>
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                                <h1 className="text-xl font-semibold tracking-tight text-[var(--ink-strong)]">
                                    What is {topic}, in your own words?
                                </h1>
                                <button
                                    type="button"
                                    onClick={toggleVoice}
                                    aria-pressed={listening}
                                    className={cx(
                                        'inline-flex h-8 items-center gap-2 rounded-[5px] border px-2.5 font-mono text-[11px] transition',
                                        listening
                                            ? 'border-[var(--red)] bg-[var(--red-wash)] text-[var(--red)]'
                                            : 'border-[var(--line-strong)] bg-[var(--editor)] text-[var(--ink)] hover:border-[var(--blue)]',
                                    )}
                                >
                                    <span
                                        className={cx(
                                            'flex h-2.5 w-2.5 rounded-full',
                                            listening ? 'animate-pulse bg-[var(--red)]' : 'bg-[var(--muted)]',
                                        )}
                                        aria-hidden
                                    />
                                    {listening ? 'stop voice' : 'use voice'}
                                </button>
                            </div>
                            {voiceMessage && (
                                <p
                                    role="status"
                                    className={cx(
                                        'mt-2 font-mono text-[11px]',
                                        listening ? 'text-[var(--blue)]' : 'text-[var(--muted)]',
                                    )}
                                >
                                    {voiceMessage}
                                </p>
                            )}
                            {submitError && (
                                <p
                                    role="alert"
                                    className="mt-3 rounded-[4px] border border-[var(--red)]/40 bg-[var(--red-wash)] px-2.5 py-2 font-mono text-[11px] leading-relaxed text-[var(--red)]"
                                >
                                    {submitError}
                                </p>
                            )}
                            <div className="mt-3 flex items-center justify-between gap-3">
                                <label htmlFor="quiz-count" className="font-mono text-[11px] text-[var(--subtle)]">
                                    quiz questions
                                </label>
                                <select
                                    id="quiz-count"
                                    value={quizCount}
                                    onChange={(event) => onQuizCount(Number(event.target.value))}
                                    className="h-8 rounded-[5px] border border-[var(--line-strong)] bg-[var(--editor)] px-2 font-mono text-[12px] text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none"
                                    aria-label="Number of quiz questions"
                                >
                                    {Array.from({ length: 10 }, (_, index) => index + 1).map((count) => (
                                        <option key={count} value={count}>
                                            {count}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <section className="border-b border-[var(--line)] bg-[var(--panel)] p-3 lg:hidden">
                            <div className="mb-2 flex items-center justify-between font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                what to cover <span>100 points</span>
                            </div>
                            <RubricGuide compact />
                        </section>
                        <div className="flex min-h-0 flex-1">
                            <Gutter lines={lineCount} />
                            <textarea
                                value={explanation}
                                onChange={(event) => {
                                    explanationRef.current = event.target.value;
                                    onExplanation(event.target.value);
                                }}
                                onKeyDown={(event) => {
                                    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                                        event.preventDefault();

                                        if (words >= 4 && !loading) {
                                            onSubmit();
                                        }
                                    }
                                }}
                                rows={12}
                                placeholder={`${topic} is…`}
                                spellCheck={false}
                                autoFocus
                                className="min-h-[36vh] w-full resize-none bg-[var(--editor)] p-4 font-mono text-[14px] leading-6 text-[var(--ink-strong)] caret-[var(--blue)] placeholder:text-[var(--subtle)] focus:outline-none"
                            />
                        </div>
                    </div>

                    <div className={STATUS_BAR}>
                        <div className="flex items-center gap-3">
                            <WordCount value={explanation} />
                        </div>
                        <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={onBack}>
                                close
                            </Button>
                            <Button
                                size="sm"
                                onClick={onSubmit}
                                disabled={words < 4 || loading}
                                data-action="run-check"
                            >
                                {loading ? (
                                    <>
                                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--on-blue)]/40 border-t-[var(--on-blue)]" />
                                        checking
                                    </>
                                ) : (
                                    <>
                                        <PlayIcon /> check explanation{' '}
                                        <span className="hidden sm:inline-flex">
                                            <Kbd>⌘↵</Kbd>
                                        </span>
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>

                <aside className="hidden w-64 shrink-0 border-l border-[var(--line)] bg-[var(--panel)] lg:block">
                    <div className="flex h-9 items-center justify-between border-b border-[var(--line)] px-3 font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                        weighted rubric <span>100 pts</span>
                    </div>
                    <div className="space-y-4 p-3 font-mono text-[11px] leading-relaxed text-[var(--muted)]">
                        <RubricGuide />
                        <button
                            type="button"
                            onClick={() => setShowHint((open) => !open)}
                            className="text-[var(--blue)] hover:underline"
                        >
                            {showHint ? '− hint' : '+ hint'}
                        </button>
                        {showHint && (
                            <p className="border-l border-[var(--blue)]/50 pl-2 text-[var(--subtle)]">
                                Use these as checkpoints, not a script. Some details may not fit every topic.
                            </p>
                        )}
                    </div>
                </aside>
            </div>
        </div>
    );
}

function renderMarkedLine(line: string, gaps: Gap[]) {
    let found: { gap: Gap; at: number } | null = null;

    for (const gap of gaps) {
        if (!gap.quote) {
            continue;
        }

        const at = line.toLowerCase().indexOf(gap.quote.toLowerCase());

        if (at >= 0 && (!found || at < found.at)) {
            found = { gap, at };
        }
    }

    if (!found) {
        return line || '\u00a0';
    }

    return (
        <>
            {line.slice(0, found.at)}
            <mark className="mark mark-fresh rounded-[2px] px-[1px]" title={found.gap.correction}>
                {line.slice(found.at, found.at + found.gap.quote.length)}
            </mark>
            {line.slice(found.at + found.gap.quote.length)}
        </>
    );
}

export function FeedbackScreen({
    topic,
    explanation,
    analysis,
    onRetry,
    onQuiz,
}: {
    topic: string;
    explanation: string;
    analysis: Analysis;
    onRetry: () => void;
    onQuiz: () => void;
}) {
    const filename = topic;
    const lines = explanation.split('\n');
    const marks: Record<number, 'red'> = {};
    const missedCriteria = EXPLANATION_RUBRIC.map((criterion) => {
        const result = analysis.rubric.find((item) => item.criterion === criterion.id);
        return { ...criterion, earned: result?.earned ?? 0, feedback: result?.feedback ?? criterion.prompt };
    }).filter((criterion) => criterion.earned < criterion.points);

    lines.forEach((line, index) => {
        const hit = analysis.gaps.some((gap) => gap.quote && line.toLowerCase().includes(gap.quote.toLowerCase()));

        if (hit) {
            marks[index + 1] = 'red';
        }
    });

    return (
        <div className="animate-rise flex h-full flex-col">
            <PaneHeader
                file={filename}
                path="practice"
                meta={
                    <>
                        <Badge tone="blue">AI assessment</Badge>
                        <span className="hidden font-mono text-[11px] text-[var(--red)] sm:inline">
                            {missedCriteria.length} {missedCriteria.length === 1 ? 'area to build' : 'areas to build'}
                        </span>
                    </>
                }
            />

            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
                <div className="min-w-0 flex-1 overflow-y-auto">
                    <div className="border-b border-[var(--line)] px-4 py-4">
                        <p className="font-mono text-[11px] text-[var(--subtle)]">feedback</p>
                        <h1 className="mt-1 max-w-2xl text-xl leading-snug font-semibold tracking-tight text-[var(--ink-strong)]">
                            {analysis.summary}
                        </h1>
                    </div>

                    <section className="border-b border-[var(--line)] px-4 py-4">
                        <div className="mb-3 flex items-center justify-between font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                            weighted rubric
                            <span className="text-[var(--ink-strong)]">{analysis.score} / 100</span>
                        </div>
                        <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                            {EXPLANATION_RUBRIC.map((criterion) => {
                                const result = analysis.rubric.find((item) => item.criterion === criterion.id);
                                const earned = result?.earned ?? 0;
                                const percentage = Math.min(100, Math.round((earned / criterion.points) * 100));

                                return (
                                    <li key={criterion.id} className="min-w-0 font-mono text-[11px]">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[var(--ink)]">{criterion.label}</span>
                                            <span className="shrink-0 text-[var(--muted)]">
                                                {earned}/{criterion.points} pts
                                            </span>
                                        </div>
                                        <div
                                            className="mt-1 h-1 overflow-hidden rounded-full bg-[var(--line)]"
                                            role="progressbar"
                                            aria-label={`${criterion.label} points`}
                                            aria-valuemin={0}
                                            aria-valuemax={criterion.points}
                                            aria-valuenow={earned}
                                        >
                                            <div
                                                className="h-full rounded-full bg-[var(--blue)]"
                                                style={{ width: `${percentage}%` }}
                                            />
                                        </div>
                                        <p className="mt-1 leading-relaxed text-[var(--subtle)]">
                                            {result?.feedback ?? criterion.prompt}
                                        </p>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>

                    <div className="flex items-stretch border-b border-[var(--line)]">
                        <Gutter lines={Math.max(lines.length, 8)} marks={marks} />
                        <div className="min-w-0 flex-1 space-y-0 py-4 pr-4 pl-4 font-mono text-[13px] leading-6 text-[var(--ink)]">
                            {lines.map((line, index) => (
                                <div key={index} className="break-words whitespace-pre-wrap">
                                    {renderMarkedLine(line, analysis.gaps)}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="border-b border-[var(--line)] px-4 py-4">
                        <div className="mb-2 flex items-center justify-between">
                            <div>
                                <p className="font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                    reference explanation
                                </p>
                                <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">
                                    Use this as one accurate way to explain the topic. Your wording can differ.
                                </p>
                            </div>
                            <ReadAloudButton text={`${analysis.simpleVersion} ${analysis.analogy}`} />
                        </div>
                        <div className="overflow-hidden rounded-[5px] border border-[var(--line)] font-mono text-[12px] leading-6">
                            <p className="border-b border-[var(--line)] bg-[var(--green-wash)] px-3 py-1.5 text-[var(--ink)]">
                                <span className="mr-2 text-[var(--green)]">example</span>
                                {analysis.simpleVersion}
                            </p>
                            <p className="bg-[var(--panel)] px-3 py-1.5 text-[var(--muted)]">
                                <span className="mr-2 text-[var(--subtle)]">memory hook</span>
                                {analysis.analogy}
                            </p>
                        </div>
                    </div>

                    {analysis.strengths.length > 0 && (
                        <div className="px-4 py-4">
                            <p className="mb-2 font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                what you got right
                            </p>
                            <ul className="space-y-1 font-mono text-[12px] leading-relaxed">
                                {analysis.strengths.map((strength, index) => (
                                    <li key={index} className="flex gap-2 text-[var(--muted)]">
                                        <span className="text-[var(--green)]">✓</span>
                                        {strength}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>

                <aside className="flex min-h-0 max-h-[45vh] shrink-0 flex-col overflow-hidden border-t border-[var(--line)] bg-[var(--panel)] lg:max-h-none lg:w-72 lg:border-t-0 lg:border-l">
                    <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--line)] px-3 font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                        next learning steps <span>{missedCriteria.length}</span>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {missedCriteria.length ? (
                            <ul className="divide-y divide-[var(--line)]">
                                {missedCriteria.map((criterion) => (
                                    <li
                                        key={criterion.id}
                                        className="px-3 py-2.5 font-mono text-[11px] leading-relaxed"
                                    >
                                        <div className="flex items-baseline justify-between gap-2">
                                            <p className="text-[var(--ink)]">{criterion.label}</p>
                                            <span className="shrink-0 text-[var(--red)]">
                                                {criterion.points - criterion.earned} pts available
                                            </span>
                                        </div>
                                        <p className="mt-1 text-[var(--subtle)]">{criterion.feedback}</p>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="px-3 py-3 font-mono text-[11px] leading-relaxed text-[var(--muted)]">
                                All five rubric requirements are covered. Try the quick check to test your
                                understanding.
                            </p>
                        )}
                        {analysis.gaps.length > 0 && (
                            <section className="border-t border-[var(--line)]">
                                <h2 className="px-3 py-2 font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                    corrections
                                </h2>
                                <ul className="divide-y divide-[var(--line)]">
                                    {analysis.gaps.map((gap, index) => (
                                        <li
                                            key={`${gap.type}-${index}`}
                                            className="px-3 py-2.5 font-mono text-[11px] leading-relaxed"
                                        >
                                            {gap.quote && <p className="text-[var(--red)]">“{gap.quote}”</p>}
                                            <p className={gap.quote ? 'mt-1 text-[var(--ink)]' : 'text-[var(--ink)]'}>
                                                {gap.correction}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </div>
                </aside>
            </div>

            <div className={STATUS_BAR}>
                <span>
                    {missedCriteria.length} {missedCriteria.length === 1 ? 'area to build' : 'areas to build'} ·{' '}
                    {analysis.score}/100
                </span>
                <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={onRetry}>
                        rewrite
                    </Button>
                    <Button size="sm" onClick={onQuiz} disabled={analysis.quiz.length === 0} data-action="run-checks">
                        {analysis.quiz.length ? 'answer questions' : 'quiz unavailable'} <PlayIcon />
                    </Button>
                </div>
            </div>
        </div>
    );
}

export function QuickCheckScreen({
    topic,
    questions,
    onBack,
    onComplete,
}: {
    topic: string;
    questions: QuizQuestion[];
    onBack: () => void;
    onComplete: (correct: number, total: number) => void;
}) {
    const [index, setIndex] = useState(0);
    const [selected, setSelected] = useState<number | null>(null);
    const [answers, setAnswers] = useState<boolean[]>([]);
    const [revealed, setRevealed] = useState(false);
    const [dragged, setDragged] = useState<number | null>(null);
    const [orderedItems, setOrderedItems] = useState<number[]>(() =>
        questions[0]?.type === 'order' ? questions[0].items.map((_, itemIndex) => itemIndex) : [],
    );
    const [matches, setMatches] = useState<Array<number | null>>(() =>
        questions[0]?.type === 'match' ? questions[0].pairs.map(() => null) : [],
    );

    const question = questions[index];
    const isCorrect = question
        ? question.type === 'mcq' || question.type === 'scenario_mcq'
            ? selected === question.answer
            : question.type === 'order'
              ? orderedItems.length === question.correctOrder.length &&
                orderedItems.every((item, position) => item === question.correctOrder[position])
              : matches.length === question.pairs.length && matches.every((match, position) => match === position)
        : false;
    const last = index === questions.length - 1;

    const choose = (option: number) => {
        if (revealed || (question.type !== 'mcq' && question.type !== 'scenario_mcq')) {
            return;
        }

        setSelected(option);
        setRevealed(true);
        setAnswers((previous) => [...previous, option === question.answer]);
    };

    const checkAnswer = () => {
        if (!question || revealed) return;
        setRevealed(true);
        setAnswers((previous) => [...previous, isCorrect]);
    };

    const moveItem = (from: number, to: number) => {
        setOrderedItems((previous) => {
            if (to < 0 || to >= previous.length) return previous;
            const next = [...previous];
            const [item] = next.splice(from, 1);
            next.splice(to, 0, item);
            return next;
        });
    };

    const next = () => {
        if (last) {
            onComplete(answers.filter(Boolean).length, questions.length);
            return;
        }

        const nextIndex = index + 1;
        const nextQuestion = questions[nextIndex];
        setIndex(nextIndex);
        setSelected(null);
        setRevealed(false);
        setDragged(null);
        setOrderedItems(nextQuestion.type === 'order' ? nextQuestion.items.map((_, itemIndex) => itemIndex) : []);
        setMatches(nextQuestion.type === 'match' ? nextQuestion.pairs.map(() => null) : []);
    };

    if (!question) {
        return (
            <div className="animate-rise flex h-full flex-col">
                <PaneHeader file="quick check" path="questions" />
                <div className="flex flex-1 items-center justify-center px-6 text-center font-mono text-sm text-[var(--muted)]">
                    The AI assessment did not return a usable quiz. Your feedback and answer are saved.
                </div>
                <div className={STATUS_BAR}>
                    <button type="button" onClick={onBack} className="hover:text-[var(--ink)]">
                        ← back to feedback
                    </button>
                </div>
            </div>
        );
    }

    const canCheck =
        question.type === 'order' || (question.type === 'match' && matches.every((match) => match !== null));
    const optionOrder =
        question.type === 'match'
            ? question.pairs.map((_, optionIndex) => (optionIndex + 1) % question.pairs.length)
            : [];

    return (
        <div className="animate-rise flex h-full flex-col">
            <PaneHeader
                file={`${topic.toLowerCase().replace(/\s+/g, '-')}-questions`}
                path="questions"
                meta={
                    <span className="font-mono text-[11px] text-[var(--muted)]">
                        question {index + 1}/{questions.length}
                    </span>
                }
            />

            <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
                <div className="mx-auto max-w-3xl">
                    <div className="flex gap-1.5">
                        {questions.map((_, position) => (
                            <span
                                key={position}
                                className={cx(
                                    'h-[3px] flex-1 rounded-full',
                                    position < index
                                        ? answers[position]
                                            ? 'bg-[var(--green)]'
                                            : 'bg-[var(--red)]'
                                        : position === index
                                          ? 'bg-[var(--blue)]'
                                          : 'bg-[var(--line)]',
                                )}
                            />
                        ))}
                    </div>

                    <h1 className="mt-6 text-lg leading-snug font-semibold tracking-tight text-[var(--ink-strong)] sm:text-xl">
                        {question.question}
                    </h1>

                    {question.type === 'scenario_mcq' && (
                        <div className="mt-4 rounded-md border-l-2 border-[var(--blue)] bg-[var(--blue-wash)] px-4 py-3 text-sm leading-6 text-[var(--ink)]">
                            {question.scenario}
                        </div>
                    )}

                    {(question.type === 'mcq' || question.type === 'scenario_mcq') && (
                        <div className="mt-5 overflow-hidden rounded-[6px] border border-[var(--line)]">
                            {question.options.map((option, position) => {
                                const chosen = selected === position;
                                const correct = revealed && position === question.answer;
                                const wrong = chosen && revealed && !correct;
                                return (
                                    <button
                                        key={position}
                                        type="button"
                                        onClick={() => choose(position)}
                                        disabled={revealed}
                                        data-option={position}
                                        className={cx(
                                            'flex w-full items-start gap-3 border-b border-[var(--line)] px-3 py-2.5 text-left font-mono text-[12.5px] leading-relaxed transition last:border-b-0',
                                            !revealed && 'hover:bg-[var(--panel)]',
                                            correct && 'bg-[var(--green-wash)] text-[var(--green)]',
                                            wrong && 'bg-[var(--red-wash)] text-[var(--red)]',
                                        )}
                                    >
                                        <span
                                            className={cx(
                                                'mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[3px] border font-mono text-[10px]',
                                                correct
                                                    ? 'border-[var(--green)]'
                                                    : wrong
                                                      ? 'border-[var(--red)]'
                                                      : 'border-[var(--line-strong)] text-[var(--muted)]',
                                            )}
                                        >
                                            {correct ? '✓' : wrong ? '✕' : String.fromCharCode(97 + position)}
                                        </span>
                                        <span className="text-inherit">{option}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {question.type === 'order' && (
                        <ol className="mt-5 space-y-2" aria-label="Arrange these steps in order">
                            {orderedItems.map((itemIndex, position) => {
                                const inPlace = question.correctOrder[position] === itemIndex;
                                return (
                                    <li
                                        key={itemIndex}
                                        draggable={!revealed}
                                        onDragStart={() => setDragged(position)}
                                        onDragOver={(event) => event.preventDefault()}
                                        onDrop={(event) => {
                                            event.preventDefault();
                                            if (dragged !== null) moveItem(dragged, position);
                                            setDragged(null);
                                        }}
                                        onDragEnd={() => setDragged(null)}
                                        className={cx(
                                            'flex items-center gap-2 rounded-md border px-3 py-2.5 font-mono text-sm',
                                            revealed
                                                ? inPlace
                                                    ? 'border-[var(--green)] bg-[var(--green-wash)]'
                                                    : 'border-[var(--red)] bg-[var(--red-wash)]'
                                                : 'cursor-grab border-[var(--line)] bg-[var(--panel)]',
                                        )}
                                    >
                                        <span className="w-6 text-[var(--subtle)]">{position + 1}.</span>
                                        <span className="min-w-0 flex-1">{question.items[itemIndex]}</span>
                                        {!revealed && (
                                            <>
                                                <button
                                                    type="button"
                                                    aria-label={`Move ${question.items[itemIndex]} up`}
                                                    disabled={position === 0}
                                                    onClick={() => moveItem(position, position - 1)}
                                                    className="px-1 text-[var(--muted)] disabled:opacity-30"
                                                >
                                                    ↑
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label={`Move ${question.items[itemIndex]} down`}
                                                    disabled={position === orderedItems.length - 1}
                                                    onClick={() => moveItem(position, position + 1)}
                                                    className="px-1 text-[var(--muted)] disabled:opacity-30"
                                                >
                                                    ↓
                                                </button>
                                                <span aria-hidden className="text-[var(--subtle)]">
                                                    ⠿
                                                </span>
                                            </>
                                        )}
                                    </li>
                                );
                            })}
                        </ol>
                    )}

                    {question.type === 'match' && (
                        <div className="mt-5 space-y-3">
                            {question.pairs.map((pair, pairIndex) => (
                                <label
                                    key={pairIndex}
                                    className="grid items-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] p-3 sm:grid-cols-[1fr_auto_1fr]"
                                >
                                    <span className="text-sm leading-5 text-[var(--ink-strong)]">{pair.left}</span>
                                    <span aria-hidden className="hidden text-[var(--subtle)] sm:inline">
                                        ↔
                                    </span>
                                    <select
                                        value={matches[pairIndex] ?? ''}
                                        disabled={revealed}
                                        onChange={(event) => {
                                            const value = event.target.value === '' ? null : Number(event.target.value);
                                            setMatches((previous) =>
                                                previous.map((match, index) => (index === pairIndex ? value : match)),
                                            );
                                        }}
                                        className="min-w-0 rounded border border-[var(--line-strong)] bg-[var(--canvas)] px-2 py-2 text-sm text-[var(--ink)]"
                                    >
                                        <option value="">Choose a match</option>
                                        {optionOrder.map((optionIndex) => (
                                            <option
                                                key={optionIndex}
                                                value={optionIndex}
                                                disabled={matches.some(
                                                    (match, row) => match === optionIndex && row !== pairIndex,
                                                )}
                                            >
                                                {question.pairs[optionIndex].right}
                                            </option>
                                        ))}
                                    </select>
                                    {revealed && (
                                        <span
                                            className={
                                                matches[pairIndex] === pairIndex
                                                    ? 'text-xs text-[var(--green)]'
                                                    : 'text-xs text-[var(--red)]'
                                            }
                                        >
                                            {matches[pairIndex] === pairIndex ? 'matched' : `Correct: ${pair.right}`}
                                        </span>
                                    )}
                                </label>
                            ))}
                        </div>
                    )}

                    {revealed && (
                        <div
                            className={cx(
                                'mt-4 border-l-2 py-2 pl-3 font-mono text-[12px] leading-relaxed',
                                isCorrect
                                    ? 'border-[var(--green)] text-[var(--muted)]'
                                    : 'border-[var(--red)] text-[var(--muted)]',
                            )}
                        >
                            <span className={isCorrect ? 'text-[var(--green)]' : 'text-[var(--red)]'}>
                                {isCorrect ? '✓ correct ' : '✕ not quite '}
                            </span>
                            {question.explanation}
                        </div>
                    )}
                </div>
            </div>

            <div className={STATUS_BAR}>
                <button type="button" onClick={onBack} className="hover:text-[var(--ink)]">
                    ← back to feedback
                </button>
                <Button
                    size="sm"
                    onClick={revealed ? next : checkAnswer}
                    disabled={!revealed && !canCheck}
                    data-action={revealed ? 'quiz-next' : 'quiz-check'}
                >
                    {revealed ? (last ? 'finish' : 'next') : 'check answer'} <ArrowIcon />
                </Button>
            </div>
        </div>
    );
}

export function VideoExplanationScreen({
    video,
    onBack,
    onTeachBack,
    onQuiz,
    quizResult,
    quizLoading,
    quizError,
}: {
    video: YoutubeExplanation;
    onBack: () => void;
    onTeachBack: () => void;
    onQuiz: () => void;
    quizResult: { correct: number; total: number } | null;
    quizLoading: boolean;
    quizError: string;
}) {
    const [showVisualLesson, setShowVisualLesson] = useState(true);

    return (
        <div className="animate-rise flex h-full flex-col">
            <PaneHeader
                file="YouTube video"
                path="video story"
                meta={<Badge tone="cyan">{video.slides.length} scenes</Badge>}
            />

            <div className="flex min-h-0 flex-1 flex-col-reverse overflow-hidden lg:flex-row">
                <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-7">
                    <article className="mx-auto max-w-5xl space-y-8 pb-6">
                        <header className="relative isolate overflow-hidden rounded-2xl bg-[#101827] px-5 py-7 text-white shadow-xl sm:px-8 sm:py-9">
                            <div
                                aria-hidden
                                className="absolute -top-24 right-0 -z-10 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl"
                            />
                            <div
                                aria-hidden
                                className="absolute -bottom-32 left-1/3 -z-10 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl"
                            />
                            <div className="grid gap-9 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-cyan-200 uppercase">
                                        <span>Feynman Lens</span>
                                        <span className="text-white/30">/</span>
                                        <span>video field guide</span>
                                    </div>
                                    <h1 className="mt-5 max-w-3xl text-3xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">
                                        {video.title}
                                    </h1>
                                    <div className="mt-7 max-w-2xl border-l-2 border-cyan-300 pl-4 sm:pl-5">
                                        <p className="font-mono text-[11px] tracking-[0.16em] text-cyan-200 uppercase">
                                            the premise
                                        </p>
                                        <p className="mt-2 text-base leading-7 text-white/90 sm:text-lg">
                                            {video.premise}
                                        </p>
                                    </div>
                                    <p className="mt-5 max-w-2xl text-sm leading-6 text-white/65">
                                        <span className="mr-2 font-mono text-cyan-200 uppercase">the goal</span>
                                        {video.goal}
                                    </p>
                                </div>

                                <div className="rounded-xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm sm:p-5">
                                    <div className="flex items-center justify-between gap-3">
                                        <p className="font-mono text-[11px] tracking-[0.16em] text-white/55 uppercase">
                                            the story path
                                        </p>
                                        <span className="font-mono text-[11px] text-cyan-200">
                                            {video.slides.length} scenes
                                        </span>
                                    </div>
                                    <ol className="mt-4 space-y-0">
                                        {video.slides.slice(0, 4).map((slide, index) => (
                                            <li
                                                key={`${slide.title}-${index}`}
                                                className="relative flex gap-3 pb-4 last:pb-0"
                                            >
                                                {index < Math.min(video.slides.length, 4) - 1 && (
                                                    <span
                                                        aria-hidden
                                                        className="absolute top-6 left-[11px] h-[calc(100%-12px)] w-px bg-white/15"
                                                    />
                                                )}
                                                <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-cyan-200/40 bg-[#17283b] font-mono text-[10px] text-cyan-100">
                                                    {String(index + 1).padStart(2, '0')}
                                                </span>
                                                <span className="min-w-0 pt-0.5">
                                                    <span className="block font-mono text-[10px] tracking-wide text-white/45 uppercase">
                                                        {slide.label}
                                                    </span>
                                                    <span className="mt-0.5 block text-sm leading-5 font-medium text-white/90">
                                                        {slide.title}
                                                    </span>
                                                </span>
                                            </li>
                                        ))}
                                    </ol>
                                    {video.slides.length > 4 && (
                                        <p className="mt-4 border-t border-white/10 pt-3 font-mono text-[10px] text-white/45">
                                            + {video.slides.length - 4} more scenes in the visual story
                                        </p>
                                    )}
                                </div>
                            </div>
                        </header>

                        <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--editor)] shadow-sm">
                            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] px-5 py-4 sm:px-6">
                                <div className="flex items-center gap-3">
                                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--blue-wash)] text-[var(--blue)]">
                                        <PlayIcon />
                                    </span>
                                    <div>
                                        <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--subtle)] uppercase">
                                            watch the idea unfold
                                        </p>
                                        <p className="mt-0.5 text-sm font-medium text-[var(--ink-strong)]">
                                            A visual story shaped around this video
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowVisualLesson((show) => !show)}
                                    aria-expanded={showVisualLesson}
                                    className="rounded-md border border-[var(--line-strong)] px-3 py-1.5 font-mono text-[11px] text-[var(--muted)] transition hover:border-[var(--blue)] hover:text-[var(--blue)]"
                                >
                                    {showVisualLesson ? 'hide animation' : 'show animation'}
                                </button>
                            </div>
                            {showVisualLesson && (
                                <div className="bg-slate-950 p-2 sm:p-4">
                                    <Suspense
                                        fallback={
                                            <div className="flex aspect-video items-center justify-center font-mono text-sm text-white/60">
                                                building the visual story…
                                            </div>
                                        }
                                    >
                                        <VisualLesson slides={video.slides} />
                                    </Suspense>
                                </div>
                            )}
                        </section>

                        <section className="grid gap-6 lg:grid-cols-[0.7fr_1.3fr] lg:gap-12">
                            <div className="lg:sticky lg:top-6 lg:self-start">
                                <p className="font-mono text-[11px] tracking-[0.16em] text-[var(--blue)] uppercase">
                                    01 / the through-line
                                </p>
                                <h2 className="mt-2 text-2xl leading-tight font-semibold tracking-tight text-[var(--ink-strong)]">
                                    What the whole video is saying
                                </h2>
                                <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                                    A plain-language explanation that connects the opening idea to the conclusion.
                                </p>
                            </div>
                            <div className="border-l-2 border-[var(--line-strong)] pl-5 sm:pl-7">
                                <p className="text-sm leading-7 whitespace-pre-line text-[var(--ink)] sm:text-base">
                                    {video.explanation}
                                </p>
                            </div>
                        </section>

                        {video.keyPoints.length > 0 && (
                            <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-6 sm:px-7 sm:py-8">
                                <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4">
                                    <div>
                                        <p className="font-mono text-[11px] tracking-[0.16em] text-[var(--blue)] uppercase">
                                            02 / what matters
                                        </p>
                                        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--ink-strong)]">
                                            The ideas worth keeping
                                        </h2>
                                    </div>
                                    <span className="font-mono text-[11px] text-[var(--subtle)]">
                                        {video.keyPoints.length} takeaways
                                    </span>
                                </div>
                                <ol className="mt-2 grid gap-x-8 sm:grid-cols-2">
                                    {video.keyPoints.map((point, index) => (
                                        <li
                                            key={`${point.title}-${index}`}
                                            className="grid grid-cols-[42px_1fr] gap-3 border-b border-[var(--line)] py-5 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0"
                                        >
                                            <span className="pt-0.5 font-mono text-xl font-medium text-[var(--blue)]/70">
                                                {String(index + 1).padStart(2, '0')}
                                            </span>
                                            <div>
                                                <h3 className="text-base leading-6 font-semibold text-[var(--ink-strong)]">
                                                    {point.title}
                                                </h3>
                                                <p className="mt-1.5 text-sm leading-6 text-[var(--ink)]">
                                                    {point.detail}
                                                </p>
                                                <p className="mt-3 border-l border-[var(--blue)]/50 pl-3 text-xs leading-5 text-[var(--muted)]">
                                                    {point.significance}
                                                </p>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            </section>
                        )}

                        <footer className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--editor)] px-5 py-5 sm:px-7">
                            <div>
                                <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--subtle)] uppercase">
                                    your turn
                                </p>
                                <p className="mt-1 text-base font-medium text-[var(--ink-strong)]">
                                    Can you explain the main idea in your own words?
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button onClick={onQuiz} disabled={quizLoading}>
                                    {quizLoading
                                        ? 'making quiz…'
                                        : quizResult
                                          ? `do the quiz again · ${quizResult.correct}/${quizResult.total}`
                                          : 'do a quiz'}{' '}
                                    <ArrowIcon />
                                </Button>
                                <Button variant="outline" onClick={onTeachBack}>
                                    try the Feynman exercise <ArrowIcon />
                                </Button>
                                <Button variant="outline" onClick={onBack}>
                                    choose another video
                                </Button>
                                {quizError && (
                                    <p role="alert" className="w-full text-xs text-[var(--red)]">
                                        {quizError}
                                    </p>
                                )}
                            </div>
                        </footer>
                    </article>
                </main>
                <VideoGlobe places={video.places ?? []} note={video.geographyNote ?? ''} />
            </div>
        </div>
    );
}

export function SavedScreen({
    topic,
    analysis,
    quizCorrect,
    quizTotal,
    onAnother,
    onCards,
}: {
    topic: string;
    analysis: Analysis;
    quizCorrect: number;
    quizTotal: number;
    onAnother: () => void;
    onCards: () => void;
}) {
    const nextCriterion = EXPLANATION_RUBRIC.map((criterion) => {
        const result = analysis.rubric.find((item) => item.criterion === criterion.id);
        return { ...criterion, earned: result?.earned ?? 0, feedback: result?.feedback ?? criterion.prompt };
    })
        .filter((criterion) => criterion.earned < criterion.points)
        .sort((left, right) => right.points - right.earned - (left.points - left.earned))[0];
    const cleared = quizCorrect === quizTotal && analysis.score >= 80;

    return (
        <div className="animate-rise flex h-full flex-col">
            <PaneHeader
                file="session complete"
                path="your progress"
                meta={<Badge tone={cleared ? 'green' : 'yellow'}>{cleared ? 'clear' : 'keep practicing'}</Badge>}
            />

            <div className="flex-1 overflow-y-auto px-5 py-8 sm:px-8">
                <div className="mx-auto max-w-2xl">
                    <h1 className="mt-2 text-2xl leading-tight font-semibold tracking-tight text-[var(--ink-strong)]">
                        You finished {topic}.
                    </h1>

                    <div className="mt-6 rounded-[6px] border border-[var(--line)] font-mono text-[12px]">
                        <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2">
                            <span className="text-[var(--subtle)]">understanding</span>
                            <span className="text-[var(--ink-strong)]">{analysis.score}/100</span>
                        </div>
                        <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2">
                            <span className="text-[var(--subtle)]">questions right</span>
                            <span className={cleared ? 'text-[var(--green)]' : 'text-[var(--yellow)]'}>
                                {quizCorrect}/{quizTotal}
                            </span>
                        </div>
                        <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2">
                            <span className="text-[var(--subtle)]">points still available</span>
                            <span className="text-[var(--ink-strong)]">{100 - analysis.score}</span>
                        </div>
                        <div className="px-3 py-2">
                            <p className="text-[var(--subtle)]">a useful next step</p>
                            {nextCriterion ? (
                                <>
                                    <p className="mt-1 text-[var(--ink-strong)]">{nextCriterion.label}</p>
                                    <p className="mt-1 text-[var(--muted)]">{nextCriterion.feedback}</p>
                                </>
                            ) : (
                                <p className="mt-1 text-[var(--green)]">All five rubric requirements are covered.</p>
                            )}
                        </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-2">
                        <Button onClick={onCards}>
                            open saved topics <ArrowIcon />
                        </Button>
                        <Button variant="outline" onClick={onAnother}>
                            start another
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function ReviewScreen({
    cards,
    sessions,
    onReview,
    onRemove,
    onStart,
    onOpenSession,
}: {
    cards: CardRecord[];
    sessions: SessionRecord[];
    onReview: (card: CardRecord) => void;
    onRemove: (id: string) => void;
    onStart: () => void;
    onOpenSession: (session: SessionRecord) => void;
}) {
    const [tab, setTab] = useState<'cards' | 'log'>('cards');
    const scoredSessions = sessions.filter((session) => !session.youtube);
    const average = scoredSessions.length
        ? Math.round(scoredSessions.reduce((sum, session) => sum + session.score, 0) / scoredSessions.length)
        : 0;

    return (
        <div className="animate-rise flex h-full flex-col">
            <div className="flex h-9 shrink-0 items-stretch border-b border-[var(--line)] bg-[var(--panel)] pr-2">
                <button
                    type="button"
                    onClick={() => setTab('cards')}
                    className={cx(
                        'flex items-center gap-2 border-r border-[var(--line)] px-3 font-mono text-[12px]',
                        tab === 'cards'
                            ? 'bg-[var(--canvas)] text-[var(--ink-strong)]'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]',
                    )}
                >
                    topics
                    <span className="text-[var(--subtle)]">{cards.length}</span>
                </button>
                <button
                    type="button"
                    onClick={() => setTab('log')}
                    className={cx(
                        'flex items-center gap-2 border-r border-[var(--line)] px-3 font-mono text-[12px]',
                        tab === 'log'
                            ? 'bg-[var(--canvas)] text-[var(--ink-strong)]'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]',
                    )}
                >
                    study log
                </button>
                <span className="ml-auto flex items-center">
                    <Button size="sm" onClick={onStart}>
                        start another <ArrowIcon />
                    </Button>
                </span>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
                <div className="mx-auto max-w-3xl">
                    {tab === 'cards' ? (
                        cards.length === 0 ? (
                            <div className="border border-dashed border-[var(--line-strong)] px-6 py-12 text-center">
                                <p className="font-mono text-[12px] text-[var(--muted)]">
                                    No saved topics yet. Finish a quiz to add one here.
                                </p>
                                <div className="mt-4">
                                    <Button size="sm" onClick={onStart}>
                                        start explaining
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                                {cards.map((card) => (
                                    <li key={card.id} className="group flex items-center gap-3 py-2.5">
                                        <button
                                            type="button"
                                            onClick={() => onReview(card)}
                                            className="flex min-w-0 flex-1 items-center gap-3 text-left font-mono text-[12px]"
                                        >
                                            <span className="text-[var(--subtle)] group-hover:text-[var(--blue)]">
                                                ❯
                                            </span>
                                            <span className="w-40 shrink-0 truncate text-[var(--ink-strong)]">
                                                {card.topic}
                                            </span>
                                            <span className="hidden min-w-0 flex-1 truncate text-[var(--subtle)] md:block">
                                                {card.misconception}
                                            </span>
                                            <span className="shrink-0 text-[var(--muted)]">{card.score}</span>
                                            <span className="hidden shrink-0 text-[var(--subtle)] sm:block">
                                                {new Date(card.createdAt).toLocaleDateString()}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onRemove(card.id)}
                                            aria-label={`Remove ${card.topic}`}
                                            className="shrink-0 rounded-[3px] px-1.5 text-[var(--subtle)] opacity-0 transition hover:text-[var(--red)] group-hover:opacity-100"
                                        >
                                            ✕
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )
                    ) : (
                        <div className="font-mono text-[12px] leading-6">
                            <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-[var(--subtle)]">
                                <span>
                                    study visits <span className="text-[var(--ink-strong)]">{sessions.length}</span>
                                </span>
                                <span>
                                    average score{' '}
                                    <span className="text-[var(--ink-strong)]">
                                        {scoredSessions.length ? average : '—'}
                                    </span>
                                </span>
                            </div>
                            {sessions.length === 0 ? (
                                <p className="text-[var(--muted)]">No study sessions yet</p>
                            ) : (
                                <div>
                                    <p className="text-[var(--subtle)]">Recent study sessions</p>
                                    <ul className="mt-2 space-y-0.5">
                                        {sessions.slice(0, 12).map((session) => {
                                            const bars = Math.max(1, Math.round(session.score / 10));

                                            return (
                                                <li key={session.id} className="flex items-baseline gap-3">
                                                    <span className="shrink-0 text-[var(--subtle)]">
                                                        {new Date(session.createdAt).toLocaleDateString(undefined, {
                                                            month: 'short',
                                                            day: '2-digit',
                                                        })}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenSession(session)}
                                                        className="flex min-w-0 flex-1 items-baseline gap-3 text-left hover:text-[var(--blue)]"
                                                    >
                                                        <span className="w-32 shrink-0 truncate text-[var(--ink)]">
                                                            {session.topic}
                                                        </span>
                                                        {session.youtube ? (
                                                            <span className="text-[var(--blue)]">▶ video</span>
                                                        ) : (
                                                            <>
                                                                <span className="text-[var(--blue)]" aria-hidden>
                                                                    {'▇'.repeat(bars)}
                                                                    <span className="text-[var(--line)]">
                                                                        {'▇'.repeat(10 - bars)}
                                                                    </span>
                                                                </span>
                                                                <span className="ml-auto text-[var(--muted)]">
                                                                    {session.score}
                                                                </span>
                                                            </>
                                                        )}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function ReadAloudButton({ text }: { text: string }) {
    const speak = () => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            return;
        }

        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    };

    return (
        <button
            type="button"
            onClick={speak}
            className="flex items-center gap-1 font-mono text-[10px] text-[var(--subtle)] hover:text-[var(--ink)]"
        >
            <PlayIcon /> read
        </button>
    );
}

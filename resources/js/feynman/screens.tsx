import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
    EXPLANATION_RUBRIC,
    type Analysis,
    type CardRecord,
    type Gap,
    type QuizQuestion,
    type SessionRecord,
    type YoutubeExplanation,
} from './types';
import { ArrowIcon, Badge, Button, Dot, Kbd, FeynmanScene, PlayIcon, cx } from './ui';

const VisualLesson = lazy(() => import('./visual-lesson'));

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
                <span className="text-[var(--muted)]">tip</span> Press ⌘↵ to check · your answers stay on this device
            </div>
        </div>
    );
}

export function TeachBackScreen({
    topic,
    explanation,
    loading,
    quizCount,
    onExplanation,
    onQuizCount,
    onSubmit,
    onBack,
}: {
    topic: string;
    explanation: string;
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

function gapLabel(type: Gap['type']) {
    if (type === 'misconception') return 'wrong idea';
    if (type === 'missing') return 'missing detail';
    return 'needs more clarity';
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
    source,
    degraded,
    onRetry,
    onQuiz,
}: {
    topic: string;
    explanation: string;
    analysis: Analysis;
    source: 'llm' | 'demo' | null;
    degraded: boolean;
    onRetry: () => void;
    onQuiz: () => void;
}) {
    const filename = topic;
    const lines = explanation.split('\n');
    const marks: Record<number, 'red'> = {};

    lines.forEach((line, index) => {
        const hit = analysis.gaps.some((gap) => gap.quote && line.toLowerCase().includes(gap.quote.toLowerCase()));

        if (hit) {
            marks[index + 1] = 'red';
        }
    });

    const matched = Object.keys(marks).length;

    return (
        <div className="animate-rise flex h-full flex-col">
            <PaneHeader
                file={filename}
                path="practice"
                meta={
                    <>
                        <Badge tone={degraded ? 'yellow' : source === 'llm' ? 'blue' : 'neutral'}>
                            {degraded ? 'check unavailable' : source === 'llm' ? 'smart check' : 'practice'}
                        </Badge>
                        <span className="hidden font-mono text-[11px] text-[var(--red)] sm:inline">
                            {analysis.gaps.length} {analysis.gaps.length === 1 ? 'thing to fix' : 'things to fix'}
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

                    {matched === 0 && analysis.gaps.length > 0 && (
                        <p className="border-b border-[var(--line)] px-4 py-2 font-mono text-[11px] text-[var(--subtle)]">
                            {'// read through the points to review →'}
                        </p>
                    )}

                    <div className="border-b border-[var(--line)] px-4 py-4">
                        <div className="mb-2 flex items-center justify-between">
                            <p className="font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                clearer explanation
                            </p>
                            <ReadAloudButton text={`${analysis.simpleVersion} ${analysis.analogy}`} />
                        </div>
                        <div className="overflow-hidden rounded-[5px] border border-[var(--line)] font-mono text-[12px] leading-6">
                            <p className="border-b border-[var(--line)] bg-[var(--green-wash)] px-3 py-1.5 text-[var(--ink)]">
                                <span className="mr-2 text-[var(--green)]">+</span>
                                {analysis.simpleVersion}
                            </p>
                            <p className="bg-[var(--panel)] px-3 py-1.5 text-[var(--muted)]">
                                <span className="mr-2 text-[var(--subtle)]">#</span>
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

                <aside className="border-t border-[var(--line)] bg-[var(--panel)] lg:w-72 lg:shrink-0 lg:border-t-0 lg:border-l">
                    <div className="flex h-9 items-center justify-between border-b border-[var(--line)] px-3 font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                        things to work on <span>{analysis.gaps.length}</span>
                    </div>
                    <ul className="divide-y divide-[var(--line)] lg:max-h-[52vh] lg:overflow-y-auto">
                        {analysis.gaps.map((gap, index) => (
                            <li key={index} className="flex gap-2 px-3 py-2.5 font-mono text-[11px] leading-relaxed">
                                <span className="mt-[2px] text-[var(--red)]">●</span>
                                <div className="min-w-0">
                                    <p className="text-[var(--ink)]">{gapLabel(gap.type)}</p>
                                    <p className="mt-0.5 line-clamp-2 text-[var(--subtle)]">
                                        {gap.quote || gap.correction}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </aside>
            </div>

            <div className={STATUS_BAR}>
                <span>
                    {analysis.gaps.length} {analysis.gaps.length === 1 ? 'thing to work on' : 'things to work on'} ·{' '}
                    {analysis.score}/100
                </span>
                <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={onRetry}>
                        rewrite
                    </Button>
                    <Button size="sm" onClick={onQuiz} data-action="run-checks">
                        answer questions <PlayIcon />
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

    const question = questions[index];
    const isCorrect = selected !== null && selected === question.answer;
    const last = index === questions.length - 1;

    const choose = (option: number) => {
        if (selected !== null) {
            return;
        }

        setSelected(option);
        setAnswers((previous) => [...previous, option === question.answer]);
    };

    const next = () => {
        if (last) {
            onComplete(answers.filter(Boolean).length, questions.length);
            return;
        }

        setIndex((value) => value + 1);
        setSelected(null);
    };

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

                    <div className="mt-5 overflow-hidden rounded-[6px] border border-[var(--line)]">
                        {question.options.map((option, position) => {
                            const chosen = selected === position;
                            const correct = selected !== null && position === question.answer;
                            const wrong = chosen && !correct;

                            return (
                                <button
                                    key={position}
                                    type="button"
                                    onClick={() => choose(position)}
                                    disabled={selected !== null}
                                    data-option={position}
                                    className={cx(
                                        'flex w-full items-start gap-3 border-b border-[var(--line)] px-3 py-2.5 text-left font-mono text-[12.5px] leading-relaxed transition last:border-b-0',
                                        selected === null && 'hover:bg-[var(--panel)]',
                                        correct && 'bg-[var(--green-wash)] text-[var(--green)]',
                                        wrong && 'bg-[var(--red-wash)] text-[var(--red)]',
                                        chosen && !correct && !wrong && 'bg-[var(--blue-wash)]',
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

                    {selected !== null && (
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
                <Button size="sm" onClick={next} disabled={selected === null} data-action="quiz-next">
                    {last ? 'finish' : 'next'} <ArrowIcon />
                </Button>
            </div>
        </div>
    );
}

export function VideoExplanationScreen({
    video,
    onBack,
    onTeachBack,
}: {
    video: YoutubeExplanation;
    onBack: () => void;
    onTeachBack: () => void;
}) {
    const [showVisualLesson, setShowVisualLesson] = useState(false);

    return (
        <div className="animate-rise flex h-full flex-col">
            <PaneHeader
                file="YouTube video"
                path="clear explanation"
                meta={<Badge tone="blue">transcript found</Badge>}
            />

            <div className="flex-1 overflow-y-auto px-5 py-8 sm:px-8">
                <article className="mx-auto max-w-4xl">
                    <p className="font-mono text-[11px] text-[var(--subtle)]">what this video explains</p>
                    <h1 className="mt-2 text-2xl leading-tight font-semibold tracking-tight text-[var(--ink-strong)]">
                        {video.title}
                    </h1>

                    <section className="mt-6 rounded-[6px] border border-[var(--line)] bg-[var(--editor)] px-4 py-4">
                        <h2 className="font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                            simple explanation
                        </h2>
                        <p className="mt-3 text-[15px] leading-7 text-[var(--ink)] whitespace-pre-line">
                            {video.explanation}
                        </p>
                    </section>

                    <section className="mt-4 rounded-[6px] border border-[var(--line)] px-4 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                    visual lesson
                                </h2>
                                <p className="mt-1 text-[13px] text-[var(--muted)]">
                                    Watch a short animation of the main ideas.
                                </p>
                            </div>
                            <Button
                                variant="outline"
                                onClick={() => setShowVisualLesson((show) => !show)}
                                aria-expanded={showVisualLesson}
                            >
                                {showVisualLesson ? (
                                    'hide lesson'
                                ) : (
                                    <>
                                        <PlayIcon /> watch lesson
                                    </>
                                )}
                            </Button>
                        </div>
                        {showVisualLesson && (
                            <div className="mt-4 overflow-hidden rounded-[5px] border border-[var(--line)]">
                                <Suspense
                                    fallback={
                                        <div className="flex aspect-video items-center justify-center font-mono text-[12px] text-[var(--muted)]">
                                            loading visual lesson…
                                        </div>
                                    }
                                >
                                    <VisualLesson
                                        title={video.title}
                                        explanation={video.explanation}
                                        keyPoints={video.keyPoints}
                                    />
                                </Suspense>
                            </div>
                        )}
                    </section>

                    {video.keyPoints.length > 0 && (
                        <section className="mt-4 rounded-[6px] border border-[var(--line)] px-4 py-4">
                            <h2 className="font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                key points
                            </h2>
                            <ul className="mt-3 space-y-2">
                                {video.keyPoints.map((point, index) => (
                                    <li
                                        key={`${point}-${index}`}
                                        className="flex gap-2 text-[14px] leading-6 text-[var(--ink)]"
                                    >
                                        <span className="shrink-0 text-[var(--blue)]">{index + 1}.</span>
                                        <span>{point}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <div className="mt-6 flex flex-wrap gap-2">
                        <Button onClick={onTeachBack}>
                            explain this topic myself <ArrowIcon />
                        </Button>
                        <Button variant="outline" onClick={onBack}>
                            back
                        </Button>
                    </div>
                </article>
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
    const gap = analysis.gaps[0];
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
                            <span className="text-[var(--subtle)]">ideas to review</span>
                            <span className="text-[var(--ink-strong)]">{analysis.gaps.length}</span>
                        </div>
                        {gap && (
                            <div className="px-3 py-2">
                                <p className="text-[var(--subtle)]">thing to remember</p>
                                <p className="mt-1 text-[var(--red)]">{gap.quote || analysis.summary}</p>
                                <p className="mt-1 text-[var(--ink)]">
                                    <span className="text-[var(--green)]">fix&nbsp;</span>
                                    {gap.correction}
                                </p>
                            </div>
                        )}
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
}: {
    cards: CardRecord[];
    sessions: SessionRecord[];
    onReview: (card: CardRecord) => void;
    onRemove: (id: string) => void;
    onStart: () => void;
}) {
    const [tab, setTab] = useState<'cards' | 'log'>('cards');
    const average = sessions.length
        ? Math.round(sessions.reduce((sum, session) => sum + session.score, 0) / sessions.length)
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
                                    <span className="text-[var(--ink-strong)]">{sessions.length ? average : '—'}</span>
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
                                                    <span className="w-32 shrink-0 truncate text-[var(--ink)]">
                                                        {session.topic}
                                                    </span>
                                                    <span className="text-[var(--blue)]" aria-hidden>
                                                        {'▇'.repeat(bars)}
                                                        <span className="text-[var(--line)]">
                                                            {'▇'.repeat(10 - bars)}
                                                        </span>
                                                    </span>
                                                    <span className="ml-auto text-[var(--muted)]">{session.score}</span>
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

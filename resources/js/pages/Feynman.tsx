import { Head } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';

import { analyzeOffline } from '../feynman/demo';
import {
    FeedbackScreen,
    HomeScreen,
    QuickCheckScreen,
    ReviewScreen,
    SavedScreen,
    TeachBackScreen,
    VideoExplanationScreen,
} from '../feynman/screens';
import {
    loadCards,
    loadSessions,
    loadTheme,
    newId,
    removeCard,
    saveCard,
    saveSession,
    saveTheme,
} from '../feynman/storage';
import type {
    Analysis,
    AnalyzeResponse,
    CardRecord,
    SessionRecord,
    YoutubeExplanation,
    YoutubeResponse,
} from '../feynman/types';
import { Dot, MoonIcon, SunIcon, Wordmark, cx } from '../feynman/ui';

type Step = 'home' | 'teach' | 'feedback' | 'quiz' | 'saved' | 'video';
type View = 'practice' | 'learn';

export default function Feynman({ llmConfigured }: { llmConfigured: boolean }) {
    const [view, setView] = useState<View>('practice');
    const [step, setStep] = useState<Step>('home');
    const [topic, setTopic] = useState('');
    const [notes, setNotes] = useState('');
    const [explanation, setExplanation] = useState('');
    const [analysis, setAnalysis] = useState<Analysis | null>(null);
    const [source, setSource] = useState<'llm' | 'demo' | null>(null);
    const [degraded, setDegraded] = useState(false);
    const [loading, setLoading] = useState(false);
    const [quizCorrect, setQuizCorrect] = useState(0);
    const [quizTotal, setQuizTotal] = useState(0);
    const [cards, setCards] = useState<CardRecord[]>([]);
    const [sessions, setSessions] = useState<SessionRecord[]>([]);
    const [theme, setTheme] = useState<'light' | 'dark'>('light');
    const [youtubeVideo, setYoutubeVideo] = useState<YoutubeExplanation | null>(null);
    const [youtubeLoading, setYoutubeLoading] = useState(false);
    const [youtubeError, setYoutubeError] = useState('');
    const [quizCount, setQuizCount] = useState(3);

    useEffect(() => {
        setCards(loadCards());
        setSessions(loadSessions());

        const stored = loadTheme();
        const preferred = stored ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        setTheme(preferred);
    }, []);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
        saveTheme(theme);
    }, [theme]);

    const modeLabel = useMemo(() => (llmConfigured ? 'ready' : 'practice mode'), [llmConfigured]);

    function start(topicValue?: string) {
        if (topicValue !== undefined) {
            setTopic(topicValue);
        }

        setExplanation('');
        setAnalysis(null);
        setSource(null);
        setDegraded(false);
        setStep('teach');
        setView('practice');
    }

    function review(card: CardRecord) {
        setTopic(card.topic);
        setNotes('');
        setExplanation('');
        setAnalysis(null);
        setSource(null);
        setStep('teach');
        setView('practice');
    }

    function restart() {
        setStep('teach');
    }

    async function submitYoutube(url: string) {
        setYoutubeLoading(true);
        setYoutubeError('');
        setYoutubeVideo(null);

        try {
            const response = await fetch('/api/feynman/youtube', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ url }),
            });

            if (!response.ok) {
                let serverMessage = '';
                try {
                    const body = (await response.json()) as { message?: string; error?: string };
                    serverMessage = body.error || body.message || '';
                } catch {
                    serverMessage = '';
                }
                setYoutubeError(
                    serverMessage || 'The YouTube video could not be checked. The app server may need to be restarted.',
                );
                return;
            }

            const data = (await response.json()) as YoutubeResponse;
            if (data.explanation) {
                setTopic(data.explanation.title);
                setNotes(data.explanation.transcript);
                setYoutubeVideo(data.explanation);
                setStep('video');
            } else {
                setYoutubeError(
                    data.error || 'This video could not be explained because a readable transcript was not found.',
                );
            }
        } catch {
            setYoutubeError('The YouTube video could not be checked. Check the link and try again.');
        } finally {
            setYoutubeLoading(false);
        }
    }

    function teachBackAboutVideo() {
        setExplanation('');
        setStep('teach');
    }

    async function submit() {
        setLoading(true);

        try {
            const response = await fetch('/api/feynman/analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ topic, notes: notes || null, explanation, quizCount }),
            });

            if (!response.ok) {
                throw new Error(`analyze failed: ${response.status}`);
            }

            const data = (await response.json()) as AnalyzeResponse;

            if (data.source === 'llm' && data.analysis) {
                setAnalysis(data.analysis);
                setSource('llm');
                setDegraded(false);
            } else {
                setAnalysis(analyzeOffline(topic, notes, explanation, quizCount));
                setSource('demo');
                setDegraded(Boolean(data.degraded));
            }
        } catch {
            setAnalysis(analyzeOffline(topic, notes, explanation, quizCount));
            setSource('demo');
            setDegraded(true);
        } finally {
            setLoading(false);
            setStep('feedback');
        }
    }

    function completeQuiz(correct: number, total: number) {
        if (!analysis) {
            return;
        }

        setQuizCorrect(correct);
        setQuizTotal(total);

        const gap = analysis.gaps[0];
        const now = new Date().toISOString();

        setCards(
            saveCard({
                id: newId(),
                topic,
                misconception: gap?.quote || analysis.summary,
                correction: gap?.correction || analysis.simpleVersion,
                score: analysis.score,
                createdAt: now,
            }),
        );
        setSessions(saveSession({ id: newId(), topic, score: analysis.score, createdAt: now }));
        setStep('saved');
    }

    function remove(id: string) {
        setCards(removeCard(id));
    }

    function resetToHome() {
        setStep('home');
        setTopic('');
        setNotes('');
        setExplanation('');
        setAnalysis(null);
        setYoutubeVideo(null);
        setYoutubeError('');
    }

    const navItems = [
        { value: 'practice' as const, label: 'practice' },
        { value: 'learn' as const, label: 'saved topics' },
    ];

    return (
        <>
            <Head title="Feynman Lens — explain it, then prove it" />

            <div className="feynman-app flex h-dvh flex-col overflow-hidden bg-[var(--canvas)] text-[var(--ink)]">
                <header className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--panel)] px-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <button
                            type="button"
                            onClick={() => {
                                setView('practice');
                                resetToHome();
                            }}
                            className="lg:hidden"
                        >
                            <Wordmark />
                        </button>
                        <span className="hidden min-w-0 items-center gap-2 font-mono text-[11px] text-[var(--subtle)] lg:flex">
                            <span>Feynman Lens</span>
                            <span className="text-[var(--line-strong)]">/</span>
                            <span className="text-[var(--ink)]">{view === 'learn' ? 'saved topics' : 'practice'}</span>
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <nav className="mr-1 flex items-center lg:hidden">
                            {navItems.map((item) => (
                                <button
                                    key={item.value}
                                    type="button"
                                    onClick={() => setView(item.value)}
                                    className={cx(
                                        'rounded-[4px] px-2 py-1 font-mono text-[11px]',
                                        view === item.value
                                            ? 'bg-[var(--canvas)] text-[var(--ink-strong)]'
                                            : 'text-[var(--muted)]',
                                    )}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </nav>

                        <span className="hidden items-center gap-1.5 rounded-[3px] border border-[var(--line)] px-1.5 py-[2px] font-mono text-[10px] text-[var(--muted)] sm:flex">
                            <Dot tone={llmConfigured ? 'green' : 'yellow'} />
                            {modeLabel}
                        </span>

                        <button
                            type="button"
                            onClick={() => setTheme((value) => (value === 'dark' ? 'light' : 'dark'))}
                            aria-label="Toggle color theme"
                            className="flex h-7 w-7 items-center justify-center rounded-[4px] border border-[var(--line)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                        >
                            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
                        </button>
                    </div>
                </header>

                <div className="flex min-h-0 flex-1">
                    <aside className="hidden w-56 shrink-0 flex-col border-r border-[var(--line)] bg-[var(--panel)] lg:flex">
                        <button
                            type="button"
                            onClick={() => {
                                setView('practice');
                                resetToHome();
                            }}
                            className="flex h-10 items-center border-b border-[var(--line)] px-3 text-left"
                        >
                            <Wordmark />
                        </button>

                        <nav className="space-y-0.5 p-2">
                            {navItems.map((item) => (
                                <button
                                    key={item.value}
                                    type="button"
                                    onClick={() => setView(item.value)}
                                    className={cx(
                                        'flex w-full items-center gap-2 rounded-[4px] px-2 py-1.5 text-left font-mono text-[12px] transition',
                                        view === item.value
                                            ? 'bg-[var(--canvas)] text-[var(--ink-strong)]'
                                            : 'text-[var(--muted)] hover:bg-[var(--canvas)]/60 hover:text-[var(--ink)]',
                                    )}
                                >
                                    <span className="text-[var(--subtle)]">
                                        {item.value === 'practice' ? '❯' : '≡'}
                                    </span>
                                    {item.label}
                                </button>
                            ))}
                        </nav>

                        <div className="mt-3 flex min-h-0 flex-1 flex-col">
                            <div className="flex items-center justify-between px-3 font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                recent sessions <span>{sessions.length}</span>
                            </div>
                            <ul className="mt-1 min-h-0 flex-1 overflow-y-auto px-1 pb-2">
                                {sessions.length === 0 && (
                                    <li className="px-2 py-1 font-mono text-[11px] text-[var(--subtle)]">
                                        no recent sessions
                                    </li>
                                )}
                                {sessions.slice(0, 12).map((session) => (
                                    <li key={session.id}>
                                        <button
                                            type="button"
                                            onClick={() => start(session.topic)}
                                            className="group flex w-full items-center gap-2 rounded-[4px] px-2 py-1 text-left font-mono text-[11px] text-[var(--muted)] hover:bg-[var(--canvas)]/60 hover:text-[var(--ink)]"
                                        >
                                            <span className="text-[var(--subtle)] group-hover:text-[var(--blue)]">
                                                ·
                                            </span>
                                            <span className="min-w-0 flex-1 truncate">{session.topic}</span>
                                            <span className="text-[var(--subtle)]">{session.score}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <section className="mt-5 px-3 pb-5">
                            <h2 className="font-mono text-[10px] tracking-wider text-[var(--subtle)] uppercase">
                                how it works
                            </h2>
                            <ol className="mt-2 space-y-2 font-mono text-[10px] leading-snug text-[var(--muted)]">
                                <li className="flex gap-1.5">
                                    <span className="text-[var(--blue)]">01</span>
                                    <span>explain it in your own words</span>
                                </li>
                                <li className="flex gap-1.5">
                                    <span className="text-[var(--blue)]">02</span>
                                    <span>see what you missed</span>
                                </li>
                                <li className="flex gap-1.5">
                                    <span className="text-[var(--blue)]">03</span>
                                    <span>try a short quiz</span>
                                </li>
                            </ol>
                        </section>

                        <div className="mt-auto space-y-1 border-t border-[var(--line)] p-3 font-mono text-[10px] text-[var(--subtle)]">
                            <div className="flex items-center justify-between">
                                <span>checker</span>
                                <span className="text-[var(--muted)]">{modeLabel}</span>
                            </div>
                        </div>
                    </aside>

                    <main className="min-w-0 flex-1 overflow-y-auto">
                        {view === 'learn' ? (
                            <div className="h-full">
                                <ReviewScreen
                                    cards={cards}
                                    sessions={sessions}
                                    onReview={review}
                                    onRemove={remove}
                                    onStart={() => start()}
                                />
                            </div>
                        ) : (
                            <>
                                {step === 'home' && (
                                    <HomeScreen
                                        topic={topic}
                                        notes={notes}
                                        onTopic={setTopic}
                                        onNotes={setNotes}
                                        onStart={() => start()}
                                        onYoutube={submitYoutube}
                                        youtubeLoading={youtubeLoading}
                                        youtubeError={youtubeError}
                                    />
                                )}

                                {step === 'video' && youtubeVideo && (
                                    <div className="h-full">
                                        <VideoExplanationScreen
                                            video={youtubeVideo}
                                            onBack={() => setStep('home')}
                                            onTeachBack={teachBackAboutVideo}
                                        />
                                    </div>
                                )}

                                {step === 'teach' && (
                                    <div className="h-full">
                                        <TeachBackScreen
                                            topic={topic}
                                            explanation={explanation}
                                            loading={loading}
                                            quizCount={quizCount}
                                            onExplanation={setExplanation}
                                            onQuizCount={setQuizCount}
                                            onSubmit={submit}
                                            onBack={() => setStep('home')}
                                        />
                                    </div>
                                )}

                                {step === 'feedback' && analysis && (
                                    <div className="h-full">
                                        <FeedbackScreen
                                            topic={topic}
                                            explanation={explanation}
                                            analysis={analysis}
                                            source={source}
                                            degraded={degraded}
                                            onRetry={restart}
                                            onQuiz={() => setStep('quiz')}
                                        />
                                    </div>
                                )}

                                {step === 'quiz' && analysis && (
                                    <div className="h-full">
                                        <QuickCheckScreen
                                            topic={topic}
                                            questions={analysis.quiz}
                                            onBack={() => setStep('feedback')}
                                            onComplete={completeQuiz}
                                        />
                                    </div>
                                )}

                                {step === 'saved' && analysis && (
                                    <div className="h-full">
                                        <SavedScreen
                                            topic={topic}
                                            analysis={analysis}
                                            quizCorrect={quizCorrect}
                                            quizTotal={quizTotal}
                                            onAnother={() => start()}
                                            onCards={() => setView('learn')}
                                        />
                                    </div>
                                )}
                            </>
                        )}
                    </main>
                </div>
            </div>
        </>
    );
}

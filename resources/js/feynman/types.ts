export type GapKind = 'misconception' | 'missing' | 'vague';

export interface Gap {
    quote: string;
    type: GapKind;
    correction: string;
    analogy?: string;
}

export interface QuizQuestion {
    type: 'mcq';
    question: string;
    options: string[];
    answer: number;
    explanation: string;
}

export interface Analysis {
    score: number;
    summary: string;
    strengths: string[];
    gaps: Gap[];
    simpleVersion: string;
    analogy: string;
    quiz: QuizQuestion[];
}

export interface AnalyzeResponse {
    source: 'llm' | 'demo';
    analysis?: Analysis;
    degraded?: boolean;
}

export interface CardRecord {
    id: string;
    topic: string;
    misconception: string;
    correction: string;
    score: number;
    createdAt: string;
}

export interface SessionRecord {
    id: string;
    topic: string;
    score: number;
    createdAt: string;
}

export interface YoutubeExplanation {
    title: string;
    explanation: string;
    keyPoints: string[];
    transcript: string;
}

export interface YoutubeResponse {
    source: 'youtube';
    explanation?: YoutubeExplanation;
    error?: string;
}

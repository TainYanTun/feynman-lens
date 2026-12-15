export type GapKind = 'misconception' | 'missing' | 'vague';

export interface Gap {
    quote: string;
    type: GapKind;
    correction: string;
    analogy?: string;
}

export interface RubricScore {
    criterion: string;
    earned: number;
    feedback: string;
}

export const EXPLANATION_RUBRIC = [
    { id: 'core_idea', label: 'Core idea', points: 20, prompt: 'What is it? State the central idea plainly.' },
    {
        id: 'how_it_works',
        label: 'How it works',
        points: 25,
        prompt: 'How does it happen? Explain the steps or mechanism.',
    },
    {
        id: 'why_it_happens',
        label: 'Why it happens',
        points: 20,
        prompt: 'Why does it happen? Name the cause or purpose.',
    },
    { id: 'example', label: 'Concrete example', points: 20, prompt: 'Show it in action with a specific example.' },
    {
        id: 'precision',
        label: 'Important detail',
        points: 15,
        prompt: 'Add a key condition, limit, or common misconception.',
    },
] as const;

interface QuizQuestionBase {
    question: string;
    explanation: string;
}

export interface MultipleChoiceQuestion extends QuizQuestionBase {
    type: 'mcq';
    options: string[];
    answer: number;
}

export interface ScenarioQuestion extends QuizQuestionBase {
    type: 'scenario_mcq';
    scenario: string;
    options: string[];
    answer: number;
}

export interface OrderQuestion extends QuizQuestionBase {
    type: 'order';
    items: string[];
    correctOrder: number[];
}

export interface MatchPair {
    left: string;
    right: string;
}

export interface MatchQuestion extends QuizQuestionBase {
    type: 'match';
    pairs: MatchPair[];
}

export type QuizQuestion = MultipleChoiceQuestion | ScenarioQuestion | OrderQuestion | MatchQuestion;

export interface Analysis {
    score: number;
    rubric: RubricScore[];
    summary: string;
    strengths: string[];
    gaps: Gap[];
    simpleVersion: string;
    analogy: string;
    quiz: QuizQuestion[];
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
    youtube?: YoutubeExplanation;
    explanation?: string;
    analysis?: Analysis;
    quizCorrect?: number;
    quizTotal?: number;
}

export type LessonDiagramKind =
    | 'overview'
    | 'cause_effect'
    | 'parts'
    | 'comparison'
    | 'sequence'
    | 'equation'
    | 'highlight';

export interface LessonDiagram {
    kind: LessonDiagramKind;
    labels: string[];
    relation?: string;
    center?: string;
}

export interface LessonSlide {
    label: string;
    title: string;
    body: string;
    diagram: LessonDiagram;
}

export interface VideoKeyPoint {
    title: string;
    detail: string;
    significance: string;
}

export interface VideoPlace {
    name: string;
    latitude: number;
    longitude: number;
    significance: string;
}

export interface YoutubeExplanation {
    title: string;
    premise: string;
    goal: string;
    explanation: string;
    keyPoints: VideoKeyPoint[];
    slides: LessonSlide[];
    geographyNote: string;
    places: VideoPlace[];
    quiz: QuizQuestion[];
    transcript: string;
}

export interface YoutubeResponse {
    source: 'youtube';
    explanation?: YoutubeExplanation;
    error?: string;
}

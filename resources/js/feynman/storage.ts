import type { CardRecord, SessionRecord } from './types';

const CARDS_KEY = 'feynman:cards';
const SESSIONS_KEY = 'feynman:sessions';
const THEME_KEY = 'feynman:theme';

function read<T>(key: string, fallback: T): T {
    if (typeof window === 'undefined') {
        return fallback;
    }

    try {
        const raw = window.localStorage.getItem(key);

        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}

function write(key: string, value: unknown) {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // The app can keep working in memory if the device blocks saved data.
    }
}

export function loadCards(): CardRecord[] {
    return read<CardRecord[]>(CARDS_KEY, []);
}

export function saveCard(card: CardRecord): CardRecord[] {
    const cards = [card, ...loadCards().filter((existing) => existing.topic !== card.topic)].slice(0, 60);
    write(CARDS_KEY, cards);

    return cards;
}

export function removeCard(id: string): CardRecord[] {
    const cards = loadCards().filter((card) => card.id !== id);
    write(CARDS_KEY, cards);

    return cards;
}

export function loadSessions(): SessionRecord[] {
    return read<SessionRecord[]>(SESSIONS_KEY, []);
}

export function saveSession(session: SessionRecord): SessionRecord[] {
    const ordered = [session, ...loadSessions().filter((entry) => entry.id !== session.id)];
    const recentYoutubeIds = new Set(
        ordered
            .filter((entry) => entry.youtube)
            .slice(0, 12)
            .map((entry) => entry.id),
    );
    const sessions = ordered.filter((entry) => !entry.youtube || recentYoutubeIds.has(entry.id)).slice(0, 200);
    write(SESSIONS_KEY, sessions);

    return sessions;
}

export function removeSession(id: string): SessionRecord[] {
    const sessions = loadSessions().filter((session) => session.id !== id);
    write(SESSIONS_KEY, sessions);

    return sessions;
}

export function loadTheme(): 'light' | 'dark' | null {
    return read<'light' | 'dark' | null>(THEME_KEY, null);
}

export function saveTheme(theme: 'light' | 'dark') {
    write(THEME_KEY, theme);
}

export function newId(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
        return crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

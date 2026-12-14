import { EXPLANATION_RUBRIC, type Analysis, type Gap, type QuizQuestion, type RubricScore } from './types';

interface Check {
    label: string;
    test: (text: string) => boolean;
    correction: string;
}

interface Misconception {
    test: (text: string) => boolean;
    correction: string;
    analogy: string;
}

interface Topic {
    keys: string[];
    checks: Check[];
    misconception?: Misconception;
    simple: string;
    analogy: string;
    quiz: QuizQuestion[];
}

/**
 * A deterministic offline judge so the demo works with no API key.
 * It is intentionally opinionated: a small knowledge base for common study
 * topics, and a notes-aware fallback for everything else.
 */
export function analyzeOffline(topic: string, notes: string, explanation: string, quizCount = 3): Analysis {
    const topicKey = topic.trim().toLowerCase();
    const text = normalize(explanation);
    const sentences = splitSentences(explanation);
    const known = TOPICS.find((candidate) => candidate.keys.some((key) => topicKey.includes(key)));
    const count = Math.max(1, Math.min(10, quizCount));

    if (known) {
        return analyzeKnown(topic.trim(), known, text, sentences, count);
    }

    return analyzeGeneric(topic.trim(), notes, text, sentences, count);
}

function analyzeKnown(topic: string, known: Topic, text: string, sentences: string[], quizCount: number): Analysis {
    const hitChecks = known.checks.filter((check) => check.test(text));
    const missChecks = known.checks.filter((check) => !check.test(text));
    const misconception = known.misconception?.test(text) ? known.misconception : undefined;
    const rubric = scoreRubric(text);
    const score = rubric.reduce((total, item) => total + item.earned, 0);

    const strengths = Array.from(
        new Set(
            hitChecks
                .map((check) => sentences.find((sentence) => check.test(normalize(sentence))))
                .filter((sentence): sentence is string => Boolean(sentence)),
        ),
    ).slice(0, 3);

    const gaps: Gap[] = [];

    if (misconception) {
        gaps.push({
            quote: quoteFor(sentences, text) ?? trimQuote(sentences[0] ?? text),
            type: 'misconception',
            correction: misconception.correction,
            analogy: misconception.analogy,
        });
    }

    for (const check of missChecks.slice(0, 3 - gaps.length)) {
        gaps.push({
            quote: '',
            type: 'missing',
            correction: check.correction,
        });
    }

    if (gaps.length === 0) {
        gaps.push({
            quote: trimQuote(sentences[0] ?? text),
            type: 'vague',
            correction: `Add one concrete example of ${topic} so the idea sticks.`,
            analogy: 'A definition names the destination; an example gives the directions.',
        });
    }

    return {
        score,
        rubric,
        summary: summaryFor(score, Boolean(misconception), missChecks.length),
        strengths: strengths.length ? strengths : [trimQuote(sentences[0] ?? 'You shared a first explanation.')],
        gaps,
        simpleVersion: known.simple,
        analogy: known.analogy,
        quiz: resizeQuiz(known.quiz, quizCount, topic),
    };
}

function analyzeGeneric(topic: string, notes: string, text: string, sentences: string[], quizCount: number): Analysis {
    const words = wordCount(text);
    const rubric = scoreRubric(text);
    const score = rubric.reduce((total, item) => total + item.earned, 0);
    const terms = keyTerms(notes);
    const missingTerms = terms.filter((term) => !text.includes(term));

    const gaps: Gap[] = [];

    for (const term of missingTerms.slice(0, 2)) {
        gaps.push({
            quote: trimQuote(sentences[0] ?? text),
            type: 'missing',
            correction: `Your explanation never mentions "${term}", which your notes treat as a key idea.`,
        });
    }

    if (gaps.length === 0) {
        gaps.push({
            quote: trimQuote(sentences[0] ?? text),
            type: 'vague',
            correction: `Explain what happens in ${topic}, why it happens, and give one simple example.`,
            analogy: 'Think of it like a recipe: name the ingredients, then the order they go in.',
        });
    }

    return {
        score,
        rubric,
        summary:
            words < 25
                ? 'A good start — but the explanation is still quite brief.'
                : 'Clear first pass. One or two details still need tightening.',
        strengths: sentences.slice(0, 2).map(trimQuote),
        gaps,
        simpleVersion: `A simple explanation of ${topic} starts with one clear sentence: what it is. Then it explains what causes it and gives one concrete example.`,
        analogy: 'Explaining is like giving directions: name the destination, then the turns.',
        quiz: resizeQuiz(genericQuiz(terms, missingTerms), quizCount, topic),
    };
}

function scoreRubric(text: string): RubricScore[] {
    const signals = [
        {
            full: text.split(/\s+/).length >= 8,
            partial: text.split(/\s+/).length >= 4,
            complete: 'States the central idea in plain language.',
            incomplete: 'Add a plain-language sentence that defines the central idea.',
        },
        {
            full: /\b(when|then|through|by|works|happens|moves|uses|turns|calls|steps|process)\b/.test(text),
            partial: text.split(/\s+/).length >= 20,
            complete: 'Describes a process, mechanism, or relationship.',
            incomplete: 'Explain the steps or mechanism that make it work.',
        },
        {
            full: /\b(because|since|so that|therefore|causes|allows|purpose|in order to|why)\b/.test(text),
            partial: /\b(when|if|leads to|results in)\b/.test(text),
            complete: 'Connects the idea to a cause or purpose.',
            incomplete: 'Add why it happens, or what causes it.',
        },
        {
            full: /\b(for example|for instance|such as|imagine|e\.g\.|like)\b/.test(text),
            partial: /\b(example|case|instance)\b/.test(text),
            complete: 'Uses a concrete example to make the idea clear.',
            incomplete: 'Include a specific example that shows the idea in action.',
        },
        {
            full: /\b(if|unless|only|depends|however|but|except|usually|limit|condition|although)\b/.test(text),
            partial: text.split(/\s+/).length >= 45,
            complete: 'Includes a relevant condition, limit, or qualification.',
            incomplete: 'Add an important condition, limit, or common misconception.',
        },
    ];

    return EXPLANATION_RUBRIC.map((criterion, index) => {
        const signal = signals[index];
        const earned = signal.full ? criterion.points : signal.partial ? Math.round(criterion.points / 2) : 0;

        return {
            criterion: criterion.id,
            earned,
            feedback: earned === criterion.points ? signal.complete : signal.incomplete,
        };
    });
}

function genericQuiz(terms: string[], missingTerms: string[]): QuizQuestion[] {
    const meta: QuizQuestion[] = [
        {
            type: 'mcq',
            question: 'A strong explanation should include…',
            options: [
                'What happens and why, not just a definition',
                'Only a repeated definition',
                'As many difficult words as possible',
                'Just a single example',
            ],
            answer: 0,
            explanation: 'Understanding shows when you can explain how or why, not just what.',
        },
        {
            type: 'mcq',
            question: 'The fastest way to find a gap in your understanding is to…',
            options: [
                'Explain it in plain words to someone else',
                'Reread your notes silently',
                'Highlight the whole textbook',
                'Copy the definition word for word',
            ],
            answer: 0,
            explanation: 'Teaching it back exposes exactly where the explanation stops making sense.',
        },
        {
            type: 'mcq',
            question: 'When your explanation feels vague, what should you add first?',
            options: ['A concrete example or cause', 'Longer words', 'More bullet points', 'Nothing — vague is fine'],
            answer: 0,
            explanation: 'Concrete causes and examples turn vague labels into real understanding.',
        },
    ];

    if (missingTerms.length === 0 || terms.length < 4) {
        return meta;
    }

    const missing = missingTerms[0];
    const mentioned = terms.filter((term) => term !== missing).slice(0, 3);
    const options = shuffle([missing, ...mentioned]);

    return [
        {
            type: 'mcq',
            question: `Which key term from your notes did your explanation leave out?`,
            options,
            answer: options.indexOf(missing),
            explanation: `"${missing}" appears in your notes but not in your explanation.`,
        },
        ...meta.slice(0, 2),
    ];
}

function resizeQuiz(quiz: QuizQuestion[], count: number, topic: string): QuizQuestion[] {
    const base = quiz.slice(0, count);
    if (base.length === count) {
        return base;
    }

    const extraQuestions: QuizQuestion[] = [
        {
            type: 'mcq',
            question: `What is the best sign that you understand ${topic}?`,
            options: [
                'You can explain it clearly',
                'You can only reread it',
                'You memorized one line',
                'You skip examples',
            ],
            answer: 0,
            explanation: 'A clear explanation shows real understanding.',
        },
        {
            type: 'mcq',
            question: 'What should you add when an explanation feels vague?',
            options: ['A cause or example', 'More difficult words', 'A longer copy', 'Nothing'],
            answer: 0,
            explanation: 'Causes and examples make an idea concrete.',
        },
        {
            type: 'mcq',
            question: 'How can you find a missing part of your understanding?',
            options: [
                'Explain the topic from memory',
                'Only highlight notes',
                'Skip difficult sections',
                'Read the answer first',
            ],
            answer: 0,
            explanation: 'Explaining from memory reveals what you can and cannot use.',
        },
        {
            type: 'mcq',
            question: 'What should you do after finding a mistake?',
            options: ['Correct it and explain again', 'Ignore it', 'Copy the whole answer', 'Memorize the mistake'],
            answer: 0,
            explanation: 'A corrected re-explanation helps the idea stick.',
        },
        {
            type: 'mcq',
            question: 'Which explanation is usually clearest?',
            options: [
                'Simple words plus a cause',
                'Difficult words only',
                'A list without meaning',
                'A copied paragraph',
            ],
            answer: 0,
            explanation: 'Clear language should show what happens and why.',
        },
        {
            type: 'mcq',
            question: `What should your next explanation of ${topic} include?`,
            options: [
                'The key idea and one example',
                'Every detail in one sentence',
                'No cause or example',
                'Only the title',
            ],
            answer: 0,
            explanation: 'A key idea plus an example gives the explanation structure.',
        },
        {
            type: 'mcq',
            question: 'Why is a quick self-check useful?',
            options: [
                'It shows whether the idea really stayed clear',
                'It replaces studying',
                'It adds difficult words',
                'It hides mistakes',
            ],
            answer: 0,
            explanation: 'Self-checking turns practice into evidence that you understand.',
        },
    ];

    for (const question of extraQuestions) {
        if (base.length === count) {
            break;
        }
        base.push(question);
    }

    return base;
}

function summaryFor(score: number, hasMisconception: boolean, missing: number): string {
    if (hasMisconception) {
        return 'You have the basics — but one key direction is flipped.';
    }

    if (score >= 85) {
        return 'That is a clear, confident explanation. Let us lock it in.';
    }

    if (missing > 0) {
        return `Solid start — ${missing === 1 ? 'one key idea is' : 'a couple of key ideas are'} still missing.`;
    }

    return 'Good first pass. One detail still needs tightening.';
}

function splitSentences(text: string): string[] {
    return text
        .replace(/\s+/g, ' ')
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => sentence.trim())
        .filter(Boolean);
}

function normalize(text: string): string {
    return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function wordCount(text: string): number {
    return text.split(/\s+/).filter(Boolean).length;
}

function quoteFor(sentences: string[], text: string): string | null {
    const direction = sentences.find((sentence) => {
        const lower = normalize(sentence);

        return /low[^.]{0,24}(to|→|->)[^.]{0,24}high/.test(lower);
    });

    if (direction) {
        return trimQuote(direction);
    }

    const soil = sentences.find((sentence) => /soil|dirt/.test(normalize(sentence)));

    return soil ? trimQuote(soil) : sentences.length ? trimQuote(sentences[0]) : trimQuote(text);
}

function trimQuote(text: string): string {
    const clean = text.trim().replace(/\s+/g, ' ');

    return clean.length > 180 ? `${clean.slice(0, 177)}…` : clean;
}

function keyTerms(notes: string): string[] {
    const stop = new Set([
        'about',
        'after',
        'again',
        'also',
        'because',
        'before',
        'being',
        'between',
        'could',
        'does',
        'every',
        'first',
        'from',
        'have',
        'into',
        'just',
        'like',
        'more',
        'most',
        'much',
        'other',
        'over',
        'same',
        'should',
        'some',
        'such',
        'than',
        'that',
        'their',
        'them',
        'then',
        'there',
        'these',
        'they',
        'this',
        'through',
        'under',
        'very',
        'what',
        'when',
        'where',
        'which',
        'while',
        'with',
        'would',
        'your',
        'which',
        'there',
        'about',
        'using',
        'used',
    ]);

    const seen = new Map<string, number>();

    for (const raw of notes.toLowerCase().match(/[a-z][a-z-]{4,}/g) ?? []) {
        if (stop.has(raw)) {
            continue;
        }

        seen.set(raw, (seen.get(raw) ?? 0) + 1);
    }

    return [...seen.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([term]) => term);
}

function shuffle<T>(items: T[]): T[] {
    const copy = [...items];

    for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    return copy;
}

const TOPICS: Topic[] = [
    {
        keys: ['osmosis', 'osmotic'],
        checks: [
            {
                label: 'water',
                test: (text) => text.includes('water'),
                correction: 'Osmosis is specifically about water moving, not any particle.',
            },
            {
                label: 'membrane',
                test: (text) => text.includes('membrane'),
                correction: 'Water crosses the thin barrier between the two sides.',
            },
            {
                label: 'solute',
                test: (text) => text.includes('solute') || text.includes('concentration'),
                correction: 'Name what is dissolved and explain how its amount differs on each side.',
            },
            {
                label: 'direction',
                test: (text) =>
                    /(high|higher)[^.]{0,30}(to|→|->)[^.]{0,30}(low|lower)/.test(text) &&
                    !/low[^.]{0,24}(to)[^.]{0,24}high/.test(text),
                correction: 'State the direction: water moves toward the side with more dissolved material.',
            },
        ],
        misconception: {
            test: (text) =>
                /low[^.]{0,24}(to|→|->)[^.]{0,24}high/.test(text) &&
                text.includes('concentration') &&
                !text.includes('solute'),
            correction: 'Water moves toward the side with more dissolved material — the opposite of what you said.',
            analogy: 'Like a crowd spreading into an emptier room through a doorway.',
        },
        simple: 'Osmosis is water moving through a thin barrier toward the side with more dissolved material. It keeps moving until both sides become more balanced.',
        analogy: 'Like a crowd spreading into an emptier room through a doorway.',
        quiz: [
            {
                type: 'mcq',
                question: 'Which way does water move during osmosis?',
                options: [
                    'Toward the side with more dissolved material',
                    'Toward the side with less dissolved material',
                    'Away from the thin barrier',
                    'Only when the object is heated',
                ],
                answer: 0,
                explanation: 'Water moves toward the side with more dissolved material to balance both sides.',
            },
            {
                type: 'mcq',
                question: 'What can pass through the thin barrier during osmosis?',
                options: [
                    'Water but not most dissolved material',
                    'All dissolved material but not water',
                    'Nothing at all',
                    'Only large proteins',
                ],
                answer: 0,
                explanation: 'It lets water pass while blocking most dissolved particles.',
            },
            {
                type: 'mcq',
                question: 'Water is least crowded with dissolved material when…',
                options: [
                    'There is very little dissolved material',
                    'There is a lot of dissolved material',
                    'The cell is frozen',
                    'There is no water',
                ],
                answer: 0,
                explanation: 'When there is less dissolved material, water is less crowded.',
            },
        ],
    },
    {
        keys: ['photosynthesis'],
        checks: [
            {
                label: 'light',
                test: (text) => text.includes('light') || text.includes('sun'),
                correction: 'The plant uses light from the sun to make sugar.',
            },
            {
                label: 'carbon dioxide',
                test: (text) => text.includes('carbon dioxide') || text.includes('co2'),
                correction: 'Carbon dioxide is one of the raw inputs taken in from the air.',
            },
            {
                label: 'water',
                test: (text) => text.includes('water'),
                correction: 'Water is split and supplies the process; it comes from the roots.',
            },
            {
                label: 'glucose',
                test: (text) => text.includes('glucose') || text.includes('sugar'),
                correction: 'The plant stores light energy as glucose (sugar).',
            },
            {
                label: 'oxygen',
                test: (text) => text.includes('oxygen'),
                correction: 'Oxygen is released as a by-product.',
            },
        ],
        misconception: {
            test: (text) => /(food|nutrients)[^.]{0,30}(soil|dirt)/.test(text) || /eat[^.]{0,20}soil/.test(text),
            correction:
                'Plants make their own food (glucose) from light, carbon dioxide, and water — they do not eat soil.',
            analogy: 'Like a solar-powered kitchen: sunlight cooks the ingredients the plant already has.',
        },
        simple: 'Photosynthesis is how plants use sunlight to make sugar. They take in sunlight, carbon dioxide, and water, then make glucose and release oxygen.',
        analogy: 'Like a solar-powered kitchen: sunlight helps turn carbon dioxide and water into sugar.',
        quiz: [
            {
                type: 'mcq',
                question: 'What are the inputs of photosynthesis?',
                options: [
                    'Carbon dioxide and water',
                    'Glucose and oxygen',
                    'Soil and minerals',
                    'Sunlight and glucose',
                ],
                answer: 0,
                explanation: 'Light, carbon dioxide, and water drive the reaction.',
            },
            {
                type: 'mcq',
                question: 'Where does a plant make sugar using sunlight?',
                options: ['Inside its green leaves', 'Inside the roots', 'In the soil', 'In the air'],
                answer: 0,
                explanation: 'The green parts of a leaf capture sunlight.',
            },
            {
                type: 'mcq',
                question: 'What is released as a by-product?',
                options: ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Sugar'],
                answer: 0,
                explanation: 'Oxygen comes from splitting water during the light reactions.',
            },
        ],
    },
    {
        keys: ['supply and demand', 'supply & demand', 'demand and supply'],
        checks: [
            {
                label: 'demand',
                test: (text) => text.includes('demand'),
                correction: 'Explain how buyers respond to price — that is demand.',
            },
            {
                label: 'supply',
                test: (text) => text.includes('supply'),
                correction: 'Explain how sellers respond to price — that is supply.',
            },
            {
                label: 'equilibrium',
                test: (text) => text.includes('equilibrium') || text.includes('balance'),
                correction: 'The market settles where the amount sellers offer matches the amount buyers want.',
            },
        ],
        misconception: {
            test: (text) =>
                /higher price[^.]{0,30}(increase|raise|more)[^.]{0,20}demand/.test(text) ||
                /price[^.]{0,20}(up|rises|increases)[^.]{0,30}demand[^.]{0,20}(up|rises|increases)/.test(text),
            correction:
                'When price rises, quantity demanded usually falls — buyers back off. Demand shifting up means buyers want more at every price, which is different.',
            analogy: 'Price is a brake and a gas pedal: higher prices slow buyers and speed up sellers.',
        },
        simple: 'Supply and demand describe how buyers and sellers meet. As price rises, buyers usually want less and sellers are willing to offer more. The market settles at a balance, where the amount sold matches the amount buyers want.',
        analogy: 'Price is a brake and a gas pedal: it slows buyers and speeds up sellers.',
        quiz: [
            {
                type: 'mcq',
                question: 'When price rises, what usually happens to quantity demanded?',
                options: ['It falls', 'It rises', 'It stays the same', 'It becomes infinite'],
                answer: 0,
                explanation: 'Higher prices push some buyers out, so quantity demanded falls.',
            },
            {
                type: 'mcq',
                question: 'A market is balanced when…',
                options: [
                    'The amount offered equals the amount buyers want',
                    'No one is selling',
                    'The price is zero',
                    'Buyers always want more than sellers offer',
                ],
                answer: 0,
                explanation: 'At this balance, buyers and sellers want the same amount.',
            },
            {
                type: 'mcq',
                question: 'A shortage happens when…',
                options: [
                    'Quantity demanded is greater than quantity supplied',
                    'Quantity supplied is greater than quantity demanded',
                    'The price is above the balance point',
                    'Nobody wants the good',
                ],
                answer: 0,
                explanation: 'When more people want a product than are available, the price can rise.',
            },
        ],
    },
    {
        keys: ['recursion', 'recursive function'],
        checks: [
            {
                label: 'stopping rule',
                test: (text) => text.includes('base case') || text.includes('stopping'),
                correction: 'Every recursive function needs a stopping rule.',
            },
            {
                label: 'calls itself',
                test: (text) => text.includes('itself') || text.includes('calls'),
                correction:
                    'The recursive step solves a smaller version of the same problem by calling the function again.',
            },
            {
                label: 'smaller problem',
                test: (text) => text.includes('smaller') || text.includes('subproblem'),
                correction: 'The key is making the problem smaller until the stopping rule is reached.',
            },
        ],
        misconception: {
            test: (text) => /(just|same as)[^.]{0,20}(a )?loop/.test(text) || text.includes('infinite loop'),
            correction:
                'Recursion solves a problem by calling itself with a smaller input. A stopping rule must end it.',
            analogy: 'Like Russian dolls: each one opens to a smaller doll until the tiny solid one stops you.',
        },
        simple: 'Recursion solves a problem by calling the same function on a smaller version of the problem. A stopping rule ends the calls.',
        analogy: 'Like Russian dolls: each one opens to a smaller doll until the tiny solid one stops you.',
        quiz: [
            {
                type: 'mcq',
                question: 'What must every recursive function have to avoid running forever?',
                options: ['A stopping rule', 'A for loop', 'A global variable', 'More memory'],
                answer: 0,
                explanation: 'The stopping rule tells the function when to finish.',
            },
            {
                type: 'mcq',
                question: 'What does the recursive step do?',
                options: [
                    'Calls the function on a smaller version of the problem',
                    'Prints the answer',
                    'Stops the program',
                    'Deletes the input',
                ],
                answer: 0,
                explanation: 'Each call should move closer to the stopping rule.',
            },
            {
                type: 'mcq',
                question: 'How is recursion different from a loop?',
                options: [
                    'It solves a problem by calling itself on smaller inputs',
                    'It always runs faster',
                    'It cannot use conditions',
                    'It needs no memory',
                ],
                answer: 0,
                explanation: 'Recursion solves smaller copies of the same problem until it reaches the stopping rule.',
            },
        ],
    },
    {
        keys: ['diffusion'],
        checks: [
            {
                label: 'concentration',
                test: (text) => text.includes('concentration'),
                correction: 'Diffusion happens when particles are unevenly spread.',
            },
            {
                label: 'direction',
                test: (text) =>
                    /(high|higher)[^.]{0,30}(to|→|->)[^.]{0,30}(low|lower)/.test(text) &&
                    !/low[^.]{0,24}(to)[^.]{0,24}high/.test(text),
                correction: 'Particles spread from a crowded area to a less crowded area.',
            },
            {
                label: 'no extra energy',
                test: (text) => text.includes('passive') || text.includes('no energy') || text.includes('random'),
                correction: 'Diffusion needs no extra energy.',
            },
        ],
        misconception: {
            test: (text) => /low[^.]{0,24}(to|→|->)[^.]{0,24}high/.test(text),
            correction: 'Particles move from a crowded area to a less crowded area — the opposite of what you said.',
            analogy: 'Like a drop of dye spreading out in water until it is evenly colored.',
        },
        simple: 'Diffusion is particles spreading from a crowded area to a less crowded area until they are evenly spread. It needs no extra energy.',
        analogy: 'Like a drop of dye spreading out in water until it is evenly colored.',
        quiz: [
            {
                type: 'mcq',
                question: 'Diffusion moves particles…',
                options: [
                    'From a crowded area to a less crowded area',
                    'From a less crowded area to a crowded area',
                    'Only upward',
                    'Only with added energy',
                ],
                answer: 0,
                explanation: 'Random motion spreads particles until they are evenly mixed.',
            },
            {
                type: 'mcq',
                question: 'Diffusion is…',
                options: [
                    'It needs no extra energy',
                    'It needs extra energy',
                    'It only happens in water',
                    'It only happens in air',
                ],
                answer: 0,
                explanation: 'The particles spread naturally, so no extra energy is used.',
            },
            {
                type: 'mcq',
                question: 'When does diffusion stop?',
                options: [
                    'When particles are spread evenly',
                    'When particles run out',
                    'When the membrane closes',
                    'After exactly one minute',
                ],
                answer: 0,
                explanation: 'Once particles are evenly spread, they keep moving but do not favor one side.',
            },
        ],
    },
    {
        keys: ['newton', 'inertia'],
        checks: [
            {
                label: 'force',
                test: (text) => text.includes('force'),
                correction: "Newton's laws are about net force and how it changes motion.",
            },
            {
                label: 'acceleration',
                test: (text) => text.includes('acceleration') || text.includes('mass'),
                correction: 'The second law ties force, mass, and acceleration together: F = ma.',
            },
            {
                label: 'opposite',
                test: (text) => text.includes('opposite') || text.includes('equal and opposite'),
                correction: 'The third law says forces come in equal and opposite pairs between two objects.',
            },
        ],
        simple: "Newton's first law: objects keep their motion unless a net force acts. The second law: F = ma. The third law: every action has an equal and opposite reaction on a different object.",
        analogy: 'Like a shopping cart: push harder and it accelerates, but both you and the cart feel the push.',
        quiz: [
            {
                type: 'mcq',
                question: "What does Newton's second law say?",
                options: [
                    'Force equals mass times acceleration',
                    'Objects always slow down',
                    'Energy is conserved',
                    'Action equals reaction',
                ],
                answer: 0,
                explanation: 'F = ma links net force, mass, and acceleration.',
            },
            {
                type: 'mcq',
                question: 'The first law is also called the law of…',
                options: ['Inertia', 'Gravity', 'Entropy', 'Conservation of mass'],
                answer: 0,
                explanation: 'Objects resist changes to their motion.',
            },
            {
                type: 'mcq',
                question: "Newton's third law says every action…",
                options: [
                    'Has an equal and opposite reaction',
                    'Creates energy',
                    'Stops immediately',
                    'Is always balanced by gravity',
                ],
                answer: 0,
                explanation: 'Forces act on different objects in equal and opposite pairs.',
            },
        ],
    },
];

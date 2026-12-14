import type { ReactNode } from 'react';
import { Player } from '@remotion/player';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

interface VisualLessonProps {
    title: string;
    explanation: string;
    keyPoints: string[];
}

interface LessonSlide {
    label: string;
    title: string;
    body: string;
    diagram: DiagramPlan;
}

interface DiagramPlan {
    kind: 'overview' | 'cause-effect' | 'parts' | 'comparison' | 'sequence' | 'equation' | 'highlight';
    labels: string[];
    relation?: string;
}

const SLIDE_DURATION = 150;

function shortenLabel(label: string, maxLength = 22): string {
    return label.length > maxLength ? `${label.slice(0, maxLength - 3)}…` : label;
}

function fitSlideText(text: string, maxLength: number): string {
    const clean = text
        .replace(/^This video explains the topic step by step\.\s*In plain terms:\s*/i, '')
        .replace(/^This video mainly explains:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (clean.length <= maxLength) {
        return clean;
    }

    const preview = clean.slice(0, maxLength);
    const sentenceEnd = Math.max(preview.lastIndexOf('.'), preview.lastIndexOf('!'), preview.lastIndexOf('?'));
    if (sentenceEnd >= maxLength * 0.55) {
        return clean.slice(0, sentenceEnd + 1);
    }

    const wordEnd = preview.lastIndexOf(' ');
    return `${clean.slice(0, wordEnd > 0 ? wordEnd : maxLength).trimEnd()}…`;
}

function getParts(text: string): string[] {
    return text
        .replace(/,\s+(?:and|or)\s+/gi, ', ')
        .split(/,\s*|\s+(?:and|or)\s+/i)
        .map((part) => part.trim().replace(/^[.:;]\s*/, ''))
        .filter(Boolean)
        .slice(0, 3);
}

function getDiagram(text: string): DiagramPlan {
    const statement = text.trim().replace(/[.!?]+$/, '');
    const cause = statement.match(/^because(?: of)?\s+(.+?)[,;]\s*(.+)$/i);
    if (cause) {
        return { kind: 'cause-effect', labels: [cause[1], cause[2]], relation: 'leads to' };
    }

    const effect = statement.match(/^(.+?)\s+(leads to|causes|results in|creates|produces|increases|reduces)\s+(.+)$/i);
    if (effect) {
        return { kind: 'cause-effect', labels: [effect[1], effect[3]], relation: effect[2] };
    }

    const because = statement.match(/^(.+?)\s+(?:because|since)\s+(.+)$/i);
    if (because) {
        return {
            kind: 'cause-effect',
            labels: [because[2].replace(/^of\s+/i, ''), because[1]],
            relation: 'leads to',
        };
    }

    const parts = statement.match(
        /^(.+?)\s+(?:is made up of|is made of|consists of|is composed of|contains|includes|such as|for example)\s+(.+)$/i,
    );
    if (parts) {
        const children = getParts(parts[2]);
        if (children.length >= 2) {
            return { kind: 'parts', labels: [parts[1], ...children] };
        }
    }

    const comparison = statement.match(
        /^(.+?)\s+(but|whereas|while|versus|vs\.?|compared with|compared to|unlike)\s+(.+)$/i,
    );
    if (comparison) {
        return {
            kind: 'comparison',
            labels: [comparison[1], comparison[3]],
            relation: comparison[2],
        };
    }

    const steps = statement
        .split(/\b(?:first|initially|then|next|after that|finally)\b[:,]?\s*/i)
        .map((step) => step.trim().replace(/^[,;]\s*/, ''))
        .filter(Boolean)
        .slice(0, 4);
    if (steps.length >= 2) {
        return { kind: 'sequence', labels: steps };
    }

    const equation = statement.match(/^(.+?)\s*(=|->|→|↔|equals|is equal to)\s*(.+)$/i);
    if (equation) {
        return { kind: 'equation', labels: [equation[1], equation[3]], relation: equation[2] };
    }

    return { kind: 'highlight', labels: [statement] };
}

function getSlides({ title, explanation, keyPoints }: VisualLessonProps): LessonSlide[] {
    const slides: LessonSlide[] = [
        {
            label: 'the big idea',
            title: fitSlideText(title, 48),
            body: fitSlideText(explanation, 150),
            diagram: { kind: 'overview', labels: keyPoints.slice(0, 4) },
        },
    ];

    keyPoints.forEach((point, index) => {
        const diagram = getDiagram(point);
        slides.push({
            label: `key point ${index + 1}`,
            title: {
                'cause-effect': 'Why it happens',
                parts: 'What it is made of',
                comparison: 'Two sides of the story',
                sequence: 'What happens first',
                equation: 'How the pieces fit',
                highlight: 'One thing to remember',
                overview: 'The big idea',
            }[diagram.kind],
            body: fitSlideText(point, 150),
            diagram,
        });
    });

    return slides;
}

function DiagramCard({
    x,
    y,
    width,
    label,
    caption,
    frame,
    order,
}: {
    x: number;
    y: number;
    width: number;
    label: string;
    caption?: string;
    frame: number;
    order: number;
}) {
    const opacity = interpolate(frame, [order * 9, order * 9 + 12], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
    });

    return (
        <g opacity={opacity}>
            <rect x={x} y={y} width={width} height="76" rx="14" fill="#ffffff" stroke="#cddaf5" strokeWidth="2" />
            {caption && (
                <text
                    x={x + width / 2}
                    y={y + 22}
                    fill="#2f6eed"
                    fontSize="11"
                    fontWeight="700"
                    letterSpacing="1"
                    textAnchor="middle"
                >
                    {caption.toUpperCase()}
                </text>
            )}
            <text
                x={x + width / 2}
                y={y + (caption ? 52 : 44)}
                fill="#344258"
                fontSize="14"
                fontWeight="600"
                textAnchor="middle"
            >
                {shortenLabel(label, width < 120 ? 11 : width < 160 ? 18 : 22)}
            </text>
        </g>
    );
}

function DiagramVisual({ diagram, frame }: { diagram: DiagramPlan; frame: number }) {
    const drawConnector = (start: string, end: string, order: number) => {
        const progress = interpolate(frame, [order * 9, order * 9 + 16], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
        });

        return (
            <path
                key={`${start}-${end}`}
                d={`M ${start} L ${end}`}
                fill="none"
                stroke="#7298e8"
                strokeWidth="4"
                strokeDasharray="1"
                strokeDashoffset={1 - progress}
                pathLength="1"
            />
        );
    };

    let caption = 'main idea';
    let content: ReactNode;

    switch (diagram.kind) {
        case 'overview': {
            caption = 'how the key points connect to the topic';
            const nodes = diagram.labels.length > 0 ? diagram.labels : ['Key idea'];
            const positions = [
                { x: 14, y: 34, start: '180 147', end: '110 91' },
                { x: 330, y: 34, start: '300 147', end: '370 91' },
                { x: 14, y: 250, start: '180 213', end: '110 250' },
                { x: 330, y: 250, start: '300 213', end: '370 250' },
            ];

            content = (
                <>
                    {nodes.slice(0, 4).map((label, index) => (
                        <g key={`${label}-${index}`}>
                            {drawConnector(positions[index].start, positions[index].end, index)}
                            <DiagramCard
                                x={positions[index].x}
                                y={positions[index].y}
                                width={136}
                                label={label}
                                frame={frame}
                                order={index}
                            />
                        </g>
                    ))}
                    <rect x="166" y="142" width="148" height="76" rx="22" fill="#2f6eed" />
                    <text x="240" y="188" fill="#ffffff" fontSize="14" fontWeight="700" textAnchor="middle">
                        THE TOPIC
                    </text>
                </>
            );
            break;
        }
        case 'cause-effect':
            caption = `cause ${diagram.relation ?? 'leads to'} effect`;
            content = (
                <>
                    <DiagramCard
                        x={16}
                        y={142}
                        width={170}
                        label={diagram.labels[0]}
                        caption="cause"
                        frame={frame}
                        order={0}
                    />
                    {drawConnector('190 180', '280 180', 1)}
                    <path d="M 269 170 L 282 180 L 269 190" fill="none" stroke="#7298e8" strokeWidth="4" />
                    <DiagramCard
                        x={294}
                        y={142}
                        width={170}
                        label={diagram.labels[1]}
                        caption="effect"
                        frame={frame}
                        order={2}
                    />
                    <text x="240" y="157" fill="#63718a" fontSize="11" fontWeight="700" textAnchor="middle">
                        {shortenLabel(diagram.relation ?? 'leads to', 14)}
                    </text>
                </>
            );
            break;
        case 'parts': {
            caption = 'one thing made of smaller parts';
            const children = diagram.labels.slice(1, 4);
            const positions = [8, 174, 340];

            content = (
                <>
                    {children.map((_, index) => drawConnector(`${240} 105`, `${positions[index] + 62} 228`, index))}
                    <DiagramCard
                        x={145}
                        y={24}
                        width={190}
                        label={diagram.labels[0]}
                        caption="whole"
                        frame={frame}
                        order={0}
                    />
                    {children.map((label, index) => (
                        <DiagramCard
                            key={`${label}-${index}`}
                            x={positions[index]}
                            y={228}
                            width={132}
                            label={label}
                            caption={`part ${index + 1}`}
                            frame={frame}
                            order={index + 1}
                        />
                    ))}
                </>
            );
            break;
        }
        case 'comparison':
            caption = 'two ideas side by side';
            content = (
                <>
                    <DiagramCard
                        x={12}
                        y={142}
                        width={190}
                        label={diagram.labels[0]}
                        caption="idea A"
                        frame={frame}
                        order={0}
                    />
                    <rect x="209" y="163" width="62" height="38" rx="19" fill="#eaf0fc" />
                    <text x="240" y="187" fill="#2f6eed" fontSize="12" fontWeight="700" textAnchor="middle">
                        {shortenLabel(diagram.relation ?? 'vs', 8).toUpperCase()}
                    </text>
                    <DiagramCard
                        x={278}
                        y={142}
                        width={190}
                        label={diagram.labels[1]}
                        caption="idea B"
                        frame={frame}
                        order={1}
                    />
                </>
            );
            break;
        case 'sequence': {
            caption = 'steps in order';
            const steps = diagram.labels.slice(0, 4);
            const width = steps.length === 4 ? 96 : 132;
            const gap = steps.length === 4 ? 24 : 30;
            const start = (480 - (width * steps.length + gap * (steps.length - 1))) / 2;

            content = (
                <>
                    {steps.slice(1).map((_, index) => {
                        const fromX = start + (index + 1) * width + index * gap + 4;
                        const toX = fromX + gap - 8;
                        return (
                            <g key={`arrow-${index}`}>
                                {drawConnector(`${fromX} 180`, `${toX} 180`, index)}
                                <path
                                    d={`M ${toX - 7} 174 L ${toX} 180 L ${toX - 7} 186`}
                                    fill="none"
                                    stroke="#7298e8"
                                    strokeWidth="3"
                                />
                            </g>
                        );
                    })}
                    {steps.map((label, index) => {
                        const x = start + index * (width + gap);
                        return (
                            <g key={`${label}-${index}`}>
                                <circle cx={x + width / 2} cy="115" r="17" fill="#2f6eed" />
                                <text
                                    x={x + width / 2}
                                    y="120"
                                    fill="#ffffff"
                                    fontSize="13"
                                    fontWeight="700"
                                    textAnchor="middle"
                                >
                                    {index + 1}
                                </text>
                                <DiagramCard
                                    x={x}
                                    y={142}
                                    width={width}
                                    label={label}
                                    caption={`step ${index + 1}`}
                                    frame={frame}
                                    order={index}
                                />
                            </g>
                        );
                    })}
                </>
            );
            break;
        }
        case 'equation':
            caption = 'how the ideas fit together';
            content = (
                <>
                    <DiagramCard x={18} y={142} width={178} label={diagram.labels[0]} frame={frame} order={0} />
                    <text x="240" y="190" fill="#2f6eed" fontSize="25" fontWeight="700" textAnchor="middle">
                        {shortenLabel(diagram.relation ?? '=', 4)}
                    </text>
                    <DiagramCard x={284} y={142} width={178} label={diagram.labels[1]} frame={frame} order={1} />
                </>
            );
            break;
        case 'highlight':
            caption = 'main idea';
            content = (
                <>
                    <circle cx="240" cy="180" r="118" fill="#edf3ff" />
                    <circle cx="240" cy="180" r="88" fill="#dbe7ff" />
                    <rect x="94" y="142" width="292" height="76" rx="22" fill="#2f6eed" />
                    <text x="240" y="187" fill="#ffffff" fontSize="17" fontWeight="700" textAnchor="middle">
                        {shortenLabel(diagram.labels[0], 28)}
                    </text>
                    <circle cx="340" cy="108" r="14" fill="#f1bf62" />
                    <path d="M 352 120 L 378 146" stroke="#f1bf62" strokeWidth="8" strokeLinecap="round" />
                </>
            );
            break;
    }

    return (
        <svg
            viewBox="0 0 480 360"
            role="img"
            aria-label={`${caption} diagram`}
            style={{ display: 'block', width: '100%', overflow: 'visible' }}
        >
            {content}
        </svg>
    );
}

function SlideContent({ slide, frame, slideIndex }: { slide: LessonSlide; frame: number; slideIndex: number }) {
    const eyebrowStyle = {
        margin: '0 0 16px',
        color: '#2f6eed',
        fontSize: 18,
        fontWeight: 700,
        letterSpacing: 2,
        textTransform: 'uppercase' as const,
    };
    const bodyStyle = {
        margin: '18px 0 0',
        color: '#536078',
        fontSize: 22,
        lineHeight: 1.45,
        overflowWrap: 'anywhere' as const,
    };
    const headingStyle = {
        margin: 0,
        fontSize: 52,
        lineHeight: 1.08,
        letterSpacing: -2,
        overflowWrap: 'anywhere' as const,
    };

    switch (slide.diagram.kind) {
        case 'overview':
            return (
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: '0.85fr 1.15fr',
                        alignItems: 'center',
                        gap: 20,
                        height: '100%',
                    }}
                >
                    <div>
                        <p style={eyebrowStyle}>{slide.label}</p>
                        <h1 style={headingStyle}>{slide.title}</h1>
                        <p style={bodyStyle}>{slide.body}</p>
                    </div>
                    <DiagramVisual diagram={slide.diagram} frame={frame} />
                </div>
            );
        case 'cause-effect':
            return (
                <div style={{ display: 'flex', height: '100%', flexDirection: 'column', alignItems: 'center' }}>
                    <p style={eyebrowStyle}>{slide.label} · cause and result</p>
                    <h1 style={{ ...headingStyle, textAlign: 'center' }}>{slide.title}</h1>
                    <div style={{ width: '86%', marginTop: 16 }}>
                        <DiagramVisual diagram={slide.diagram} frame={frame} />
                    </div>
                    <p style={{ ...bodyStyle, maxWidth: 980, textAlign: 'center' }}>{slide.body}</p>
                </div>
            );
        case 'parts':
            return (
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: '0.7fr 1.3fr',
                        alignItems: 'center',
                        gap: 30,
                        height: '100%',
                    }}
                >
                    <div>
                        <p style={eyebrowStyle}>{slide.label} · whole and parts</p>
                        <h1 style={headingStyle}>{slide.title}</h1>
                        <p style={bodyStyle}>{slide.body}</p>
                    </div>
                    <DiagramVisual diagram={slide.diagram} frame={frame} />
                </div>
            );
        case 'comparison':
            return (
                <div style={{ display: 'flex', height: '100%', flexDirection: 'column', justifyContent: 'center' }}>
                    <div style={{ textAlign: 'center' }}>
                        <p style={eyebrowStyle}>{slide.label} · compare</p>
                        <h1 style={headingStyle}>{slide.title}</h1>
                        <p style={bodyStyle}>{slide.body}</p>
                    </div>
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 100px 1fr',
                            alignItems: 'stretch',
                            gap: 18,
                            marginTop: 34,
                        }}
                    >
                        {[0, 1].map((side) => (
                            <div
                                key={side}
                                style={{
                                    gridColumn: side === 0 ? '1' : '3',
                                    display: 'flex',
                                    minHeight: 200,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    borderRadius: 24,
                                    background: side === 0 ? '#eaf0fc' : '#f7eedc',
                                    padding: 28,
                                    textAlign: 'center',
                                }}
                            >
                                <p style={{ margin: 0, fontSize: 27, lineHeight: 1.3, fontWeight: 700 }}>
                                    {slide.diagram.labels[side]}
                                </p>
                            </div>
                        ))}
                        <div
                            style={{
                                gridColumn: '2',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '50%',
                                background: '#2f6eed',
                                color: '#ffffff',
                                fontSize: 20,
                                fontWeight: 800,
                            }}
                        >
                            VS
                        </div>
                    </div>
                </div>
            );
        case 'sequence':
            return (
                <div style={{ display: 'flex', height: '100%', flexDirection: 'column', justifyContent: 'center' }}>
                    <div style={{ maxWidth: 860 }}>
                        <p style={eyebrowStyle}>{slide.label} · step by step</p>
                        <h1 style={headingStyle}>{slide.title}</h1>
                        <p style={bodyStyle}>{slide.body}</p>
                    </div>
                    <div style={{ marginTop: 18 }}>
                        <DiagramVisual diagram={slide.diagram} frame={frame} />
                    </div>
                </div>
            );
        case 'equation': {
            const [left, right] = slide.diagram.labels;
            return (
                <div style={{ display: 'flex', height: '100%', flexDirection: 'column', justifyContent: 'center' }}>
                    <p style={eyebrowStyle}>{slide.label} · put the pieces together</p>
                    <h1 style={headingStyle}>{slide.title}</h1>
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 110px 1fr',
                            alignItems: 'center',
                            gap: 18,
                            marginTop: 42,
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                minHeight: 150,
                                alignItems: 'center',
                                justifyContent: 'center',
                                border: '2px solid #cddaf5',
                                borderRadius: 24,
                                background: '#ffffff',
                                padding: 24,
                                textAlign: 'center',
                                fontSize: 28,
                                fontWeight: 700,
                            }}
                        >
                            {left}
                        </div>
                        <div style={{ color: '#2f6eed', fontSize: 52, fontWeight: 800, textAlign: 'center' }}>
                            {slide.diagram.relation}
                        </div>
                        <div
                            style={{
                                display: 'flex',
                                minHeight: 150,
                                alignItems: 'center',
                                justifyContent: 'center',
                                border: '2px solid #cddaf5',
                                borderRadius: 24,
                                background: '#ffffff',
                                padding: 24,
                                textAlign: 'center',
                                fontSize: 28,
                                fontWeight: 700,
                            }}
                        >
                            {right}
                        </div>
                    </div>
                    <p style={bodyStyle}>{slide.body}</p>
                </div>
            );
        }

        case 'highlight': {
            const variant = (slideIndex - 1) % 4;
            if (variant === 0) {
                return (
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: '130px 1fr',
                            alignItems: 'center',
                            gap: 26,
                            height: '100%',
                        }}
                    >
                        <span style={{ color: '#2f6eed', fontSize: 150, fontWeight: 800, lineHeight: 1 }}>“</span>
                        <div>
                            <p style={eyebrowStyle}>{slide.label} · remember this</p>
                            <h1 style={{ ...headingStyle, fontSize: 44 }}>{slide.body}</h1>
                        </div>
                    </div>
                );
            }

            if (variant === 1) {
                return (
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 0.8fr',
                            alignItems: 'center',
                            gap: 36,
                            height: '100%',
                        }}
                    >
                        <div>
                            <p style={eyebrowStyle}>{slide.label} · focus</p>
                            <h1 style={headingStyle}>{slide.title}</h1>
                            <p style={bodyStyle}>{slide.body}</p>
                        </div>
                        <div
                            style={{
                                display: 'grid',
                                width: 300,
                                height: 300,
                                placeItems: 'center',
                                border: '18px solid #dbe7ff',
                                borderRadius: '50%',
                                background: '#2f6eed',
                                color: '#ffffff',
                                fontSize: 30,
                                fontWeight: 800,
                                textAlign: 'center',
                                padding: 30,
                            }}
                        >
                            KEY IDEA
                        </div>
                    </div>
                );
            }

            if (variant === 2) {
                return (
                    <div style={{ display: 'flex', height: '100%', flexDirection: 'column', justifyContent: 'center' }}>
                        <p style={eyebrowStyle}>{slide.label} · the takeaway</p>
                        <div
                            style={{
                                borderLeft: '14px solid #f1bf62',
                                background: '#ffffff',
                                padding: '34px 46px',
                                boxShadow: '0 18px 50px rgba(32,42,58,0.08)',
                            }}
                        >
                            <h1 style={{ ...headingStyle, fontSize: 42 }}>{slide.body}</h1>
                        </div>
                        <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
                            {[0, 1, 2, 3].map((index) => (
                                <span
                                    key={index}
                                    style={{
                                        width: 26 + index * 12,
                                        height: 8,
                                        borderRadius: 99,
                                        background: index === 3 ? '#2f6eed' : '#cddaf5',
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                );
            }

            return (
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: '0.5fr 1.5fr',
                        alignItems: 'center',
                        gap: 40,
                        height: '100%',
                    }}
                >
                    <div
                        style={{
                            display: 'grid',
                            width: 210,
                            height: 210,
                            placeItems: 'center',
                            borderRadius: 42,
                            background: '#f1bf62',
                            color: '#202a3a',
                            fontSize: 76,
                            fontWeight: 800,
                            transform: 'rotate(-6deg)',
                        }}
                    >
                        {slideIndex}
                    </div>
                    <div>
                        <p style={eyebrowStyle}>{slide.label} · keep this in mind</p>
                        <h1 style={{ ...headingStyle, fontSize: 44 }}>{slide.body}</h1>
                    </div>
                </div>
            );
        }
    }
}

function LessonComposition({ title, explanation, keyPoints }: VisualLessonProps) {
    const frame = useCurrentFrame();
    const slides = getSlides({ title, explanation, keyPoints });
    const slideIndex = Math.min(Math.floor(frame / SLIDE_DURATION), slides.length - 1);
    const slide = slides[slideIndex];
    const localFrame = frame % SLIDE_DURATION;

    return (
        <AbsoluteFill
            style={{
                background: '#f5f7fb',
                color: '#202a3a',
                fontFamily: 'Arial, sans-serif',
                padding: 64,
            }}
        >
            <div
                style={{
                    position: 'absolute',
                    inset: 36,
                    border: '1px solid #dfe5ef',
                    borderRadius: 28,
                    background: 'radial-gradient(circle at 90% 12%, #e1eaff 0, transparent 34%), #ffffff',
                }}
            />
            <div
                style={{
                    position: 'relative',
                    display: 'flex',
                    height: '100%',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '42px 50px 30px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <span
                        style={{
                            width: 12,
                            height: 12,
                            borderRadius: '50%',
                            background: '#2f6eed',
                        }}
                    />
                    <span
                        style={{
                            color: '#63718a',
                            fontSize: 20,
                            fontWeight: 700,
                            letterSpacing: 4,
                            textTransform: 'uppercase',
                        }}
                    >
                        Feynman Lens · learn by explaining
                    </span>
                </div>

                <div style={{ flex: 1, minHeight: 0, padding: '16px 0' }}>
                    <SlideContent slide={slide} frame={localFrame} slideIndex={slideIndex} />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                    <div
                        style={{
                            height: 6,
                            flex: 1,
                            overflow: 'hidden',
                            borderRadius: 999,
                            background: '#e5eaf2',
                        }}
                    >
                        <div
                            style={{
                                width: `${((slideIndex + 1) / slides.length) * 100}%`,
                                height: '100%',
                                borderRadius: 999,
                                background: '#2f6eed',
                            }}
                        />
                    </div>
                    <span style={{ color: '#63718a', fontSize: 18, fontWeight: 600 }}>
                        {slideIndex + 1} / {slides.length}
                    </span>
                </div>
            </div>
        </AbsoluteFill>
    );
}

export default function VisualLesson({ title, explanation, keyPoints }: VisualLessonProps) {
    const slides = getSlides({ title, explanation, keyPoints });

    return (
        <Player
            component={LessonComposition}
            inputProps={{ title, explanation, keyPoints }}
            durationInFrames={slides.length * SLIDE_DURATION}
            compositionWidth={1280}
            compositionHeight={720}
            fps={30}
            autoPlay
            controls
            showVolumeControls={false}
            style={{ width: '100%' }}
        />
    );
}

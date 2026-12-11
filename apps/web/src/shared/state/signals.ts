import type { PersonaCard } from '@lp/contracts';
import type { MoodDelta } from './mood';
import { touchTopic } from './params';

export interface ConversationSignals {
  mood: MoodDelta[];
  topics: string[];
  /** Что именно в реплике собеседника было прочитано — это видно в интерфейсе. */
  read: string[];
}

const PATTERNS: ReadonlyArray<{
  test: RegExp;
  kind: string;
  title: (match: RegExpExecArray | null) => string;
  dValence: number;
  dArousal: number;
}> = [
  {
    test: /(спасибо|благодар|отлично|здорово|круто|классно|интересно)/i,
    kind: 'praise',
    title: () => 'собеседник откликнулся тепло',
    dValence: 0.14,
    dArousal: 0.06,
  },
  {
    test: /(не соглас|неверно|ошибаешься|ерунда|бред|усложняешь|зря ты|глупост)/i,
    kind: 'disagreement',
    title: () => 'собеседник не согласился',
    dValence: -0.12,
    dArousal: 0.16,
  },
  {
    test: /(раздраж|бесит|злит|достал|наконец-то|опять)/i,
    kind: 'tension',
    title: () => 'в разговоре напряжение',
    dValence: -0.16,
    dArousal: 0.22,
  },
  {
    test: /(устал|тяж[её]л|плохо|плох|грустн|тревож|не спал|болит|потеря|подв[её]л|подвел|виноват|расстро|разочаров|невыносим)/i,
    kind: 'support',
    title: () => 'собеседнику тяжело',
    dValence: -0.08,
    dArousal: 0.04,
  },
  {
    test: /(рад|счастл|отпуск|свадьб|рожден|повыси|получилось|получилась|сдал|удалось|выиграл|отметил)/i,
    kind: 'joy',
    title: () => 'у собеседника хорошая новость',
    dValence: 0.2,
    dArousal: 0.14,
  },
  {
    test: /(расскажи про|а ты|что ты думаешь)/i,
    kind: 'interest',
    title: () => 'собеседник интересуется его делами',
    dValence: 0.1,
    dArousal: 0.08,
  },
  {
    test: /(забудь|не помни|я ошибся)/i,
    kind: 'correction',
    title: () => 'собеседник поправил себя',
    dValence: -0.02,
    dArousal: 0.02,
  },
];

export function readConversationSignals(persona: PersonaCard, text: string): ConversationSignals {
  const mood: MoodDelta[] = [];
  const read: string[] = [];
  const lower = text.toLowerCase();

  for (const pattern of PATTERNS) {
    const match = pattern.test.exec(text);
    if (!match) continue;
    mood.push({
      kind: pattern.kind,
      title: pattern.title(match),
      detail: `реплика: «${text.slice(0, 90)}»`,
      dValence: pattern.dValence,
      dArousal: pattern.dArousal,
      source: 'conversation',
    });
    read.push(pattern.kind);
  }

  // Упоминание интересной темы само по себе двигает настроение и вес темы:
  // это и есть адаптация без отдельной кнопки.
  const topics: string[] = [];
  for (const topic of persona.topics) {
    const word = topic.name.toLowerCase().split(' ')[0] ?? '';
    if (word.length > 3 && lower.includes(word)) {
      topics.push(topic.name);
      touchTopic(persona, topic.name);
    }
  }

  return { mood, topics, read };
}

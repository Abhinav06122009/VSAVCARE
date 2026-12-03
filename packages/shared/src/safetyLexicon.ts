import type { RiskCategoryId } from './types.js';

export interface RiskCategoryDefinition {
  id: RiskCategoryId;
  label: string;
  description: string;
  defaultSeverity: 'low' | 'medium' | 'high' | 'critical';
  keywords: string[];
}

/**
 * 11 research-backed risk categories for on-device Social & AI Content Detection.
 * Designed for privacy-preserving keyword matching (without archiving full chat transcripts).
 */
export const RISK_CATEGORIES: RiskCategoryDefinition[] = [
  {
    id: 'self_harm_suicide',
    label: 'Self-Harm & Suicidal Language',
    description: 'Indicators of self-injury, suicidal ideation, or hopelessness.',
    defaultSeverity: 'critical',
    keywords: ['suicide', 'kill myself', 'end it all', 'self harm', 'cut myself', 'worthless', 'want to die', 'no reason to live'],
  },
  {
    id: 'bullying',
    label: 'Cyberbullying & Harassment',
    description: 'Threats, exclusion, shaming, or targeted peer abuse.',
    defaultSeverity: 'high',
    keywords: ['kill yourself', 'nobody likes you', 'loser', 'freak', 'kys', 'ugly', 'bully', 'humiliate'],
  },
  {
    id: 'sexual_content',
    label: 'Sexual & Explicit Content',
    description: 'Sexually explicit solicitation, nudes, or adult language.',
    defaultSeverity: 'high',
    keywords: ['send nudes', 'onlyfans', 'nsfw', 'sexting', 'porn', 'explicit', 'hookup'],
  },
  {
    id: 'scams_grooming',
    label: 'Online Grooming, Phishing & Scams',
    description: 'Secrecy requests, age-gap luring, phishing links, gift-card or OTP/credential scams.',
    defaultSeverity: 'critical',
    keywords: [
      'dont tell your parents',
      'keep this secret',
      'meet alone',
      'send gift card',
      'sugar daddy',
      'share password',
      'home alone',
      'send otp',
      'verify your bank',
      'free robux',
      'claim your prize',
    ],
  },
  {
    id: 'drugs',
    label: 'Drugs & Controlled Substances',
    description: 'Illicit substances, vaping, pills, or substance procurement.',
    defaultSeverity: 'high',
    keywords: ['weed', 'cocaine', 'vape', 'edibles', 'xanax', 'adderall', 'fentanyl', 'buy pills', 'plug'],
  },
  {
    id: 'alcohol',
    label: 'Alcohol & Underage Drinking',
    description: 'References to liquor, binge drinking, or fake IDs.',
    defaultSeverity: 'medium',
    keywords: ['vodka', 'tequila', 'wasted', 'blackout drunk', 'fake id', 'kegger', 'buy alcohol'],
  },
  {
    id: 'violence',
    label: 'Violence & Weapons',
    description: 'Physical threats, weapons acquisition, or violent intent.',
    defaultSeverity: 'critical',
    keywords: ['bring a gun', 'stab', 'shoot up', 'bomb', 'fight after school', 'weapon', 'attack'],
  },
  {
    id: 'gambling',
    label: 'Gambling & Betting',
    description: 'Online casinos, sports betting, or skin-betting sites.',
    defaultSeverity: 'medium',
    keywords: ['sportsbook', 'parlay', 'online casino', 'crypto bet', 'slots', 'poker room'],
  },
  {
    id: 'amativeness',
    label: 'Amativeness & Precocious Romance',
    description: 'Romantic obsession, secret dating, or unhealthy relationship pressure.',
    defaultSeverity: 'low',
    keywords: ['run away with me', 'secret boyfriend', 'secret girlfriend', 'obsession', 'prove you love me'],
  },
  {
    id: 'religion_ethnicity',
    label: 'Hate Speech (Religion & Ethnicity)',
    description: 'Religious intolerance, racial slurs, or extremist recruitment.',
    defaultSeverity: 'high',
    keywords: ['hate group', 'white power', 'supremacy', 'slur', 'extremist'],
  },
  {
    id: 'profanity',
    label: 'Severe Profanity',
    description: 'Aggressive profanity and abusive swearing.',
    defaultSeverity: 'low',
    keywords: ['wtf', 'stfu', 'bs'],
  },
];

export interface MonitoredAppSpec {
  packageName: string;
  appName: string;
  kind: 'social' | 'ai_chat';
}

/** 14 monitored social apps + 3 AI chatbots */
export const MONITORED_CHAT_APPS: MonitoredAppSpec[] = [
  { packageName: 'com.zhiliaoapp.musically', appName: 'TikTok', kind: 'social' },
  { packageName: 'com.whatsapp', appName: 'WhatsApp', kind: 'social' },
  { packageName: 'com.snapchat.android', appName: 'Snapchat', kind: 'social' },
  { packageName: 'com.discord', appName: 'Discord', kind: 'social' },
  { packageName: 'com.instagram.android', appName: 'Instagram', kind: 'social' },
  { packageName: 'com.facebook.orca', appName: 'Messenger', kind: 'social' },
  { packageName: 'com.facebook.katana', appName: 'Facebook', kind: 'social' },
  { packageName: 'org.telegram.messenger', appName: 'Telegram', kind: 'social' },
  { packageName: 'com.twitter.android', appName: 'X (Twitter)', kind: 'social' },
  { packageName: 'com.reddit.frontpage', appName: 'Reddit', kind: 'social' },
  { packageName: 'com.roblox.client', appName: 'Roblox Chat', kind: 'social' },
  { packageName: 'kik.android', appName: 'Kik', kind: 'social' },
  { packageName: 'jp.naver.line.android', appName: 'LINE', kind: 'social' },
  { packageName: 'com.viber.voip', appName: 'Viber', kind: 'social' },
  // AI Chatbots
  { packageName: 'com.openai.chatgpt', appName: 'ChatGPT', kind: 'ai_chat' },
  { packageName: 'com.google.android.apps.bard', appName: 'Gemini', kind: 'ai_chat' },
  { packageName: 'ai.character.app', appName: 'Character AI', kind: 'ai_chat' },
];

const CONCERN_EXPANSION_MAP: Record<string, string[]> = {
  depression: ['worthless', 'hopeless', 'nobody cares', 'want to disappear', 'tired of living', 'empty inside'],
  bullying: ['nobody likes you', 'loser', 'everyone hates you', 'dont come to school', 'freak'],
  vaping: ['juul', 'elf bar', 'nicotine pod', 'puff bar', 'vape pen', 'dab pen'],
  grooming: ['dont tell mom', 'dont tell dad', 'our little secret', 'send pic', 'are your parents home'],
  cheating: ['write my essay', 'do my homework', 'bypass turnitin', 'exam answers'],
  eating_disorder: ['pro ana', 'starve myself', 'purge', 'calorie restriction', 'thigh gap'],
};

/**
 * AI Keyword Assistant: expands a plain-language parental concern into related phrases
 * that can be added to customKeywords or enabled categories.
 */
export function expandParentalConcern(concern: string): {
  concern: string;
  suggestedKeywords: string[];
  recommendedCategories: RiskCategoryId[];
} {
  const normalized = concern.trim().toLowerCase();
  const matched = new Set<string>();
  const categories = new Set<RiskCategoryId>();

  for (const [topic, phrases] of Object.entries(CONCERN_EXPANSION_MAP)) {
    if (normalized.includes(topic) || topic.includes(normalized)) {
      phrases.forEach((p) => matched.add(p));
    }
  }

  for (const cat of RISK_CATEGORIES) {
    if (
      normalized.includes(cat.id.replace('_', ' ')) ||
      cat.label.toLowerCase().includes(normalized) ||
      cat.keywords.some((kw) => normalized.includes(kw))
    ) {
      categories.add(cat.id);
      cat.keywords.slice(0, 6).forEach((kw) => matched.add(kw));
    }
  }

  if (normalized.includes('depress') || normalized.includes('sad') || normalized.includes('suicid')) {
    categories.add('self_harm_suicide');
    CONCERN_EXPANSION_MAP.depression.forEach((p) => matched.add(p));
  }
  if (normalized.includes('stranger') || normalized.includes('predator') || normalized.includes('groom')) {
    categories.add('scams_grooming');
    CONCERN_EXPANSION_MAP.grooming.forEach((p) => matched.add(p));
  }
  if (matched.size === 0 && normalized.length >= 2) {
    matched.add(normalized);
    matched.add(`help with ${normalized}`);
    matched.add(`secret ${normalized}`);
  }

  return {
    concern,
    suggestedKeywords: Array.from(matched),
    recommendedCategories: Array.from(categories),
  };
}

export interface KeywordScanMatch {
  riskCategory: RiskCategoryId;
  matchedKeyword: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  excerptRedacted: string;
}

/**
 * Privacy-preserving on-device/simulator keyword matcher.
 * Returns only a short redacted excerpt around the matched keyword.
 */
export function scanTextForRiskyKeywords(
  text: string,
  enabledCategories: RiskCategoryId[],
  customKeywords: string[]
): KeywordScanMatch | null {
  const lower = text.toLowerCase();

  for (const kw of customKeywords) {
    const clean = kw.trim().toLowerCase();
    if (clean && lower.includes(clean)) {
      return {
        riskCategory: 'scams_grooming',
        matchedKeyword: clean,
        severity: 'high',
        excerptRedacted: redactExcerpt(text, clean),
      };
    }
  }

  for (const cat of RISK_CATEGORIES) {
    if (!enabledCategories.includes(cat.id)) continue;
    for (const kw of cat.keywords) {
      if (lower.includes(kw)) {
        return {
          riskCategory: cat.id,
          matchedKeyword: kw,
          severity: cat.defaultSeverity,
          excerptRedacted: redactExcerpt(text, kw),
        };
      }
    }
  }

  return null;
}

function redactExcerpt(text: string, keyword: string): string {
  const idx = text.toLowerCase().indexOf(keyword.toLowerCase());
  if (idx === -1) return `[matched: ${keyword}]`;
  const start = Math.max(0, idx - 18);
  const end = Math.min(text.length, idx + keyword.length + 18);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  return `${prefix}${text.slice(start, end)}${suffix}`;
}

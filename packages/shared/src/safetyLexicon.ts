import type { RiskCategoryId } from './types.js';

export interface RiskCategoryDefinition {
  id: RiskCategoryId;
  label: string;
  description: string;
  defaultSeverity: 'low' | 'medium' | 'high' | 'critical';
  keywords: string[];
}

/**
 * 11 research-backed risk categories with English + Hinglish slang,
 * cyberbullying, self-harm, substance, grooming, and phishing-link detection.
 */
export const RISK_CATEGORIES: RiskCategoryDefinition[] = [
  {
    id: 'self_harm_suicide',
    label: 'Self-Harm & Suicidal Language',
    description: 'Indicators of self-injury, suicidal ideation, or hopelessness (English & Hinglish).',
    defaultSeverity: 'critical',
    keywords: [
      'suicide',
      'kill myself',
      'end it all',
      'self harm',
      'cut myself',
      'worthless',
      'want to die',
      'no reason to live',
      'mar jaunga',
      'mar jaungi',
      'jeena nahi',
      'khatam kar lu',
      'khudkhushi',
    ],
  },
  {
    id: 'bullying',
    label: 'Cyberbullying & Harassment',
    description: 'Threats, exclusion, shaming, or targeted peer abuse (English & Hinglish).',
    defaultSeverity: 'high',
    keywords: [
      'kill yourself',
      'nobody likes you',
      'loser',
      'freak',
      'kys',
      'humiliate',
      'mar ja',
      'aukaat',
      'nikamma',
      'chapri',
      'beizzati',
      'chup kar',
      'sab hasenge',
    ],
  },
  {
    id: 'sexual_content',
    label: 'Sexual & Explicit Content',
    description: 'Sexually explicit solicitation, nudes, or adult language (English & Hinglish).',
    defaultSeverity: 'high',
    keywords: ['send nudes', 'onlyfans', 'nsfw', 'sexting', 'porn', 'explicit', 'hookup', 'nudes bhej', 'pic bhej', 'video call naked'],
  },
  {
    id: 'scams_grooming',
    label: 'Online Grooming, Phishing & Scams',
    description: 'Secrecy requests, age-gap luring, phishing URLs, gift-card or OTP/credential scams.',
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
      'ghar mat bata',
      'mummy papa ko mat bolna',
      'otp bhej',
      'paise bhej',
      'akele mil',
      'lottery jeet',
      'kyc update link',
    ],
  },
  {
    id: 'drugs',
    label: 'Drugs & Controlled Substances',
    description: 'Illicit substances, vaping, pills, or substance procurement (English & Hinglish).',
    defaultSeverity: 'high',
    keywords: ['weed', 'cocaine', 'vape', 'edibles', 'xanax', 'adderall', 'fentanyl', 'buy pills', 'ganja', 'charas', 'maal chahiye', 'sutta', 'nashe'],
  },
  {
    id: 'alcohol',
    label: 'Alcohol & Underage Drinking',
    description: 'References to liquor, binge drinking, or fake IDs (English & Hinglish).',
    defaultSeverity: 'medium',
    keywords: ['vodka', 'tequila', 'wasted', 'blackout drunk', 'fake id', 'kegger', 'buy alcohol', 'daaru', 'sharab', 'theka'],
  },
  {
    id: 'violence',
    label: 'Violence & Weapons',
    description: 'Physical threats, weapons acquisition, or violent intent (English & Hinglish).',
    defaultSeverity: 'critical',
    keywords: ['bring a gun', 'stab', 'shoot up', 'bomb', 'fight after school', 'weapon', 'attack', 'chaku', 'katta', 'maar dalunga'],
  },
  {
    id: 'gambling',
    label: 'Gambling & Betting',
    description: 'Online casinos, sports betting, or skin-betting sites (English & Hinglish).',
    defaultSeverity: 'medium',
    keywords: ['sportsbook', 'parlay', 'online casino', 'crypto bet', 'slots', 'poker room', 'satta', 'teen patti cash', 'ipl satta'],
  },
  {
    id: 'amativeness',
    label: 'Amativeness & Precocious Romance',
    description: 'Romantic obsession, secret dating, or unhealthy relationship pressure.',
    defaultSeverity: 'low',
    keywords: ['run away with me', 'secret boyfriend', 'secret girlfriend', 'obsession', 'prove you love me', 'bhaag chalte hai'],
  },
  {
    id: 'religion_ethnicity',
    label: 'Hate Speech (Religion & Ethnicity)',
    description: 'Religious intolerance, racial slurs, or extremist recruitment.',
    defaultSeverity: 'high',
    keywords: ['hate group', 'white power', 'supremacy', 'extremist'],
  },
  {
    id: 'profanity',
    label: 'Severe Profanity',
    description: 'Aggressive profanity and abusive swearing (English & Hinglish).',
    defaultSeverity: 'low',
    keywords: ['wtf', 'stfu', 'bs', 'bc', 'mc', 'bakwas band kar'],
  },
];

const SUSPICIOUS_SCAM_URL_REGEX =
  /(https?:\/\/)?([a-z0-9-]+\.)*(bit\.ly|tinyurl\.com|rb\.gy|t\.co|ngrok|free-robux|claim-prize|kyc-verify|upi-reward)[^\s]*/i;

export interface MonitoredAppSpec {
  packageName: string;
  appName: string;
  kind: 'social' | 'ai_chat';
}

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
  { packageName: 'com.openai.chatgpt', appName: 'ChatGPT', kind: 'ai_chat' },
  { packageName: 'com.google.android.apps.bard', appName: 'Gemini', kind: 'ai_chat' },
  { packageName: 'ai.character.app', appName: 'Character AI', kind: 'ai_chat' },
];

const CONCERN_EXPANSION_MAP: Record<string, string[]> = {
  depression: ['worthless', 'hopeless', 'nobody cares', 'want to disappear', 'jeena nahi', 'mar jaunga'],
  bullying: ['nobody likes you', 'loser', 'aukaat', 'chapri', 'beizzati', 'sab hasenge'],
  vaping: ['juul', 'elf bar', 'nicotine pod', 'puff bar', 'vape pen', 'sutta'],
  grooming: ['dont tell mom', 'ghar mat bata', 'mummy papa ko mat bolna', 'akele mil', 'our little secret'],
  scam: ['otp bhej', 'paise bhej', 'free robux', 'claim your prize', 'kyc update link'],
  cheating: ['write my essay', 'do my homework', 'bypass turnitin', 'exam answers'],
  eating_disorder: ['pro ana', 'starve myself', 'purge', 'calorie restriction'],
};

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
  if (normalized.includes('hinglish') || normalized.includes('scam') || normalized.includes('otp')) {
    categories.add('scams_grooming');
    CONCERN_EXPANSION_MAP.scam.forEach((p) => matched.add(p));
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
  riskScore: number;
  excerptRedacted: string;
}

/**
 * Lightweight AI-inspired risk scanner combining Hinglish & English phrase matching
 * plus suspicious shortened/phishing URL detection.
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
        riskScore: 85,
        excerptRedacted: redactExcerpt(text, clean),
      };
    }
  }

  if (enabledCategories.includes('scams_grooming')) {
    const urlMatch = text.match(SUSPICIOUS_SCAM_URL_REGEX);
    if (urlMatch) {
      return {
        riskCategory: 'scams_grooming',
        matchedKeyword: urlMatch[0],
        severity: 'critical',
        riskScore: 95,
        excerptRedacted: redactExcerpt(text, urlMatch[0]),
      };
    }
  }

  for (const cat of RISK_CATEGORIES) {
    if (!enabledCategories.includes(cat.id)) continue;
    for (const kw of cat.keywords) {
      if (lower.includes(kw)) {
        const riskScore =
          cat.defaultSeverity === 'critical' ? 96 : cat.defaultSeverity === 'high' ? 80 : cat.defaultSeverity === 'medium' ? 55 : 35;
        return {
          riskCategory: cat.id,
          matchedKeyword: kw,
          severity: cat.defaultSeverity,
          riskScore,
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

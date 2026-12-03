export interface WebCategoryDef {
  id: string;
  label: string;
  group: 'Safety & Adult' | 'Legal & Risk' | 'Evasion & Downloads' | 'Social & Entertainment' | 'Commerce & Misc';
  sampleDomains: string[];
}

/** 30 Website Filtering Categories matching commercial parental DNS/VPN suites */
export const WEB_CATEGORIES: WebCategoryDef[] = [
  { id: 'adult', label: 'Adult & Pornography', group: 'Safety & Adult', sampleDomains: ['example-adult.com', 'pornhub.com', 'xvideos.com'] },
  { id: 'nudity', label: 'Nudity & Risque', group: 'Safety & Adult', sampleDomains: ['onlyfans.com'] },
  { id: 'violence', label: 'Violence & Gore', group: 'Safety & Adult', sampleDomains: ['gore-example.net'] },
  { id: 'self_harm', label: 'Self-Harm Promotion', group: 'Safety & Adult', sampleDomains: ['selfharm-forum.example'] },
  { id: 'hate_speech', label: 'Hate Speech & Extremism', group: 'Safety & Adult', sampleDomains: ['extremist-example.org'] },
  { id: 'weapons', label: 'Weapons & Firearms', group: 'Safety & Adult', sampleDomains: ['weapons-store.example'] },
  { id: 'drugs', label: 'Drugs & Narcotics', group: 'Legal & Risk', sampleDomains: ['weed-delivery.example'] },
  { id: 'alcohol', label: 'Alcohol & Breweries', group: 'Legal & Risk', sampleDomains: ['liquor-store.example'] },
  { id: 'tobacco_vape', label: 'Tobacco & Vaping', group: 'Legal & Risk', sampleDomains: ['vape-shop.example'] },
  { id: 'gambling', label: 'Gambling & Betting', group: 'Legal & Risk', sampleDomains: ['draftkings.com', 'bet365.com', 'stake.com'] },
  { id: 'malware', label: 'Malware & Ransomware', group: 'Legal & Risk', sampleDomains: ['malware-drop.example'] },
  { id: 'phishing', label: 'Phishing & Fraud', group: 'Legal & Risk', sampleDomains: ['free-robux-scam.example'] },
  { id: 'scam_crypto', label: 'Crypto Scams', group: 'Legal & Risk', sampleDomains: ['airdrop-scam.example'] },
  { id: 'illegal_content', label: 'Illegal Content', group: 'Legal & Risk', sampleDomains: ['dark-leak.example'] },
  { id: 'vpn_proxy', label: 'VPNs, Proxies & Anonymizers', group: 'Evasion & Downloads', sampleDomains: ['nordvpn.com', 'hidemyass.com', 'croxyproxy.com'] },
  { id: 'file_sharing', label: 'P2P & File Sharing', group: 'Evasion & Downloads', sampleDomains: ['thepiratebay.org', 'mega.nz', 'mediafire.com'] },
  { id: 'piracy', label: 'Warez & Piracy', group: 'Evasion & Downloads', sampleDomains: ['crack-download.example'] },
  { id: 'dynamic_dns', label: 'Dynamic DNS Hosts', group: 'Evasion & Downloads', sampleDomains: ['duckdns.org'] },
  { id: 'newly_registered', label: 'Newly Registered Domains', group: 'Evasion & Downloads', sampleDomains: ['fresh-domain-24h.example'] },
  { id: 'social_media', label: 'Social Networking', group: 'Social & Entertainment', sampleDomains: ['tiktok.com', 'instagram.com', 'snapchat.com', 'reddit.com'] },
  { id: 'chat_forums', label: 'Chat & Anonymous Forums', group: 'Social & Entertainment', sampleDomains: ['omegle-clone.example', '4chan.org'] },
  { id: 'dating', label: 'Dating & Matchmaking', group: 'Social & Entertainment', sampleDomains: ['tinder.com', 'bumble.com'] },
  { id: 'gaming', label: 'Online Gaming', group: 'Social & Entertainment', sampleDomains: ['roblox.com', 'twitch.tv', 'store.steampowered.com'] },
  { id: 'streaming_video', label: 'Video Streaming', group: 'Social & Entertainment', sampleDomains: ['youtube.com', 'netflix.com'] },
  { id: 'ai_chatbots', label: 'Generative AI Chatbots', group: 'Social & Entertainment', sampleDomains: ['chatgpt.com', 'character.ai', 'gemini.google.com'] },
  { id: 'podcasts_music', label: 'Music & Podcasts', group: 'Social & Entertainment', sampleDomains: ['spotify.com', 'soundcloud.com'] },
  { id: 'shopping', label: 'E-Commerce & Shopping', group: 'Commerce & Misc', sampleDomains: ['amazon.com', 'temu.com'] },
  { id: 'ads_trackers', label: 'Ads & Behavioral Trackers', group: 'Commerce & Misc', sampleDomains: ['doubleclick.net'] },
  { id: 'cryptomining', label: 'Browser Cryptomining', group: 'Commerce & Misc', sampleDomains: ['coinhive.example'] },
  { id: 'occult', label: 'Occult & Supernatural', group: 'Commerce & Misc', sampleDomains: ['occult-example.org'] },
];

export function classifyDomain(domain: string): string {
  const clean = domain.toLowerCase().replace(/^www\./, '');
  for (const cat of WEB_CATEGORIES) {
    if (cat.sampleDomains.some((d) => clean === d || clean.endsWith(`.${d}`))) {
      return cat.id;
    }
  }
  if (clean.includes('vpn') || clean.includes('proxy')) return 'vpn_proxy';
  if (clean.includes('bet') || clean.includes('casino')) return 'gambling';
  if (clean.includes('porn') || clean.includes('xxx')) return 'adult';
  return 'general';
}

export function evaluateUrlAccess(
  urlOrDomain: string,
  mode: 'unrestricted' | 'blacklist' | 'whitelist',
  blockedCategories: string[],
  blacklist: string[],
  whitelist: string[]
): { action: 'allowed' | 'blocked'; domain: string; category: string; reason: string } {
  let domain = urlOrDomain.trim().toLowerCase();
  try {
    if (domain.startsWith('http://') || domain.startsWith('https://')) {
      domain = new URL(domain).hostname.toLowerCase();
    } else {
      domain = domain.split('/')[0];
    }
  } catch {
    domain = domain.split('/')[0];
  }
  domain = domain.replace(/^www\./, '');
  const category = classifyDomain(domain);

  if (whitelist.some((w) => domain === w.toLowerCase() || domain.endsWith(`.${w.toLowerCase()}`))) {
    return { action: 'allowed', domain, category, reason: 'Matched whitelist' };
  }

  if (mode === 'unrestricted') {
    return { action: 'allowed', domain, category, reason: 'Unrestricted mode' };
  }

  if (mode === 'whitelist') {
    return { action: 'blocked', domain, category, reason: 'Not on parent whitelist' };
  }

  if (blacklist.some((b) => domain === b.toLowerCase() || domain.endsWith(`.${b.toLowerCase()}`))) {
    return { action: 'blocked', domain, category, reason: 'Matched custom blacklist' };
  }

  if (blockedCategories.includes(category)) {
    return { action: 'blocked', domain, category, reason: `Blocked category: ${category}` };
  }

  return { action: 'allowed', domain, category, reason: 'Allowed by policy' };
}

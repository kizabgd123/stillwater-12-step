export interface CrisisLine {
  id: string;
  label: string;
  numberDisplay: string;
  dialNumber: string;
  smsNumber?: string;
  description: string;
}

export const CRISIS_LINES: CrisisLine[] = [
  {
    id: '988',
    label: '988 Suicide & Crisis Lifeline',
    numberDisplay: '988',
    dialNumber: '988',
    smsNumber: '988',
    description: 'Free, confidential 24/7 support by call or text (US & Canada).',
  },
  {
    id: 'samhsa',
    label: 'SAMHSA National Helpline',
    numberDisplay: '1-800-662-4357',
    dialNumber: '18006624357',
    description: 'Free, confidential 24/7 treatment & recovery referral line.',
  },
];

export interface HaltItem {
  key: 'hungry' | 'angry' | 'lonely' | 'tired';
  letter: string;
  label: string;
  suggestion: string;
}

export const HALT_CHECK_ITEMS: HaltItem[] = [
  {
    key: 'hungry',
    letter: 'H',
    label: 'Hungry',
    suggestion: 'Drink a glass of water and have a simple snack before deciding anything else.',
  },
  {
    key: 'angry',
    letter: 'A',
    label: 'Angry',
    suggestion: 'Step into another room for five minutes and let the heat drop before replying.',
  },
  {
    key: 'lonely',
    letter: 'L',
    label: 'Lonely',
    suggestion: 'You don’t have to stay silent. Tap Call or Text on someone in your support circle.',
  },
  {
    key: 'tired',
    letter: 'T',
    label: 'Tired',
    suggestion: 'Rest is a recovery tool. Sit down, lower the lights, or give yourself permission to sleep.',
  },
];

export interface StarterCopingCard {
  id: string;
  title: string;
  detail: string;
}

export const STARTER_COPING_CARDS: StarterCopingCard[] = [
  {
    id: 'starter-pause',
    title: 'Delay 10 minutes',
    detail: 'Tell yourself you can revisit the thought in ten minutes. Most urges peak and crest quickly.',
  },
  {
    id: 'starter-water',
    title: 'Change rooms & cold water',
    detail: 'Splash cold water on your face, step outside for fresh air, or hold a cool glass in both hands.',
  },
  {
    id: 'starter-call',
    title: 'Make one short call',
    detail: 'Even a two-minute check-in breaks isolation. You don’t need to explain everything—just say hi.',
  },
];

export function sanitizeDialValue(raw: string): string {
  return raw.replace(/[^+0-9*#]/g, '');
}

export function buildTelHref(phone: string): string | null {
  const cleaned = sanitizeDialValue(phone);
  return cleaned.length >= 3 ? `tel:${cleaned}` : null;
}

export function buildSmsHref(phone: string): string | null {
  const cleaned = sanitizeDialValue(phone);
  return cleaned.length >= 3 ? `sms:${cleaned}` : null;
}

export function buildGoogleVoiceHref(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.length >= 7) {
    return `https://voice.google.com/u/0/calls?a=nc,%2B${digits}`;
  }
  return 'https://voice.google.com/u/0/calls';
}

export function isValidGoogleMeetUrl(raw: string): boolean {
  const trimmed = raw.trim();
  return /^https:\/\/meet\.google\.com\/[a-zA-Z0-9\-_/?=&]+$/.test(trimmed);
}

export function buildGoogleMeetHref(meetUrl?: string | null): string {
  if (meetUrl && isValidGoogleMeetUrl(meetUrl)) {
    return meetUrl.trim();
  }
  return 'https://meet.google.com/new';
}

export function buildPrimaryCallAction(contact: {
  name: string;
  phone: string;
  email: string;
  callMethod: 'google_meet' | 'google_voice' | 'phone';
  meetUrl: string;
}): { href: string; label: string; external: boolean } | null {
  if (contact.callMethod === 'google_meet') {
    return {
      href: buildGoogleMeetHref(contact.meetUrl),
      label: `Google Meet · ${contact.name}`,
      external: true,
    };
  }
  if (contact.callMethod === 'google_voice') {
    const voiceHref = buildGoogleVoiceHref(contact.phone);
    if (!voiceHref) return null;
    return {
      href: voiceHref,
      label: `Google Voice · ${contact.name}`,
      external: true,
    };
  }
  const telHref = buildTelHref(contact.phone);
  if (!telHref) return null;
  return {
    href: telHref,
    label: `Call ${contact.name}`,
    external: false,
  };
}

export function buildVerificationMailtoHref(
  email: string,
  contactName: string,
  verifyUrl: string,
  requesterName?: string
): string | null {
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return null;
  const sender = requesterName?.trim() || 'A friend on Stillwater';
  const subject = encodeURIComponent(`Please verify as my SOS support contact`);
  const body = encodeURIComponent(
    `Hi ${contactName},\n\n${sender} added you as a trusted SOS support contact in Stillwater.\nPlease open this link to confirm (or decline):\n${verifyUrl}\n\nYou can also optionally share your personal Google Meet room link there.\n\nThank you.`
  );
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${subject}&body=${body}`;
}

export function buildVerificationSmsHref(
  phone: string,
  verifyUrl: string,
  requesterName?: string
): string | null {
  const cleaned = sanitizeDialValue(phone);
  if (cleaned.length < 3) return null;
  const sender = requesterName?.trim() || 'I';
  const msg = encodeURIComponent(
    `${sender} added you as a trusted SOS support contact in Stillwater. Please confirm here: ${verifyUrl}`
  );
  return `sms:${cleaned}?body=${msg}`;
}

export function sanitizeHeaderValue(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').trim();
}

export function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeSubject(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return `=?UTF-8?B?${base64}?=`;
}

export function resolveSafeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildSosEmailMessage(input: {
  mode: 'sos_alert' | 'verification';
  toEmail: string;
  contactName: string;
  senderName: string;
  meetUrl: string;
  verifyUrl?: string;
  note?: string;
}): { subject: string; bodyText: string; raw: string } {
  const to = sanitizeHeaderValue(input.toEmail);
  const contact = sanitizeHeaderValue(input.contactName) || 'Friend';
  const sender = sanitizeHeaderValue(input.senderName) || 'Your friend on Stillwater';
  const safeMeet = buildGoogleMeetHref(input.meetUrl);
  const trimmedNote = input.note?.trim() ?? '';

  let subject: string;
  let bodyLines: string[];

  if (input.mode === 'sos_alert') {
    subject = `SOS: ${sender} needs support right now`;
    bodyLines = [
      `Hi ${contact},`,
      '',
      `${sender} tapped their SOS button in Stillwater and is reaching out to you right now.`,
      '',
      trimmedNote ? `Message: ${trimmedNote}` : '',
      trimmedNote ? '' : '',
      `Join a call directly on Google Meet:`,
      safeMeet,
      input.verifyUrl ? '' : '',
      input.verifyUrl ? `Confirm your SOS support contact link:\n${input.verifyUrl}` : '',
      '',
      'Sent directly via Stillwater SOS.',
    ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));
  } else {
    subject = `Please verify as ${sender}'s SOS support contact`;
    bodyLines = [
      `Hi ${contact},`,
      '',
      `${sender} added you as a trusted SOS support contact in Stillwater.`,
      'Please open this link to confirm (or decline):',
      input.verifyUrl || '',
      '',
      'You can also optionally share your personal Google Meet room link there.',
      'No account or sign-in is required.',
      '',
      'Thank you for being part of their support circle.',
    ];
  }

  const bodyText = bodyLines.join('\n').trim();
  const mime = [
    `To: ${to}`,
    `Subject: ${encodeMimeSubject(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    bodyText,
  ].join('\r\n');

  return {
    subject,
    bodyText,
    raw: encodeBase64Url(mime),
  };
}

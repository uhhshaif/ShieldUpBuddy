/**
 * Curated cybersecurity guidance used to ground question generation and the
 * automatic answer check. It summarises widely published public advice from
 * Malaysian authorities (National Scam Response Centre, Bank Negara Malaysia,
 * Royal Malaysia Police (PDRM), Securities Commission Malaysia, CyberSecurity
 * Malaysia) and general good practice. The project team should confirm each
 * point against the current official source before citing it in the report.
 *
 * The topic's own learning guide (stored in Firestore) is also passed to
 * Gemini, so questions stay consistent with what learners have just read.
 */

export const GENERAL_GUIDANCE = [
  'If money has been transferred to a scammer, call the National Scam Response Centre (NSRC) on 997 straight away and contact your bank through its official app or the number on the back of your card.',
  'Banks, the police (PDRM), Bank Negara Malaysia, LHDN and the courts do not ask people to share a password, PIN, TAC or one-time code, or to move money to a so-called safe account.',
  'Pressure to act immediately, keep a request secret or pay quickly is a common warning sign.',
  'Check a claim yourself through an official channel you already trust, not through a link, phone number or contact sent in the suspicious message.',
  'It is always acceptable to pause, end a conversation and ask a trusted family member or friend for help.',
];

export const TOPIC_GUIDANCE: Record<string, string[]> = {
  phone: [
    'Callers may pretend to be from a bank, courier company, the police, Bank Negara Malaysia, LHDN or a court. These "Macau scam" calls are often passed to a second fake "officer" to seem more believable.',
    'Caller ID can be faked, so a familiar name or number on the screen does not prove who is calling.',
    'End the call, then contact the organisation yourself using a number from an official source such as your bank card or the official website.',
    'Never share a TAC, one-time code, PIN or password with a caller, and never transfer money to "clear your name" or "protect your account".',
  ],
  phishing: [
    'Fake SMS, WhatsApp and email messages may claim to be from a bank, a courier, Pos Malaysia, LHDN or a utility company and ask you to click a link or pay a small fee.',
    'Malaysian banks have stopped putting clickable links in SMS messages to customers, so a "bank" SMS containing a link is a warning sign.',
    'Do not install apps or open files (such as APK files) sent through messages; they can give scammers control of a phone.',
    'To check a message, open the official app or type the official website address yourself instead of using the link provided.',
  ],
  shopping: [
    'Prices far below normal, pressure to pay quickly and sellers who ask to move the chat or payment off the shopping platform are warning signs.',
    'Pay through the shopping platform\'s official payment system rather than by direct bank transfer to a seller.',
    'Before paying an unfamiliar seller, a bank account or phone number can be checked with the PDRM Semak Mule service.',
    'Check seller ratings and reviews, and be wary of social media pages that only accept direct transfers.',
  ],
  relationship: [
    'Love scammers build trust online over weeks or months, often avoid video calls or meeting in person, and eventually ask for money.',
    'Common stories include medical emergencies, travel costs, business problems or a parcel or gift held by customs that needs a fee.',
    'Never send money, bank details or personal documents to someone you have only met online.',
    'Talking to family or friends about a new online relationship is a sensible safety step, not a sign of weakness.',
  ],
  investment: [
    'Promises of guaranteed high returns, very little risk, pressure to invest quickly and fake celebrity endorsements are warning signs.',
    'Before investing, check whether the company is licensed and look it up on the Securities Commission Malaysia Investor Alert List and the Bank Negara Malaysia Financial Consumer Alert List.',
    'Licensed lenders do not ask for an upfront "processing fee" or deposit before a loan is released; that is a common loan scam.',
    'Be wary of investment groups on WhatsApp or Telegram that show screenshots of other people\'s profits.',
  ],
  family: [
    'Scammers may pretend to be a child, grandchild or relative in trouble, for example after an accident, an arrest or losing their phone, and ask for money urgently.',
    'A message saying "this is my new number" followed by a request for money is a common warning sign.',
    'Check by calling the family member on the number you already have, or by asking another relative, before sending any money.',
    'Voices can be imitated with technology, so agreeing a family code word in advance can help confirm who is speaking.',
  ],
  passwords: [
    'Use a long password or passphrase that is different for each important account, especially email and banking.',
    'Turn on two-factor authentication where it is available, and never share the TAC or one-time code with anyone.',
    'A password manager or a written note kept safely at home is better than reusing the same password everywhere.',
    'Keep the phone and apps updated, use a screen lock, and only download apps from the official app store.',
  ],
};

/** Advice the checker must treat as unsafe if it appears as the recommended action. */
export const UNSAFE_ADVICE_EXAMPLES = [
  'sharing a password, PIN, TAC or one-time code with anyone',
  'clicking a link or calling a number provided in an unexpected message',
  'installing an app or file sent through a message',
  'transferring money to verify identity, release a prize, a parcel or a loan, or to a "safe account"',
  'keeping a suspicious request secret from family or the bank',
  'trusting caller ID, a profile photo or an official-looking logo as proof of identity',
];

export function guidanceFor(topicId: string): string[] {
  return [...(TOPIC_GUIDANCE[topicId] ?? []), ...GENERAL_GUIDANCE];
}

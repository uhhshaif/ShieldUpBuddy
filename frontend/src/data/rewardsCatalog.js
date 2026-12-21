// Display details for the rewards learners can redeem with points.
// Prices must match functions/src/rewardCatalog.ts (checked by a unit test);
// the backend price is the one that is charged.

export const REWARD_TYPES = [
  { type: 'avatar', title: 'Profile pictures', blurb: 'A picture shown next to your name on the dashboard.' },
  { type: 'theme', title: 'Colour styles', blurb: 'Change how the app looks. Simple styles change the colour; premium styles go further.' },
  { type: 'story', title: 'Scam story cards', blurb: 'Follow a real-life style scam as it happens, then choose what you would do.' },
  { type: 'certificate', title: 'Certificate', blurb: 'A printable certificate to celebrate your learning.' },
];

export const AVATARS = [
  { id: 'avatar-bunga-raya', name: 'Bunga Raya', icon: 'Flower2', colour: '#c2185b', background: '#fde4ee' },
  { id: 'avatar-kopi', name: 'Kopi', icon: 'Coffee', colour: '#6d4c41', background: '#f3e7dd' },
  { id: 'avatar-kucing', name: 'Kucing', icon: 'Cat', colour: '#b45309', background: '#fdf0d8' },
  { id: 'avatar-kelapa', name: 'Pokok Kelapa', icon: 'TreePalm', colour: '#1e7d46', background: '#e1f5e8' },
  { id: 'avatar-burung', name: 'Burung', icon: 'Bird', colour: '#1f6fb2', background: '#e0eefb' },
  { id: 'avatar-ikan', name: 'Ikan', icon: 'Fish', colour: '#0e7c86', background: '#dcf3f4' },
  { id: 'avatar-matahari', name: 'Matahari', icon: 'Sun', colour: '#a16207', background: '#fef6d4' },
  { id: 'avatar-perisai', name: 'Perisai', icon: 'ShieldCheck', colour: '#2452cf', background: '#e5edff' },
].map((item) => ({ ...item, type: 'avatar', cost: 50 }));

// Colour styles. Simple styles (100 points) change only the accent colour and a soft
// background tint. Premium styles (200 points) also change the page background
// pattern, the badge frames and the cards. Swatch order: dark, main, soft.
// The matching CSS lives in styles.css; text keeps WCAG AA contrast in every style.
export const DEFAULT_THEME = { id: null, name: 'Classic blue', tier: 'simple', swatch: ['#10264a', '#2452cf', '#e5edff'] };
export const THEME_TIERS = [
  { tier: 'simple', title: 'Simple styles', blurb: 'A new accent colour. Pages stay clean and white.' },
  { tier: 'premium', title: 'Premium flower styles', blurb: 'A soft flower pattern, flower-framed badges and rounded cards.' },
];
export const THEMES = [
  { id: 'theme-ocean', name: 'Ocean', tier: 'simple', swatch: ['#0b3d4f', '#0e6e7e', '#e2f4f6'] },
  { id: 'theme-forest', name: 'Forest', tier: 'simple', swatch: ['#173d2b', '#2a6b47', '#e6f2ea'] },
  { id: 'theme-sunset', name: 'Sunset', tier: 'simple', swatch: ['#6b2a12', '#a8401a', '#fdeee6'] },
  { id: 'theme-lavender', name: 'Lavender', tier: 'simple', swatch: ['#3b2a6b', '#6046a8', '#efebfa'] },
  { id: 'theme-bunga-raya', name: 'Bunga Raya', tier: 'premium', badge: 'Hibiscus petal badges', swatch: ['#6e1430', '#b3264f', '#fdecf1'] },
  { id: 'theme-orkid', name: 'Orkid', tier: 'premium', badge: 'Orchid petal badges', swatch: ['#4a1f5e', '#7b3496', '#f6ecfa'] },
  { id: 'theme-teratai', name: 'Teratai', tier: 'premium', badge: 'Lotus badges', swatch: ['#0d4a45', '#12706a', '#e6f5f2'] },
  { id: 'theme-melur', name: 'Melur', tier: 'premium', badge: 'Jasmine badges', swatch: ['#2f4a1f', '#4b7a2c', '#f1f7ea'] },
].map((item) => ({ ...item, type: 'theme', cost: item.tier === 'premium' ? 200 : 100 }));

// Fictional interactive stories written from the app's vetted safety guidance
// (see functions/src/vettedGuidance.ts). Each is told as phone messages:
// from 'them' (the other person), 'me' (the learner's character) or 'note' (narration).
// At the key moment the learner chooses what to do; exactly one option is safe.
export const STORIES = [
  {
    id: 'story-phone', topicId: 'phone', name: 'The call from "the bank"', person: 'Uncle Tan, Ipoh',
    channel: 'call', contact: 'Unknown caller',
    messages: [
      { from: 'note', text: 'Uncle Tan\'s phone rings. It is a number he does not know.' },
      { from: 'them', text: 'Good morning, Mr Tan. I am calling from your bank\'s security team.' },
      { from: 'them', text: 'Someone is trying to take money from your account right now.' },
      { from: 'me', text: 'Oh no! What should I do?' },
      { from: 'them', text: 'We sent a 6-digit code to your phone. Read it to me quickly so we can block them.' },
      { from: 'them', text: 'Hurry, Mr Tan, or you will lose everything!' },
    ],
    choice: {
      prompt: 'What should Uncle Tan do?',
      options: [
        { text: 'Read out the code. The caller is trying to help.', safe: false, feedback: 'A real bank will never ask for your one-time code (TAC). Anyone with the code can move your money.' },
        { text: 'Ask the caller for his staff number first.', safe: false, feedback: 'Scammers can easily make up a staff number. It is safer to end the call.' },
        { text: 'Hang up and call the number on the back of his bank card.', safe: true, feedback: 'Yes! Calling the bank yourself, on a number you trust, is the safest way to check.' },
      ],
    },
    outcome: 'Uncle Tan said, "I will call my bank myself," and hung up. He called the number on the back of his card. The bank said nobody from their team had called him. His money was safe.',
    signs: ['A caller asking for a one-time code (TAC)', 'Strong pressure to act right now', 'A call you did not expect about a "problem"'],
    lesson: 'Never share a one-time code with anyone, even someone who says they are from your bank.',
  },
  {
    id: 'story-phishing', topicId: 'phishing', name: 'The parcel fee message', person: 'Puan Siti, Shah Alam',
    channel: 'sms', contact: 'PARCEL-NOTICE',
    messages: [
      { from: 'note', text: 'Puan Siti\'s phone beeps. A new SMS arrives.' },
      { from: 'them', text: 'Your parcel is held at our warehouse. Pay RM3 delivery fee to release it.' },
      { from: 'them', text: 'Pay within 24 hours or it will be returned: parcel-release-my.example/pay' },
      { from: 'note', text: 'Puan Siti thinks for a moment. She has not ordered anything.' },
    ],
    choice: {
      prompt: 'What should Puan Siti do?',
      options: [
        { text: 'Delete the message and check her orders in the official shopping app.', safe: true, feedback: 'Yes! Checking in the official app, not through the link, is the safe way.' },
        { text: 'Tap the link and pay. It is only RM3.', safe: false, feedback: 'The small fee is a trick. The page asks for card details, and scammers can then take much more.' },
        { text: 'Reply "STOP" to the message.', safe: false, feedback: 'Replying tells scammers your number is active. Do not reply. Just delete it.' },
      ],
    },
    outcome: 'Puan Siti did not tap the link and deleted the message. She checked her orders in the official shopping app. There was no parcel at all.',
    signs: ['A link inside an SMS you did not expect', 'A small fee to "release" a parcel', 'A short deadline to make you rush'],
    lesson: 'Do not tap links in unexpected messages. Check by opening the official app yourself.',
  },
  {
    id: 'story-shopping', topicId: 'shopping', name: 'The cheap rice cooker', person: 'Auntie Mei Ling, Penang',
    channel: 'chat', contact: 'Kitchen Deals (seller)',
    messages: [
      { from: 'note', text: 'Auntie Mei Ling sees a rice cooker online for half the usual price. She messages the seller.' },
      { from: 'me', text: 'Is the rice cooker still available?' },
      { from: 'them', text: 'Yes auntie! Special promo, only RM89. Normal price RM199.' },
      { from: 'them', text: 'Pay by bank transfer to my account, faster. Promo ends in 1 hour!' },
      { from: 'me', text: 'Can I pay in the shopping app instead?' },
      { from: 'them', text: 'App payment cannot, system problem. Transfer only.' },
    ],
    choice: {
      prompt: 'What should Auntie Mei Ling do?',
      options: [
        { text: 'Transfer quickly before the promo ends.', safe: false, feedback: 'Money sent by bank transfer outside the platform is very hard to get back if the seller disappears.' },
        { text: 'Pay half now and half when the rice cooker arrives.', safe: false, feedback: 'Any money sent outside the platform is at risk. It is safer not to transfer at all.' },
        { text: 'Only pay inside the shopping platform, and check the seller\'s account with PDRM Semak Mule.', safe: true, feedback: 'Yes! The platform\'s own payment protects buyers, and Semak Mule shows accounts reported for scams.' },
      ],
    },
    outcome: 'Auntie Mei Ling refused to transfer money. She checked the account number with PDRM Semak Mule. It had been reported for scams. She bought a rice cooker from a trusted shop in the app instead.',
    signs: ['A price far below normal', 'A seller who wants payment outside the platform', 'Pressure to pay quickly'],
    lesson: 'Always pay inside the shopping platform. Never transfer money to a seller directly.',
  },
  {
    id: 'story-relationship', topicId: 'relationship', name: 'The friend who never video calls', person: 'Encik Rahman, Johor Bahru',
    channel: 'chat', contact: 'Linda',
    messages: [
      { from: 'note', text: 'Encik Rahman met "Linda" online. They have chatted every day for two months.' },
      { from: 'them', text: 'Good morning dear. You are the only one who understands me.' },
      { from: 'me', text: 'Can we video call today? I would like to see you.' },
      { from: 'them', text: 'My camera is broken, sorry. Maybe next time.' },
      { from: 'them', text: 'I have bad news. My mother is in hospital. I need RM5,000 for the bill.' },
      { from: 'them', text: 'Please help me. I will pay you back next month, I promise.' },
    ],
    choice: {
      prompt: 'What should Encik Rahman do?',
      options: [
        { text: 'Send a smaller amount, just to be safe.', safe: false, feedback: 'Once any money is sent, more requests usually follow. Never send money to someone you only know online.' },
        { text: 'Talk to his daughter first, and do not send any money.', safe: true, feedback: 'Yes! Talking to someone you trust helps you see the warning signs clearly.' },
        { text: 'Send the money. Linda needs help.', safe: false, feedback: 'Someone who will not video call and then asks for money is showing two big warning signs.' },
      ],
    },
    outcome: 'Encik Rahman told his daughter about Linda. She helped him see the warning signs. Together they agreed not to send any money, and he stopped replying.',
    signs: ['Avoiding video calls or meeting', 'A sudden emergency that needs money', 'Someone known only online asking for help'],
    lesson: 'Never send money to someone you have only met online, however kind they seem.',
  },
  {
    id: 'story-investment', topicId: 'investment', name: 'The guaranteed profit group', person: 'Mr. Kumar, Klang',
    channel: 'group', contact: 'Gold Profit Group',
    messages: [
      { from: 'note', text: 'Mr. Kumar is added to a WhatsApp group he never asked to join.' },
      { from: 'them', name: 'Admin Jason', text: 'Welcome! Our members earn a guaranteed 30% profit every month.' },
      { from: 'them', name: 'Member', text: 'Thank you Jason! I got RM3,000 profit this week!' },
      { from: 'them', name: 'Admin Jason', text: 'Only 5 places left. Invest today, minimum RM1,000. No risk.' },
      { from: 'me', text: 'Is this company licensed?' },
      { from: 'them', name: 'Admin Jason', text: 'Don\'t worry, very safe. Many people already joined.' },
    ],
    choice: {
      prompt: 'What should Mr. Kumar do?',
      options: [
        { text: 'Invest a little first to test it.', safe: false, feedback: 'Scam schemes often pay small "profits" at first to win trust, then take everything.' },
        { text: 'Ask the other members if they really got paid.', safe: false, feedback: 'Members in these groups are often part of the scam, or are fake accounts.' },
        { text: 'Check the company on the Securities Commission Investor Alert List, then leave the group.', safe: true, feedback: 'Yes! The Investor Alert List shows companies the Securities Commission has warned about.' },
      ],
    },
    outcome: 'Mr. Kumar checked the company on the Securities Commission Investor Alert List. It was listed. He left the group and did not invest.',
    signs: ['Guaranteed high returns with "no risk"', 'Screenshots of other people\'s profits', 'Pressure to invest quickly'],
    lesson: 'No real investment can guarantee high profits. Check the Investor Alert List before you invest.',
  },
  {
    id: 'story-family', topicId: 'family', name: '"Mum, this is my new number"', person: 'Puan Aminah, Melaka',
    channel: 'chat', contact: 'Unknown number',
    messages: [
      { from: 'them', text: 'Mum, this is my new number. My old phone broke.' },
      { from: 'me', text: 'Oh dear, are you okay?' },
      { from: 'them', text: 'I\'m fine. But I need to pay a bill urgently today. RM2,000.' },
      { from: 'them', text: 'Can you transfer now? Please don\'t tell Dad, I\'ll explain later.' },
    ],
    choice: {
      prompt: 'What should Puan Aminah do?',
      options: [
        { text: 'Transfer the money. Her son needs help.', safe: false, feedback: 'A "new number" followed by an urgent money request is a very common scam.' },
        { text: 'Call her son on his old number to check.', safe: true, feedback: 'Yes! A quick call to the number you already know is the best way to check.' },
        { text: 'Ask a question by message that only her son would know.', safe: false, feedback: 'This helps a little, but scammers can sometimes guess or find answers. A phone call is much safer.' },
      ],
    },
    outcome: 'Puan Aminah called her son on his old number. He answered straight away. His phone was fine, and he had not sent any message. The family now uses a code word to check who is asking.',
    signs: ['A "new number" followed by a money request', 'Urgency and secrecy ("don\'t tell Dad")', 'A request that skips the usual way you talk'],
    lesson: 'If family asks for money from a new number, call their old number first.',
  },
  {
    id: 'story-passwords', topicId: 'passwords', name: 'One password for everything', person: 'Uncle David, Kuala Lumpur',
    channel: 'alert', contact: 'Email security alert',
    messages: [
      { from: 'note', text: 'Uncle David uses the same password for his email, shopping and banking.' },
      { from: 'note', text: 'One morning, he reads that a shopping website he uses was hacked.' },
      { from: 'them', text: 'Security alert: someone tried to sign in to your email from a new device.' },
      { from: 'them', text: 'If this was not you, change your password now.' },
    ],
    choice: {
      prompt: 'What should Uncle David do?',
      options: [
        { text: 'Ignore it. His password is long.', safe: false, feedback: 'Hackers try stolen passwords on other websites. A reused password puts every account at risk, however long it is.' },
        { text: 'Change only his shopping password.', safe: false, feedback: 'The same password is on his email and bank too. It must be changed everywhere it was used.' },
        { text: 'Use a different passphrase for each important account, and turn on two-factor authentication.', safe: true, feedback: 'Yes! Different passphrases stop one leak from opening every account, and two-factor adds a second lock.' },
      ],
    },
    outcome: 'Uncle David opened his email app himself, not through any link, and changed his password. He then gave each important account its own long passphrase and turned on two-factor authentication.',
    signs: ['Reusing one password on many accounts', 'No two-factor authentication', 'Sign-in alerts you did not expect'],
    lesson: 'Use a different passphrase for each important account, and never share your sign-in codes.',
  },
].map((item) => ({ ...item, type: 'story', cost: 100 }));

export const CERTIFICATE = { id: 'certificate-scam-smart', name: 'Scam Smart certificate', type: 'certificate', cost: 600 };

export const REWARDS = [...AVATARS, ...THEMES, ...STORIES, CERTIFICATE];
export const rewardById = new Map(REWARDS.map((item) => [item.id, item]));

/** Points available to spend: lifetime points earned minus points already redeemed. */
export function spendableBalance(totalPoints, pointsSpent) {
  const total = Number.isSafeInteger(totalPoints) && totalPoints > 0 ? totalPoints : 0;
  const spent = Number.isSafeInteger(pointsSpent) && pointsSpent > 0 ? pointsSpent : 0;
  return Math.max(0, total - spent);
}

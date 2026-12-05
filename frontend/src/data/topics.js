export const topics = [
  {
    id: 'phone',
    title: 'Phone call scams',
    description: 'Learn what to do when a caller pretends to be from a bank or authority.',
    available: true,
  },
  {
    id: 'phishing',
    title: 'Phishing and fake links',
    description: 'Spot suspicious text messages, WhatsApp messages, emails and links.',
    available: false,
  },
  {
    id: 'shopping',
    title: 'Online shopping scams',
    description: 'Look for warning signs before buying from an online seller.',
    available: false,
  },
  {
    id: 'relationship',
    title: 'Love and relationship scams',
    description: 'Recognise online relationships that lead to requests for money.',
    available: false,
  },
  {
    id: 'investment',
    title: 'Investment and loan scams',
    description: 'Be cautious of offers promising easy money or quick loans.',
    available: false,
  },
  {
    id: 'family',
    title: 'Family emergency scams',
    description: 'Pause and check urgent messages asking for help or money.',
    available: false,
  },
  {
    id: 'passwords',
    title: 'Passwords and account safety',
    description: 'Protect your passwords and never share a one-time code.',
    available: false,
  },
];

export const phoneCallQuestions = [
  {
    prompt: 'A caller asks for your password or one-time code. What should you do?',
    scenario: '“I am calling from your bank. Please tell me your password so I can protect your account.”',
    options: ['Share it so the caller can help', 'End the call and never share your password or one-time code', 'Share only the one-time code'],
    correctIndex: 1,
    explanation: 'Keep passwords and one-time codes private. End the call. Your bank will not need you to tell these codes to a caller.',
  },
  {
    prompt: 'A caller says they are from your bank. How can you check?',
    scenario: '“I am from your bank. There is a problem with your account. Please follow my instructions.”',
    options: ['Ask the caller to prove it, then follow their instructions', 'Call the number shown on your phone', 'End the call and contact the bank using its official number'],
    correctIndex: 2,
    explanation: 'End the call first. Use the number on your bank card, statement or official website. Do not rely on a number given by the caller.',
  },
  {
    prompt: 'A caller says you must act now or your money will be lost. What should you do?',
    scenario: '“You must move your money right now. Do not hang up, or you will lose everything.”',
    options: ['Pause, end the call and check with your bank using its official number', 'Do what the caller says quickly', 'Give the caller your details so they can fix it'],
    correctIndex: 0,
    explanation: 'Scammers may try to make you panic. Take your time, end the call and verify the claim using official contact information before doing anything.',
  },
];

// Topic and activity content is loaded from published Firestore documents.
// Keep only stable topic IDs in the client; correct answers belong in the
// restricted questionAnswers collection and must never be bundled here.
export const topicIds = Object.freeze([
  'phone',
  'phishing',
  'shopping',
  'relationship',
  'investment',
  'family',
  'passwords',
]);

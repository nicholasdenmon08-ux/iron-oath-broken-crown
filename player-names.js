// Player-chosen names (lane qa32, 2026-12-21). A character, dynasty, descendant or institution name is the one
// piece of text a player types that other players read (settlement people lists, the atlas, chronicles). Until
// age assurance is verified the free-text lock (AGENTS.md) applies to names too: a name may not carry contact
// details or markup, so it cannot become a channel to reach a child. Ordinary names are untouched: letters
// (any script), spaces, apostrophes, hyphens, periods, Roman numerals and up to three digits.
const CONTACT = [
  /[\u0000-\u001f\u007f<>]/,                                  // control characters, markup
  /@/,                                                         // e-mail addresses and @handles
  /https?:|www\.|:\/\/|\b[a-z0-9-]+\.(?:com|net|org|io|gg|me|tv|app|co|uk|us|xyz|link|ly|gl|chat)\b/i, // links and domains
  /\b(?:discord|snapchat|snap|whatsapp|telegram|insta|instagram|tiktok|kik|skype|wechat|dm me|text me|call me)\b/i,
];
export function nameRefusal(name) {
  if (typeof name !== 'string') return 'invalid name';
  if (CONTACT.some(re => re.test(name)) || (name.match(/\d/g) ?? []).length > 3) return 'Names cannot include contact details, links or markup';
  return null;
}
export function assertPlayerName(name) { const why = nameRefusal(name); if (why) throw Error(why); }

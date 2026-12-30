import { generateText } from 'ai';
import { CORS, checkKey, error, preflight } from './_http.js';

// GET /api/idea  ->  { prompt }   a short, child-safe idea for something to paint.
// A small, fast model writes it; a random theme and twist keep the ideas varied.

const MODEL = process.env.IDEA_MODEL ?? 'anthropic/claude-haiku-5.5';

const THEMES = [
  'animals', 'the ocean', 'outer space', 'dinosaurs', 'a garden', 'the jungle', 'a snowy day', 'a city',
  'a farm', 'a castle', 'insects and bugs', 'birds', 'trains', 'boats', 'robots', 'music', 'sports',
  'food', 'a birthday', 'a forest', 'mountains', 'the desert', 'the weather', 'a fairy tale', 'pets',
  'a bakery', 'a library', 'a treehouse', 'the moon', 'a rainbow', 'an island', 'a circus',
];
const TWISTS = [
  'at night', 'made of candy', 'in the rain', 'that is tiny', 'that is giant', 'underwater', 'in winter',
  'having a party', 'in the clouds', 'wearing hats', 'at sunrise', 'on a picnic', 'learning to fly',
  'in a snow globe', 'on a rocket', 'in a teacup', 'having a race', 'at the beach', 'in autumn',
];

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export const OPTIONS = preflight;

export async function GET(request: Request) {
  const denied = checkKey(request);
  if (denied) return denied;

  let theme = '', twist = '';
  try {
    // The first non-empty line; one retry in case the model returns nothing.
    for (let attempt = 0; attempt < 2; attempt++) {
      theme = pick(THEMES); twist = pick(TWISTS);
      const prompt = clean(await ask(theme, twist));
      if (prompt) return Response.json({ prompt }, { headers: { ...CORS, 'cache-control': 'no-store' } });
    }
    return error(502, 'No idea came back. Try again.');
  } catch (err) {
    console.error('idea failed', { theme, twist, error: (err as Error)?.message });
    return error(502, 'Couldn’t think of an idea. Try again.');
  }
}

function clean(text: string) {
  const line = text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return line.replace(/^["'“]+|["'”.]+$/g, '').toLowerCase().slice(0, 120);
}

async function ask(theme: string, twist: string) {
  const { text } = await generateText({
    model: MODEL,
    temperature: 1,
    maxOutputTokens: 40,
    system:
      'You suggest ideas for a family making AI paintings on their TV, often with young children. ' +
      'Reply with ONE idea only: 4 to 10 words, lowercase, no quotes, no full stop. ' +
      'It must be child-safe and gentle: nothing violent, scary, sad or rude, no real people, brands or ' +
      'characters from films, books or games. Make it vivid, specific and fun to look at.',
    prompt: `Something to do with ${theme}, ${twist}.`,
  });
  return text;
}

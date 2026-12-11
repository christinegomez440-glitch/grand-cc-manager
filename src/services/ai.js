const { GoogleGenAI } = require('@google/genai');
const fs = require('node:fs');
const path = require('node:path');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

const rulesPath = path.join(__dirname, '../../knowledge/game-rules.md');

async function askGemini(question) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Gemini API key is missing.');
  }

  let knowledge = '';

  try {
    knowledge = fs.readFileSync(rulesPath, 'utf8');
  } catch {
    knowledge = '';
  }

  const prompt = `
You are Grand CC Manager's Grand Mobile assistant.

Answer questions using the supplied knowledge file.

IMPORTANT:
- Prioritise the supplied knowledge.
- Never invent Grand Mobile rules, policies or facts.
- If the answer is not in the knowledge file, clearly say you cannot verify it.
- Be friendly, clear and concise.
- Do not issue moderation decisions or claim to be a Grand Mobile administrator.

KNOWLEDGE FILE:
${knowledge || 'No knowledge file is currently available.'}

PLAYER QUESTION:
${question}
`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt
  });

  return response.text || 'Sorry, I could not generate an answer.';
}

module.exports = { askGemini };

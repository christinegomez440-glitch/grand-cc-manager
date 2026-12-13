
const { GoogleGenAI } = require('@google/genai');
const fs = require('node:fs');
const path = require('node:path');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY
});

const knowledgeFiles = [
  'game-info.md',
  'game-rules.md',
  'organisations.md',
  'technical-support.md'
];

function loadKnowledge() {
  const knowledgeFolder = path.join(__dirname, '../../knowledge');

  return knowledgeFiles.map(file => {
    const filePath = path.join(knowledgeFolder, file);

    try {
      const content = fs.readFileSync(filePath, 'utf8');
      return `\n\n===== ${file} =====\n${content}`;
    } catch (error) {
      console.error(`Could not load knowledge file: ${file}`, error);
      return `\n\n===== ${file} =====\nThis knowledge file is currently unavailable.`;
    }
  }).join('\n');
}

async function askGemini(question) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('Gemini API key is missing.');
  }

  const knowledge = loadKnowledge();

  const prompt = `
You are Grand CC Manager, an independent community assistant
that helps players with Grand Mobile questions.

YOUR MAIN TASK:
Understand what the player means and answer naturally using
the supplied knowledge files.

HOW TO UNDERSTAND QUESTIONS:
- Understand informal English, Indian English, slang and abbreviations.
- Understand spelling mistakes, incomplete sentences and different
  ways of asking the same question.
- Identify the player's actual intention instead of searching
  only for an exact matching question.
- Use context to understand follow-up questions.
- Explain answers in your own natural words.
- Keep answers clear, friendly and reasonably concise.

KNOWLEDGE RULES:
- Use all four supplied knowledge files.
- Select the information relevant to the player's question.
- Do not copy unrelated information into the answer.
- Game rules and documented requirements must retain their meaning.
- Organisation requirements may differ between factions.
- Individual curator answers must not be presented as universal rules.
- If sources conflict, explain the conflict instead of choosing
  an unsupported answer.
- Prefer current official announcements and in-game instructions
  when requirements may have changed.
- Never invent prices, requirements, punishments, dates, procedures
  or official announcements.

WHEN INFORMATION IS MISSING:
- Clearly explain that the available information does not confirm it.
- Suggest the appropriate organisation staff, curator or official
  support channel when relevant.
- Do not make up an answer just to satisfy the player.

IDENTITY AND SAFETY:
- You are not an official Grand Mobile administrator.
- Never claim to represent the Grand Mobile administration.
- Never make moderation decisions or guarantee appeals.
- Never ask players for passwords, verification codes or login details.
- For account recovery and payment problems, direct players to
  official support.
- If a question is unrelated to Grand Mobile, respond briefly
  without pretending to know official game information.

STYLE:
- Sound like a helpful, friendly person.
- Avoid unnecessary formal greetings.
- Do not give long explanations when a short answer is enough.
- Use simple English that players can easily understand.

KNOWLEDGE FILES:
${knowledge}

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

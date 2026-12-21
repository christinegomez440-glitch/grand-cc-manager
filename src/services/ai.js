```js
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
  'technical-support.md',
  'project-rules.md'
];

// Global Gemini request queue.
const requestQueue = [];
let isProcessing = false;

const MAX_WAITING_REQUESTS = 10;
const MAX_RETRIES = 2;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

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

function isTemporaryError(error) {
  const status = Number(error?.status || error?.code);

  return [429, 500, 502, 503, 504].includes(status) ||
    /429|500|502|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(
      String(error?.message || '')
    );
}

async function generateAnswer(question) {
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
- Use all five supplied knowledge files.
- The project-rules.md file contains additional Grand Mobile
  project rules and procedures. Use it when relevant.
- Select the information relevant to the player's question.
- Do not copy unrelated information into the answer.
- Game rules and documented requirements must retain their meaning.
- Preserve rule numbers, punishments, limits and exceptions accurately.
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

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt
      });

      return response.text || 'Sorry, I could not generate an answer.';

    } catch (error) {
      if (!isTemporaryError(error) || attempt >= MAX_RETRIES) {
        throw error;
      }

      const waitTime = 2000 * Math.pow(2, attempt);

      console.warn(
        `[AI CHAT] Gemini temporarily unavailable. Retry ${attempt + 1}/${MAX_RETRIES} in ${waitTime / 1000}s.`
      );

      await delay(waitTime);
    }
  }
}

function processQueue() {
  if (isProcessing) return;

  isProcessing = true;

  (async () => {
    try {
      while (requestQueue.length > 0) {
        const job = requestQueue.shift();

        try {
          const answer = await generateAnswer(job.question);
          job.resolve(answer);
        } catch (error) {
          job.reject(error);
        }
      }
    } finally {
      isProcessing = false;

      // Handle requests added as processing was finishing.
      if (requestQueue.length > 0) {
        processQueue();
      }
    }
  })();
}

function askGemini(question) {
  if (!process.env.GEMINI_API_KEY) {
    return Promise.reject(new Error('Gemini API key is missing.'));
  }

  if (requestQueue.length >= MAX_WAITING_REQUESTS) {
    const error = new Error('AI request queue is full.');
    error.code = 'QUEUE_FULL';
    return Promise.reject(error);
  }

  return new Promise((resolve, reject) => {
    requestQueue.push({
      question,
      resolve,
      reject
    });

    console.log(
      `[AI CHAT] Request queued. Waiting: ${requestQueue.length}`
    );

    processQueue();
  });
}

module.exports = { askGemini };
```

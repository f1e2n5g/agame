import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { isNpcId, NpcDialogueProfile, npcDialogueProfiles } from './src/npcDialogue';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '24kb' }));

const createLocalNpcReply = (profile: NpcDialogueProfile, playerMessage: string) => {
  const message = playerMessage.toLowerCase();

  if (message.includes('你是誰') || message.includes('你是谁') || message.includes('who are you')) {
    return `我是${profile.displayName}，${profile.role}。在普隆德拉廣場，只要你需要方向、補給或冒險建議，都可以來找我。`;
  }

  if (message.includes('任務') || message.includes('quest')) {
    return '廣場上有幾件適合新手的委託：巡視中央噴水池、探索外圍高塔，還有調查北側傳送門。先從最近的目標開始吧。';
  }

  if (message.includes('傳送') || message.includes('传送') || message.includes('portal')) {
    return '北側有一道青色傳送門，能量很明顯。靠近之前先確認補給充足，傳送後的位置可不一定溫柔。';
  }

  if (profile.id === 'alchemist') {
    return '嗯，這個問題有藥水的味道。紅藥水顧 HP，藍藥水顧 SP；如果你要長時間冒險，兩種都別忘了帶。';
  }

  if (profile.id === 'blacksmith') {
    return '想活得久，就別只看劍鋒。武器要利，防具也要穩；精煉之前，先想清楚你承不承受得起風險。';
  }

  return '我聽見了，冒險者。現在廣場很安全，你可以先查看任務、整理補給，再往北側傳送門前進。';
};

app.post('/api/npc-chat', async (req, res) => {
  const apiKey = process.env.MINIMAX_API_KEY;
  const baseUrl = process.env.MINIMAX_BASE_URL || 'https://api.minimaxi.com/v1';
  const model = process.env.MINIMAX_MODEL || 'MiniMax-M3';

  const npcId = String(req.body?.npcId || '');
  const playerMessage = String(req.body?.message || '').trim();
  const history = Array.isArray(req.body?.history) ? req.body.history : [];

  if (!isNpcId(npcId)) {
    return res.status(400).json({ error: 'Unknown NPC.' });
  }

  if (!playerMessage || playerMessage.length > 800) {
    return res.status(400).json({ error: 'Message must be between 1 and 800 characters.' });
  }

  const profile = npcDialogueProfiles[npcId];

  if (!apiKey) {
    return res.json({
      reply: createLocalNpcReply(profile, playerMessage),
      source: 'local'
    });
  }

  const safeHistory = history
    .filter((item) => item?.role === 'user' || item?.role === 'assistant')
    .slice(-8)
    .map((item) => ({
      role: item.role,
      content: String(item.content || '').slice(0, 800)
    }));

  try {
    const upstream = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: profile.systemPrompt },
          ...safeHistory,
          { role: 'user', content: playerMessage }
        ],
        thinking: { type: 'disabled' },
        temperature: 0.75,
        max_completion_tokens: 220
      })
    });

    const data = await upstream.json().catch(() => null);

    if (!upstream.ok) {
      console.warn('MiniMax request failed:', data?.error?.message || data?.message || upstream.statusText);
      return res.status(502).json({
        error: 'NPC 通訊暫時不穩，請稍後再試。'
      });
    }

    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) {
      return res.status(502).json({ error: 'MiniMax returned an empty reply.' });
    }

    return res.json({ reply });
  } catch (error) {
    console.warn('NPC chat server error:', error);
    return res.status(500).json({ error: 'NPC 通訊暫時不穩，請稍後再試。' });
  }
});

if (isProduction) {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
} else {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa'
  });
  app.use(vite.middlewares);
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Server listening on http://localhost:${port}`);
});

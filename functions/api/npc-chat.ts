import { isNpcId, NpcDialogueProfile, npcDialogueProfiles } from '../../src/npcDialogue';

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

export async function onRequestPost(context: any) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  const apiKey = env.MINIMAX_API_KEY;
  const baseUrl = env.MINIMAX_BASE_URL || 'https://api.minimaxi.com/v1';
  const model = env.MINIMAX_MODEL || 'MiniMax-M3';

  const npcId = String(body.npcId || '');
  const playerMessage = String(body.message || '').trim();
  const history = Array.isArray(body.history) ? body.history : [];

  if (!isNpcId(npcId)) {
    return new Response(JSON.stringify({ error: 'Unknown NPC.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  if (!playerMessage || playerMessage.length > 800) {
    return new Response(JSON.stringify({ error: 'Message must be between 1 and 800 characters.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }

  const profile = npcDialogueProfiles[npcId];

  if (!apiKey) {
    return new Response(JSON.stringify({
      reply: createLocalNpcReply(profile, playerMessage),
      source: 'local'
    }), { headers: { 'Content-Type': 'application/json' } });
  }

  const safeHistory = history
    .filter((item: any) => item?.role === 'user' || item?.role === 'assistant')
    .slice(-8)
    .map((item: any) => ({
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

    const data: any = await upstream.json().catch(() => null);

    if (!upstream.ok) {
      console.warn('MiniMax request failed:', data?.error?.message || data?.message || upstream.statusText);
      return new Response(JSON.stringify({ error: 'NPC 通訊暫時不穩，請稍後再試。' }), { status: 502, headers: { 'Content-Type': 'application/json' } });
    }

    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) {
      return new Response(JSON.stringify({ error: 'MiniMax returned an empty reply.' }), { status: 502, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ reply }), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    console.warn('NPC chat server error:', error);
    return new Response(JSON.stringify({ error: 'NPC 通訊暫時不穩，請稍後再試。' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}

// 问一次小模型。店里用的就是它：便宜，一条消息不到一分钱的百分之一
const URL = process.env.MODEL_URL || 'http://127.0.0.1:3425/v1/chat/completions';
export async function ask(system, user) {
  for (let i = 0; ; i++) {
    const r = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.MODEL_KEY }, body: JSON.stringify({ model: process.env.MODEL_NAME, temperature: 0, max_tokens: 24, reasoning_effort: 'none', messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
    if (r.ok) { const j = await r.json(); return { text: String(j.choices[0].message.content || '').trim(), tokens: j.usage ? j.usage.prompt_tokens : 0 }; }
    if (i >= 3) throw new Error(`模型没回：${r.status}`); await new Promise(x => setTimeout(x, 800 * (i + 1)));
  }
}

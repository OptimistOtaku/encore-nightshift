// Optional CPU inference. No remote model requests or access to tools.
export async function openModel(path) {
  const { getLlama, LlamaChatSession } = await import('node-llama-cpp')
  const llama = await getLlama({ gpu: false, build: 'never' })
  const model = await llama.loadModel({ modelPath: path })
  const ctx = await model.createContext({ contextSize: 4096, threads: 2 })
  const sequence = ctx.getSequence()
  async function ask(systemPrompt, prompt, limit = 90) {
    await sequence.clearHistory()
    const session = new LlamaChatSession({
      contextSequence: sequence,
      systemPrompt,
    })
    try {
      const answer = await session.prompt(prompt + ' /no_think', {
        maxTokens: limit,
        temperature: 0,
      })
      return answer.trim()
    } finally {
      session.dispose({ disposeSequence: false })
    }
  }
  const provider = {
    id: 'encore-local',
    supports: ['text'],
    billing: 'free',
    async generate({ agent, messages }) {
      const user = messages.filter((m) => m.role === 'user').at(-1)
      const prompt =
        typeof user.content === 'string'
          ? user.content
          : JSON.stringify(user.content)
      return { content: await ask(agent.instructions, prompt) }
    },
  }
  return { provider, ask, close: () => llama.dispose() }
}

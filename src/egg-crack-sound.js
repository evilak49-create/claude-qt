function createCrackBuffer(context) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.ceil(rate * .23), rate)
  const samples = buffer.getChannelData(0)
  let previousNoise = 0
  const fragmentOffsets = [.023, .049, .088]

  for (let i = 0; i < samples.length; i += 1) {
    const time = i / rate
    const noise = Math.random() * 2 - 1
    const snap = (noise - previousNoise * .75) * .38 * Math.exp(-time * 95)
    const impact = .26 * Math.sin(2 * Math.PI * (190 * time - 360 * time * time)) * Math.exp(-time * 46)
    const shards = fragmentOffsets.reduce((sum, offset, index) => {
      const age = time - offset
      return age < 0 ? sum : sum + noise * (.2 - index * .045) * Math.exp(-age * 142)
    }, 0)
    samples[i] = Math.tanh((snap + impact + shards) * Math.min(1, i / 24))
    previousNoise = noise
  }
  return buffer
}

export function createEggCrackSound() {
  let context
  let buffer

  return {
    prepare() {
      const Context = window.AudioContext || window.webkitAudioContext
      if (!Context) return
      try {
        context ??= new Context()
        if (context.state !== 'running') void context.resume().catch(() => {})
        buffer ??= createCrackBuffer(context)
        return () => {
          if (context?.state !== 'running') return
          try {
            const source = context.createBufferSource()
            source.buffer = buffer
            source.connect(context.destination)
            source.onended = () => source.disconnect()
            source.start()
          } catch { /* Audio is optional; the reward still proceeds. */ }
        }
      } catch { /* The browser may restrict or disable audio. */ }
    },
    close() {
      if (context && context.state !== 'closed') void context.close().catch(() => {})
      context = undefined
      buffer = undefined
    },
  }
}

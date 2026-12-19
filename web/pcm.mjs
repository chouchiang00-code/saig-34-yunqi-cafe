// The output buffer stays silent. Only the microphone input is copied.
class MonoRecorder extends AudioWorkletProcessor {
  process(inputs) {
    const input=inputs[0]?.[0]
    if (input?.length) this.port.postMessage(input.slice())
    return true
  }
}
registerProcessor('mono-recorder',MonoRecorder)


import {createRequire} from 'node:module'
// Run from the model directory using simple relative names. This is also
// compatible with Windows installations inside non-ASCII directories.
export function createMandarin(){
  const api=createRequire(import.meta.url)('../speech/sherpa-onnx.node')
  const model=api.createOfflineRecognizer({
    featConfig:{sampleRate:16000,featureDim:80},
    modelConfig:{paraformer:{model:'model.int8.onnx'},tokens:'tokens.txt',numThreads:2,debug:false,provider:'cpu',modelType:'paraformer'},
    decodingMethod:'greedy_search'
  })
  if(!model)throw Error('Offline model is unavailable')
  return function transcribe(pcm){
    const stream=api.createOfflineStream(model)
    const samples=new Float32Array(pcm.length>>1)
    for(let i=0;i<samples.length;i++)samples[i]=pcm.readInt16LE(i*2)/32768
    try{
      api.acceptWaveformOffline(stream,{samples,sampleRate:16000})
      api.decodeOfflineStream(model,stream)
      const data=JSON.parse(api.getOfflineStreamResultAsJson(stream))
      if(typeof data.text!=='string')throw Error('Unexpected local output')
      return data.text.slice(0,160)
    }finally{samples.fill(0)}
  }
}

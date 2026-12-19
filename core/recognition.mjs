import {makeSpeechWorker as makeSystemWorker} from './voice-worker.mjs'
import {makeMandarinWorker} from './mandarin-worker.mjs'
import {prepareAudio} from './audio.mjs'
import {resolveIntent} from './intent.mjs'

export function makeSpeechWorker(root){
  const system=makeSystemWorker(root),mandarin=makeMandarinWorker(root)
  return {
    probe:mandarin.probe,
    close(){system.close();mandarin.close()},
    async recognize(input){
      const {pcm,warning}=prepareAudio(input)
      try{
        if(warning==='silent')return {token:'ignore',reason:'silent',confidence:null}
        const [text,grammar]=await Promise.all([mandarin.recognize(pcm),system.recognize(pcm)])
        // No open-ended transcript or PCM is retained or sent to the client.
        return resolveIntent(text,grammar,warning)
      }finally{pcm.fill(0)}
    }
  }
}

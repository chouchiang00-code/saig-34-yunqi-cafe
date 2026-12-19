import {createMandarin} from './mandarin.mjs'
// Dedicated offline decoder. No microphone, file output, logger or HTTP client.
// IPC is an inherited anonymous pipe to the local server.
const transcribe=createMandarin()
process.on('disconnect',()=>process.exit(0))
process.on('message',packet=>{
  let pcm
  try{
    if(!Buffer.isBuffer(packet)||packet.length<3200||packet.length>224000||packet.length%2)throw Error()
    pcm=packet
    const text=transcribe(pcm)
    process.send({text})
  }catch{process.send({error:true})}
  finally{pcm?.fill(0)}
})
process.send({ready:true})

// Mono PCM16 little-endian, 16 kHz. Never trim pauses, modifiers or suffixes
// before the full-utterance check. Quantiles reduce the influence of a click.
export function prepareAudio(input){
  const n=input.length>>1, levels=[]
  let peak=0, clipped=0
  for(let i=0;i<n;i+=320){
    let sum=0,end=Math.min(n,i+320)
    for(let j=i;j<end;j++){
      const x=input.readInt16LE(j*2)
      peak=Math.max(peak,Math.abs(x));sum+=x*x
      if(Math.abs(x)>32500)clipped++
    }
    levels.push(Math.sqrt(sum/(end-i)))
  }
  levels.sort((a,b)=>a-b)
  const p=q=>levels[Math.min(levels.length-1,Math.floor(levels.length*q))]||0
  const floor=p(.14),speech=p(.95),tooLow=peak<24||speech<5
  const tooFlat=floor>32&&speech<floor*1.55
  const warning=tooLow?'silent':clipped>n*.04?'clipped':tooFlat?'background':speech<155?'quiet':''
  const gain=tooLow||tooFlat?1:Math.max(1,Math.min(38,31000/peak,2200/Math.max(1,speech)))
  const pcm=Buffer.from(input)
  if(gain>1.3)for(let i=0;i<n;i++)pcm.writeInt16LE(Math.round(input.readInt16LE(2*i)*gain),2*i)
  return {pcm,warning}
}

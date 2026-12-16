const el = id => document.getElementById(id);
const main = document.querySelector('main');
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const palette = ['#f38174','#71b9ef','#74cc98','#ffca50','#b898eb','#4ecbc9','#f39bca','#c99776'];
const audio = ['pour','collection','victory'].map(name => new Audio(name+'.wav'));
const initial = level => structuredClone(levels[level]);
let state = {level:0, board:initial(0), history:[], earned:[], stock:Array(8).fill(0), scene:0, paint:{}, mute:false};
let selected = -1, color = 0, labels, image, paused = false, enabled = true;
const platform = window.ytgame?.IN_PLAYABLES_ENV ? window.ytgame : null;
const key = 'quiet-pour-web-v1';
let writing = false, pending;
async function save(){
  pending = JSON.stringify(state);
  if(writing) return;
  writing = true;
  try {
    while(pending){
      const data = pending;
      pending = null;
      if(platform) await platform.game.saveData(data);
      else localStorage.setItem(key,data);
    }
  } catch { el('msg').textContent = 'Save unavailable. Keep this tab open.'; }
  finally { writing = false; }
}
function sync(){
  main.inert = paused || document.hidden || !labels;
  for(const clip of audio){
    clip.muted = state.mute || !enabled || main.inert;
    if(clip.muted) clip.pause();
  }
  el('sound').textContent = enabled && !state.mute ? 'Sound on' : 'Sound off';
  el('sound').disabled = !enabled;
}
function play(index){
  const clip = audio[index];
  if(!clip.muted){clip.currentTime=0;clip.play().catch(()=>{});}
}
function button(name,action){
  const node=document.createElement('button');
  node.textContent=name;
  node.onclick=action;
  return node;
}
const full = tube => tube.length===4 && tube.every(v=>v===tube[0]);
const won = () => state.board.every(t=>!t.length || full(t));
const complete = () => Object.keys(state.paint).length===art[state.scene].regionCount;
function render(){
  el('level').textContent='Level '+(state.level+1)+' / '+levels.length;
  el('title').textContent=art[state.scene].name;
  el('progress').textContent=Object.keys(state.paint).length+' / '+art[state.scene].regionCount;
  el('advance').hidden=!complete() || state.scene===art.length-1;
  el('next').hidden=!won() || state.level===levels.length-1;
  el('undo').disabled=!state.history.length;
  const board=el('board');
  board.style.gridTemplateColumns='repeat('+(state.board.length<=5?state.board.length:Math.ceil(state.board.length/2))+',1fr)';
  board.style.gridAutoRows='1fr';
  board.replaceChildren(...state.board.map((tube,i)=>{
    const node=button('',()=>pour(i));
    node.className='tube'+(selected===i?' selected':'');
    node.setAttribute('aria-label','Bottle '+(i+1)+': '+(tube.map(c=>c+1).join(', ')||'empty'));
    for(const c of tube){
      const layer=document.createElement('b');
      layer.style.setProperty('--c',palette[c]);
      layer.textContent=c+1;
      node.append(layer);
    }
    return node;
  }));
  el('colors').replaceChildren(...state.stock.map((n,i)=>{
    const node=button(n,()=>{color=i;render();el('msg').textContent='Tap a blank space in the picture.';});
    node.style.setProperty('--c',palette[i]);
    node.setAttribute('aria-label','Color '+(i+1)+', '+n+' paints');
    node.disabled=!n;
    if(color===i && n) node.className='chosen';
    return node;
  }));
}
function pour(i){
  const target=state.board[i];
  if(selected<0 || selected===i){
    selected=selected===i || !target.length ? -1:i;
    return render();
  }
  const source=state.board[selected], c=source.at(-1);
  if(target.length===4 || (target.length && target.at(-1)!==c)){
    selected=i;render();return;
  }
  state.history.push(structuredClone(state.board));
  if(state.history.length>100) state.history.shift();
  while(source.at(-1)===c && target.length<4) target.push(source.pop());
  selected=-1;
  const earned=full(target) && !state.earned.includes(c);
  if(earned){state.stock[c]+=4;state.earned.push(c);color=c;}
  el('msg').textContent=(earned?'Color '+(c+1)+'  +4  ·  ':'')+(won()?'Puzzle complete!':earned?'Tap the picture to paint.':'Match the top colors.');
  play(won()?2:earned?1:0);
  if (platform && won() && (state.best || 0) < state.level + 1) {
    state.best = state.level + 1;
    platform.engagement.sendScore({value:state.best}).catch(() => {
      el('msg').textContent = 'Puzzle complete! Score sync unavailable.';
    });
  }
  render();save();
  el('board').children[i].animate([{transform:'scale(.94)'},{transform:'scale(1)'}],220);
}
function paintImage(){
  const pixels=new ImageData(new Uint8ClampedArray(image.data),canvas.width,canvas.height);
  const rgb=palette.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
  for(let i=0;i<labels.length;i++){
    const c=state.paint[labels[i]];
    if(c===undefined) continue;
    for(let j=0;j<3;j++) pixels.data[i*4+j]=image.data[i*4+j]*rgb[c][j]/255;
    pixels.data[i*4+3]=255;
  }
  ctx.putImageData(pixels,0,0);
}
async function scene(){
  labels=null;sync();
  const name=art[state.scene].raster;
  const img=new Image();img.src=name+'.png';
  const response=await fetch(name+'.mask');
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const [buffer]=await Promise.all([new Response(stream).arrayBuffer(),img.decode()]);
  const [w,h,count]=new Int32Array(buffer,0,3);
  if(count!==art[state.scene].regionCount || w!==img.width || h!==img.height) throw Error('Invalid picture');
  canvas.width=w;canvas.height=h;
  ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0);
  image=ctx.getImageData(0,0,w,h);
  labels=new Int32Array(buffer,12,w*h);
  paintImage();render();sync();
}
canvas.onclick=e=>{
  if(!labels || complete()) return;
  const r=canvas.getBoundingClientRect(),w=canvas.width,h=canvas.height;
  const scale=Math.min(r.width/w,r.height/h);
  const x=Math.floor((e.clientX-r.left-r.width/2)/scale+w/2);
  const y=Math.floor((e.clientY-r.top-r.height/2)/scale+h/2);
  if(x<0||y<0||x>=w||y>=h) return;
  const region=labels[y*w+x];
  if(region<0 || region in state.paint) return;
  if(!state.stock[color]){el('msg').textContent='Choose a paint with stock first.';return;}
  state.paint[region]=color;state.stock[color]--;
  if(complete()){
    state.stock=state.stock.map(n=>n+art[state.scene].tier);
    el('msg').textContent='Picture complete! +'+art[state.scene].tier+' of every color.';
  }
  play(complete()?2:1);save();paintImage();render();
};
el('sound').onclick=()=>{state.mute=!state.mute;sync();save();};
el('undo').onclick=()=>{if(state.history.length){state.board=state.history.pop();refresh();}};
function refresh(){
  selected=-1;el('msg').textContent='Sort a full bottle to earn 4 paints.';render();save();
}
el('reset').onclick=()=>{state.history=[];state.board=initial(state.level);refresh();};
el('next').onclick=()=>{
  if(!won() || state.level>=levels.length-1)return;
  state.level++;state.earned=[];el('reset').click();
};
el('advance').onclick=async()=>{
  if(!complete() || state.scene>=art.length-1)return;
  state.scene++;state.paint={};save();await scene();
};
async function start(){
  platform?.game.firstFrameReady();
  if(platform){
    enabled=platform.system.isAudioEnabled();
    platform.system.onAudioEnabledChange(value=>{enabled=value;sync();});
    platform.system.onPause(()=>{paused=true;sync();save();});
    platform.system.onResume(()=>{paused=false;sync();});
  }
  try {
    const data=JSON.parse(platform?await platform.game.loadData():localStorage.getItem(key));
    if(data && levels[data.level] && art[data.scene] && data.stock?.length===8 && Array.isArray(data.board)) state=data;
  }catch{}
  document.addEventListener('visibilitychange',()=>{sync();if(document.hidden)save();});
  window.addEventListener('pagehide',save);
  color=Math.max(0,state.stock.findIndex(n=>n>0));
  await scene();
  platform?.game.gameReady();
}
start().catch(error=>{el('msg').textContent='Could not load picture. Reload to retry.';console.error(error);});

const fileInput=document.getElementById('videoFile');
const chooseVideoBtn=document.getElementById('chooseVideo');
// Aciona o seletor de arquivos diretamente a partir do toque do usuário (Android/Chrome).
chooseVideoBtn.addEventListener('click',()=>{ fileInput.click(); });
const preview=document.getElementById('preview');
const fileInfo=document.getElementById('fileInfo');
const cutsEl=document.getElementById('cuts');
const generateBtn=document.getElementById('generate');
const progressBox=document.getElementById('progressBox');
const barFill=document.getElementById('barFill');
const statusEl=document.getElementById('status');
const downloadArea=document.getElementById('downloadArea');
let videoFile=null, duration=0, selectedCut=0, ffmpeg=null, loaded=false, busy=false, objectUrl=null;

function timecode(sec){const m=Math.floor(sec/60),s=Math.floor(sec%60);return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;}
function renderCuts(){
  cutsEl.innerHTML='';
  for(let i=0;i<10;i++){
    const start=duration*i/10,end=duration*(i+1)/10;
    const btn=document.createElement('button');btn.className='cut'+(i===selectedCut?' selected':'');
    btn.innerHTML=`<b>Corte ${String(i+1).padStart(2,'0')}</b><span>${timecode(start)} até ${timecode(end)}</span>`;
    btn.addEventListener('click',()=>{selectedCut=i;renderCuts();});
    cutsEl.appendChild(btn);
  }
}
fileInput.addEventListener('change',()=>{
  const f=fileInput.files&&fileInput.files[0];
  if(!f){ fileInfo.textContent='Nenhum vídeo selecionado. Toque novamente em Selecionar vídeo da galeria.'; return; }
  if(!f.type.startsWith('video/')){fileInfo.textContent='Arquivo inválido. Selecione um vídeo.';return;}
  if(objectUrl)URL.revokeObjectURL(objectUrl);
  videoFile=f;objectUrl=URL.createObjectURL(f);preview.src=objectUrl;preview.hidden=false;
  fileInfo.textContent=`${f.name} • ${(f.size/1024/1024).toFixed(1)} MB • lendo duração...`;
  generateBtn.disabled=true;downloadArea.innerHTML='';
  preview.onerror=()=>{ fileInfo.textContent='Não foi possível abrir a prévia deste vídeo. Tente um MP4 comum.'; };
  preview.onloadedmetadata=()=>{
    duration=preview.duration;
    if(!Number.isFinite(duration)||duration<=0){fileInfo.textContent='Não foi possível ler a duração deste vídeo.';return;}
    if(duration>600){fileInfo.textContent='Este vídeo passa de 10 minutos. Escolha um vídeo menor.';cutsEl.innerHTML='';return;}
    if(duration<10){fileInfo.textContent='Escolha um vídeo com pelo menos 10 segundos.';return;}
    selectedCut=0;renderCuts();
    fileInfo.textContent=`${f.name} • ${(f.size/1024/1024).toFixed(1)} MB • ${timecode(duration)} • pronto para processar`;
    generateBtn.disabled=false;generateBtn.textContent='Gerar corte selecionado';
  };
});
function setProgress(p,msg){progressBox.hidden=false;barFill.style.width=Math.max(0,Math.min(100,p))+'%';statusEl.textContent=msg;}
async function loadEngine(){
  if(loaded)return;
  if(!window.FFmpegWASM||!window.FFmpegWASM.FFmpeg)throw new Error('Não foi possível carregar a biblioteca FFmpeg. Atualize a página e tente novamente.');
  ffmpeg=new window.FFmpegWASM.FFmpeg();
  ffmpeg.on('progress',({progress})=>{if(busy)setProgress(12+Math.max(0,Math.min(1,progress))*82,'Convertendo vídeo... '+Math.round(progress*100)+'%');});
  ffmpeg.on('log',({message})=>{if(message&&/error/i.test(message))console.warn(message);});
  const base='https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
  setProgress(2,'Baixando o motor de edição (primeira vez)...');
  await ffmpeg.load({coreURL:await toBlobURL(base+'/ffmpeg-core.js','text/javascript'),wasmURL:await toBlobURL(base+'/ffmpeg-core.wasm','application/wasm')});
  loaded=true;
}
async function toBlobURL(url,mime){
  const response=await fetch(url);if(!response.ok)throw new Error('Falha ao baixar o motor FFmpeg.');
  const blob=await response.blob();return URL.createObjectURL(new Blob([blob],{type:mime}));
}
generateBtn.addEventListener('click',async()=>{
  if(!videoFile||busy)return;
  busy=true;generateBtn.disabled=true;downloadArea.innerHTML='';
  try{
    await loadEngine();
    setProgress(8,'Preparando o arquivo...');
    const inputName='input_video';
    await ffmpeg.writeFile(inputName,new Uint8Array(await videoFile.arrayBuffer()));
    const start=duration*selectedCut/10;
    const length=duration/10;
    const outputName=`corte_${String(selectedCut+1).padStart(2,'0')}.mp4`;
    setProgress(12,'Cortando e convertendo para vertical 9:16...');
    const vf='scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1';
    const result=await ffmpeg.exec(['-ss',String(start),'-i',inputName,'-t',String(length),'-vf',vf,'-c:v','libx264','-preset','ultrafast','-crf','28','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',outputName]);
    if(result!==0)throw new Error('O FFmpeg não conseguiu concluir a conversão deste vídeo.');
    const data=await ffmpeg.readFile(outputName);
    const blob=new Blob([data.buffer],{type:'video/mp4'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');link.className='download';link.href=url;link.download=outputName;link.textContent=`⬇ Baixar ${outputName} (${(blob.size/1024/1024).toFixed(1)} MB)`;
    downloadArea.appendChild(link);
    setProgress(100,'Corte pronto! Baixe o MP4. Depois, você pode compartilhar o arquivo com o CapCut.');
    try{await ffmpeg.deleteFile(outputName);await ffmpeg.deleteFile(inputName);}catch(e){}
  }catch(err){
    console.error(err);setProgress(0,'Erro: '+(err.message||'falha no processamento')+' Se o celular travar, tente um vídeo menor ou com resolução mais baixa.');
  }finally{busy=false;generateBtn.disabled=false;generateBtn.textContent='Gerar outro corte';}
});
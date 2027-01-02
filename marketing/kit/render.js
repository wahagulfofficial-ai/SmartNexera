// node render.js <check|full> <id>...   Needs Playwright, ffmpeg, python3 with numpy, and the Inter font.
const{chromium}=require('playwright'),fs=require('fs'),{execFileSync:x}=require('child_process'),path=require('path');
const[mode,...ids]=process.argv.slice(2),d=JSON.parse(fs.readFileSync(path.join(__dirname,'content.json'))),out=process.env.OUT||'/tmp/kit';fs.mkdirSync(out,{recursive:true});
(async()=>{const b=await chromium.launch();const all=[...d.reels,...d.photos].filter(c=>!ids.length||ids.includes(c.id));
const one=async c=>{const v=!!c.msgs,p=await b.newPage({viewport:{width:1080,height:v?1920:1350}});await p.goto('file://'+path.join(__dirname,'template.html'));await p.evaluate(c=>init(c),c);await p.evaluate(()=>document.fonts.ready);
if(!v){await p.screenshot({path:`${out}/${c.id}.png`});return p.close()}
const{D,marks}=await p.evaluate(()=>({D,marks}));
if(mode==='check'){let i=0;for(const t of[0,marks.at(-1)+1,D-1]){await p.evaluate(t=>seek(t),t);await p.screenshot({path:`${out}/${c.id}-${i++}.jpg`,type:'jpeg',quality:80})}return p.close()}
const f=`${out}/f-${c.id}`;fs.mkdirSync(f,{recursive:true});const n=Math.round(D*30);for(let i=0;i<n;i++){await p.evaluate(t=>seek(t),i/30);await p.screenshot({path:`${f}/${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:92})}await p.close();
x('python3',[path.join(__dirname,'sound.py'),`${f}.wav`,String(n/30),String(d.reels.indexOf(c)),marks.join(',')]);
x('ffmpeg',['-y','-loglevel','error','-framerate','30','-i',`${f}/%04d.jpg`,'-i',`${f}.wav`,'-vf','scale=in_range=full:out_range=tv,format=yuv420p','-colorspace','bt709','-c:v','libx264','-crf','20','-c:a','aac','-b:a','160k','-af','loudnorm=I=-16:TP=-1.5','-ar','44100','-movflags','+faststart','-shortest',`${out}/${c.id}.mp4`]);fs.rmSync(f,{recursive:true});fs.rmSync(`${f}.wav`);console.log(c.id,n/30)};
for(let i=0;i<all.length;i+=3)await Promise.all(all.slice(i,i+3).map(one));await b.close()})()

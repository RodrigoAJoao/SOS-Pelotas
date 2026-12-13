import fs from 'node:fs';
const SRC=process.argv[2], OUT=process.argv[3];
const lines=fs.readFileSync(SRC,'utf8').split('\n');
const iA=lines.findIndex(l=>l.startsWith('const admin="')), iP=lines.findIndex(l=>l.startsWith('const publicHtml="'));
const lit=l=>JSON.parse(l.slice(l.indexOf('=')+1).replace(/;\s*$/,''));
let gestor=lit(lines[iA]), morador=lit(lines[iP]);
function once(s,from,to,label){const n=s.split(from).length-1; if(n!==1) throw new Error(`troca "${label}": esperava 1 ocorrência, achei ${n}`); return s.replace(from,()=>to)}
function page(html,role){
  let s=html;
  // 1) abas: gestor troca "Sinais" por "Situação"; morador esconde a aba 2 (índices preservados)
  s=once(s,"const titles= isManager?['Sinais','Alertas','Apoio']:['Alertas','Mapa','Situação','Contatos','Apoio'],navLabels=titles",
           "const titles= isManager?['Situação','Alertas','Apoio']:['Alertas','Mapa','Situação','Contatos','Apoio'],navLabels=titles,hiddenTabs=isManager?[]:[2]",'titles');
  s=once(s,"const navIcons=isManager?['map','warn','home']","const navIcons=isManager?['water','warn','home']",'navIcons');
  s=once(s,"$('nav').innerHTML=titles.map((t,i)=>btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')).join('')",
           "$('nav').innerHTML=titles.map((t,i)=>hiddenTabs.includes(i)?'':btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')).join('')",'nav');
  // 2) conteúdo: página 0 do gestor vira o painel de situação; morador ganha o espaço "Sua rua" na página 0
  s=once(s,"$('content').innerHTML=(isManager?'':locationBar())+(isManager?[monitor,bulletinPage,managerHouses]:[home,mapScreen,report,contacts,shelterPage])[page]()",
           "$('content').innerHTML=(isManager?'':(page===0?'<div id=\"eloMinhaRua\"></div>':locationBar()))+(isManager?[situacaoPage,bulletinPage,managerHouses]:[home,mapScreen,report,contacts,shelterPage])[page]()",'content');
  // 3) gancho depois de cada render + API mínima para os módulos
  s=once(s," if(scroll)window.scrollTo(0,0)\n}\nfunction go(n){",
           " if(scroll)window.scrollTo(0,0)\n eloHooks()\n}\nfunction situacaoPage(){return heading('Situação','agora','Pelotas, RS')+'<div id=\"eloSituacao\" class=\"stack\"></div>'}\nfunction eloHooks(){const st={page,isManager,area,pointer,focus};for(const f of (window.eloExt&&window.eloExt.afterRender)||[]){try{f(st)}catch(e){console.error('elo módulo:',e)}}}\nfunction go(n){",'hook');
  s=once(s,"frameZone();render();before=signature()\n",
           "window.eloApp={isManager,keys:{pubKey,houseKey},state:()=>({page,area,pointer,focus}),refresh:()=>{before='';refresh()},go,ic,setLoc:(c,p)=>setLoc(c,p)}\nframeZone();render();before=signature()\n",'api');
  // 4) módulos carregados antes do script principal
  const mods=['sync.js', role==='gestor'?'situacao.js':'minha-rua.js'].map(m=>`<script src="js/${m}"></script>`).join('');
  const css='<style>#elo .serviceChoice .tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:8px}'+
    'html body #elo#elo .serviceChoice .tools>button{width:100%;min-width:0;margin:0;height:auto;padding-inline:8px;line-height:1.25;font-size:min(var(--labelSize),4.2vw)}'+
    'html #elo svg path.flood{fill:#2f7fb8;fill-opacity:.62;stroke:none;pointer-events:none}'+
    'html body #elo#elo .legend .historicKey::before{background:#2f7fb8!important;border-color:#2f7fb8!important;opacity:.75}</style>';
  s=once(s,"</div><script>(function(){\n'use strict'","</div>"+css+"<script>window.eloExt={afterRender:[]}</script>"+mods+"<script>(function(){\n'use strict'",'scripts');
  if(role==='morador') s=once(s,"#elo{--tabs:5}","#elo{--tabs:4}",'tabs');
  // aba Alertas sem o mapa pequeno (o mapa fica na aba Mapa)
  s=once(s,"<div class=\"stack master\">\n <section class=\"panel overview\">\n\n ${carto(z,true)}`+ (pointer?`<div class=\"box tightBox\"><p class=\"muted tight\">${positionInfo(z)}</p>${pointer?`<p class=\"tight\">${pointer.lat}, ${pointer.lon}</p>`:''}</div>`:'')+`</section>\n </div>\n ","",'home sem mapa');
  // rua escolhida vale como ponto para as distâncias, sem vencer em 15 minutos
  s=once(s,"const hasPoint=()=>gpsFresh()||!!(pointer?.manual&&Date.now()-pointer.at>=0&&Date.now()-pointer.at<=900000)",
           "const hasPoint=()=>gpsFresh()||!!(pointer?.manual&&(pointer.street||Date.now()-pointer.at>=0&&Date.now()-pointer.at<=900000))",'hasPoint');
  s=once(s,"pointer?.manual?'Ponto no mapa'","pointer?.street?'Minha rua':pointer?.manual?'Ponto no mapa'",'rotulo rua');
  // mapa: camada de 2024 feita dos endereços alagados, com explicação e números do bairro tocado
  s=once(s,"Alagamentos históricos</label>","Alagou em 2024</label>",'rotulo camada');
  s=once(s,"<span class=\"historicKey\">Alagamento histórico</span>","<span class=\"historicKey\">Endereços alagados em 2024</span>",'legenda');
  s=once(s,"<p class=\"tight muted\">Verde · Abrigo com vagas. Roxo · Ponto de apoio. O mapa não informa rotas ou condições de acesso.</p>",
           "<p class=\"tight muted\">Verde · Abrigo com vagas. Roxo · Ponto de apoio. O mapa não informa rotas ou condições de acesso.${hist?' Azul · quadras de cerca de 44 m com endereços da lista oficial de alagados em 2024. Toque num bairro para ver os números.':''}</p>${hist?'<p id=\"eloHist\" class=\"tight\" role=\"status\"></p>':''}",'explica camada');
  return s;
}
gestor=page(gestor,'gestor'); morador=page(morador,'morador');
// lançador: tira as duas páginas embutidas e aponta o iframe para os arquivos
let idx=lines.filter((_,i)=>i!==iA&&i!==iP).join('\n');
idx=once(idx,"child.srcdoc=role==='gestor'?admin:publicHtml","child.src=role==='gestor'?'gestor.html':'morador.html'",'iframe');
idx=once(idx,"Acompanhe sinais, registre alertas e atualize os locais de apoio.","Acompanhe a situação, publique alertas e atualize os locais de apoio.",'texto do gestor');
// link direto (?p=cidadao-app abre o perfil sem passar pela escolha) e cópia offline (sw.js)
idx=once(idx,"if(defaultStart)openProfile(defaultStart)\n</script></body></html>",
  "const inicio=new URLSearchParams(location.search).get('p')||defaultStart\nif(inicio)openProfile(inicio)\nif('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})\n</script></body></html>",'inicio');
const MAPA=new URL('./dados/mapa_alagamento.json',import.meta.url);
if(fs.existsSync(MAPA)){
  const novo=JSON.parse(fs.readFileSync(MAPA,'utf8')).flood;
  const i=idx.indexOf('"flood":['); if(i<0||idx.indexOf('"flood":[',i+1)>=0) throw new Error('geo.flood: esperava 1 ocorrência');
  let k=i+8,d=0; for(;k<idx.length;k++){const c=idx[k]; if(c==='"'){k++; while(idx[k]!=='"'){if(idx[k]==='\\')k++; k++} continue} if(c==='[')d++; else if(c===']'){d--; if(!d)break}}
  idx=idx.slice(0,i)+'"flood":'+JSON.stringify(novo)+idx.slice(k+1);
} else console.warn('aviso: dados/mapa_alagamento.json não existe; o mapa mantém os polígonos antigos');
fs.mkdirSync(OUT+'/js',{recursive:true});
fs.writeFileSync(OUT+'/index.html',idx); fs.writeFileSync(OUT+'/gestor.html',gestor); fs.writeFileSync(OUT+'/morador.html',morador);
for(const m of ['sync.js','situacao.js','minha-rua.js']){const p=OUT+'/js/'+m; if(!fs.existsSync(p)) fs.writeFileSync(p,`// ${m}: módulo do Elo (a preencher). Registra funções em window.eloExt.afterRender.\n`)}
console.log('ok', {index:idx.length, gestor:gestor.length, morador:morador.length});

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
           "window.eloApp={isManager,geo,keys:{pubKey,houseKey},state:()=>({page,area,pointer,focus}),refresh:()=>{before='';refresh()},go,ic,setLoc:(c,p)=>setLoc(c,p)}\nframeZone();render();before=signature()\n",'api');
  // 4) módulos carregados antes do script principal
  const mods=['sync.js', ...(role==='gestor'?['situacao.js']:['minha-rua.js','historico.js'])].map(m=>`<script src="js/${m}"></script>`).join('');
  const css='<style>#elo .serviceChoice .tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:8px}'+
    'html body #elo#elo .serviceChoice .tools>button{width:100%;min-width:0;margin:0;height:auto;padding-inline:8px;line-height:1.25;font-size:min(var(--labelSize),4.2vw)}'+
    // histórico de alagamentos (js/historico.js): azul mais forte com mais eventos no período
    'html #elo svg .histZona{fill:#2f7fb8;stroke:#1f5f8f;stroke-width:.6;pointer-events:none}'+
    'html #elo svg .histZona.n1{fill-opacity:.3}html #elo svg .histZona.n2{fill-opacity:.52}html #elo svg .histZona.n3{fill-opacity:.75}'+
    'html #elo svg .histRegiao{fill:url(#stripes);stroke:#3983ac;stroke-width:.5;opacity:.6;pointer-events:none}'+
    // seletor de período: botão grande (bom de tocar no celular) e lista com o número de registros de cada período
    '#elo .histSel{position:relative;margin:12px 0 10px}'+
    '#elo .histSelRotulo{display:block;font-size:14px;font-weight:650;color:#40294f;margin-bottom:6px}'+
    'html body #elo#elo .histSelBotao{width:100%;display:flex;align-items:center;gap:10px;min-height:52px;padding:12px 14px;margin:0;background:#fff;border:1.5px solid #d2c4dc;border-radius:12px;color:var(--p);font-size:16px;font-weight:650;line-height:1.2;text-align:left;cursor:pointer;box-shadow:0 1px 3px #3212430f;transition:border-color .15s,box-shadow .15s}'+
    'html body #elo#elo .histSelBotao:hover{border-color:#a98bbd}'+
    'html body #elo#elo .histSelBotao[aria-expanded="true"],html body #elo#elo .histSelBotao:focus-visible{border-color:var(--p);box-shadow:0 0 0 3px #5d396e26;outline:none}'+
    '#elo .histSelBotao small{margin-left:auto;font-size:13px;font-weight:500;color:var(--muted);white-space:nowrap}'+
    '#elo .histSelSeta{flex:none;transition:transform .15s}#elo .histSelBotao[aria-expanded="true"] .histSelSeta{transform:rotate(180deg)}'+
    '#elo .histSelLista{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:30;margin:0;padding:6px;list-style:none;background:#fff;border:1px solid #dfdce6;border-radius:14px;box-shadow:0 12px 32px #2b153630;outline:none}'+
    '#elo .histSelLista[hidden]{display:none}'+
    '#elo .histSelLista li{display:flex;align-items:center;gap:10px;min-height:48px;padding:10px 12px;border-radius:10px;font-size:16px;color:#40294f;cursor:pointer}'+
    '#elo .histSelLista li small{margin-left:auto;font-size:13px;color:var(--muted);white-space:nowrap}'+
    '#elo .histSelLista li:hover,#elo .histSelLista li.ativo{background:#f6f0f9}'+
    '#elo .histSelLista li[aria-selected="true"]{background:#efe5f5;color:var(--p);font-weight:650}'+
    '#elo .histSelMarca{flex:none;width:16px;height:16px;display:inline-flex;color:var(--p)}'+
    '#elo .histTexto{margin:6px 0;font-size:14px;line-height:1.45;color:#40294f}'+
    '#elo .histLegenda{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;margin:8px 0}'+
    '#elo .histLegenda span::before{content:"";display:inline-block;width:11px;height:11px;margin-right:6px;vertical-align:-1px;border:1.5px solid #1f5f8f;border-radius:2px;background:#2f7fb8}'+
    '#elo .histLegenda .n1::before{opacity:.35}#elo .histLegenda .n2::before{opacity:.6}'+
    '#elo .histLegenda .reg::before{background:repeating-linear-gradient(45deg,white,white 2px,#327097 3px,#327097 4px);border-color:#3983ac}'+
    '</style>';
  s=once(s,"</div><script>(function(){\n'use strict'","</div>"+css+"<script>window.eloExt={afterRender:[]}</script>"+mods+"<script>(function(){\n'use strict'",'scripts');
  if(role==='morador') s=once(s,"#elo{--tabs:5}","#elo{--tabs:4}",'tabs');
  // aba Alertas sem o mapa pequeno (o mapa fica na aba Mapa)
  s=once(s,"<div class=\"stack master\">\n <section class=\"panel overview\">\n\n ${carto(z,true)}`+ (pointer?`<div class=\"box tightBox\"><p class=\"muted tight\">${positionInfo(z)}</p>${pointer?`<p class=\"tight\">${pointer.lat}, ${pointer.lon}</p>`:''}</div>`:'')+`</section>\n </div>\n ","",'home sem mapa');
  // rua escolhida vale como ponto para as distâncias, sem vencer em 15 minutos
  s=once(s,"const hasPoint=()=>gpsFresh()||!!(pointer?.manual&&Date.now()-pointer.at>=0&&Date.now()-pointer.at<=900000)",
           "const hasPoint=()=>gpsFresh()||!!(pointer?.manual&&(pointer.street||Date.now()-pointer.at>=0&&Date.now()-pointer.at<=900000))",'hasPoint');
  s=once(s,"pointer?.manual?'Ponto no mapa'","pointer?.street?'Minha rua':pointer?.manual?'Ponto no mapa'",'rotulo rua');
  // mapa: histórico de alagamentos desde 2024 (js/historico.js), ligado por padrão, com seletor de período.
  // Os polígonos fixos de geo.flood saem: o módulo pinta os bairros dentro de #eloHistLayer.
  s=once(s,"zoom=1,center=[600,420],hist=false","zoom=1,center=[600,420],hist=true",'camada ligada');
  s=once(s,"${!mini&&hist?geo.flood.map(p=>`<path class=\"flood\" d=\"${p}\"/>`).join(''):''}","${!mini&&hist?'<g id=\"eloHistLayer\"></g>':''}",'camada do mapa');
  s=once(s,"Alagamentos históricos</label>","Histórico de alagamentos</label>",'rotulo camada');
  s=once(s,"<span class=\"historicKey\">Alagamento histórico</span>","",'legenda');
  s=once(s,"<p class=\"tight muted\">Verde · Abrigo com vagas. Roxo · Ponto de apoio. O mapa não informa rotas ou condições de acesso.</p>",
           "<p class=\"tight muted\">Verde · Abrigo com vagas. Roxo · Ponto de apoio. O mapa não informa rotas ou condições de acesso.${hist?' Azul · bairros com alagamento registrado no período escolhido. Toque num bairro para ver quantos registros ele tem.':''}</p>${hist?'<div id=\"eloHist\"></div>':''}",'explica camada');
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
// geo.flood: os polígonos antigos de áreas alagadas saem; o histórico vem de dados/historico_alagamentos.json
{
  const i=idx.indexOf('"flood":['); if(i<0||idx.indexOf('"flood":[',i+1)>=0) throw new Error('geo.flood: esperava 1 ocorrência');
  let k=i+8,d=0; for(;k<idx.length;k++){const c=idx[k]; if(c==='"'){k++; while(idx[k]!=='"'){if(idx[k]==='\\')k++; k++} continue} if(c==='[')d++; else if(c===']'){d--; if(!d)break}}
  idx=idx.slice(0,i)+'"flood":[]'+idx.slice(k+1);
}
fs.mkdirSync(OUT+'/js',{recursive:true});
fs.writeFileSync(OUT+'/index.html',idx); fs.writeFileSync(OUT+'/gestor.html',gestor); fs.writeFileSync(OUT+'/morador.html',morador);
for(const m of ['sync.js','situacao.js','minha-rua.js','historico.js']){const p=OUT+'/js/'+m; if(!fs.existsSync(p)) fs.writeFileSync(p,`// ${m}: módulo do Elo (a preencher). Registra funções em window.eloExt.afterRender.\n`)}
console.log('ok', {index:idx.length, gestor:gestor.length, morador:morador.length});

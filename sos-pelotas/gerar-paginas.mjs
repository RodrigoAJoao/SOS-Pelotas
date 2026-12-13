import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
// gerar-paginas.mjs: monta public/index.html, morador.html e gestor.html a partir do protótipo.
// Uso (em sos-pelotas/): npm run paginas   ou   node gerar-paginas.mjs [protótipo] [pasta de saída]
const SRC=process.argv[2]||fileURLToPath(new URL('./prototipo/prototipo.html',import.meta.url)), OUT=process.argv[3]||fileURLToPath(new URL('./public',import.meta.url));
const lines=fs.readFileSync(SRC,'utf8').split('\n');
const iA=lines.findIndex(l=>l.startsWith('const admin="')), iP=lines.findIndex(l=>l.startsWith('const publicHtml="'));
const lit=l=>JSON.parse(l.slice(l.indexOf('=')+1).replace(/;\s*$/,''));
let gestor=lit(lines[iA]), morador=lit(lines[iP]);
function once(s,from,to,label){const n=s.split(from).length-1; if(n!==1) throw new Error(`troca "${label}": esperava 1 ocorrência, achei ${n}`); return s.replace(from,()=>to)}
function page(html,role){
  let s=html;
  // 1) abas: gestor troca "Sinais" por "Situação"; morador esconde a aba 2 (índices preservados)
  s=once(s,"const titles= isManager?['Sinais','Alertas','Apoio']:['Alertas','Mapa','Situação','Contatos','Apoio'],navLabels=titles",
           "const titles= isManager?['Alertas','Histórico','Mapa','Análise']:['Alertas','Mapa','Situação','Contatos','Abrigo'],navLabels=titles,hiddenTabs=isManager?[]:[2]",'titles');
  s=once(s,"const navIcons=isManager?['map','warn','home']","const navIcons=isManager?['warn','list','map','water']",'navIcons');
  s=once(s,"$('nav').innerHTML=titles.map((t,i)=>btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')).join('')",
           "$('nav').innerHTML=titles.map((t,i)=>hiddenTabs.includes(i)?'':btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')).join('')",'nav');
  // 2) conteúdo: página 0 do gestor vira o painel de situação; morador ganha o espaço "Sua rua" na página 0
  s=once(s,"$('content').innerHTML=(isManager?'':locationBar())+(isManager?[monitor,bulletinPage,managerHouses]:[home,mapScreen,report,contacts,shelterPage])[page]()",
           "$('content').dataset.page=page;$('content').innerHTML=(isManager?'':locationBar())+(isManager?[bulletinPage,alertHistoryPage,mapaGestorPage,analisePage]:[home,mapScreen,report,contacts,shelterPage])[page]()",'content');
  // 3) gancho depois de cada render + API mínima para os módulos
  s=once(s," if(scroll)window.scrollTo(0,0)\n}\nfunction go(n){",
           " if(scroll)window.scrollTo(0,0)\n eloHooks()\n}\nfunction histPage(){return mapScreen().replace(heading('Mapa de','Pelotas','Selecione um local para consultar os serviços.',offlineText()),heading('Histórico','de alagamentos','Bairros com alagamento registrado desde 2024'))}\nfunction situacaoPage(){return heading('Info','do painel','Chamados por ano e leituras ao vivo')+'<div id=\"eloSituacao\" class=\"stack\"></div>'}\nfunction chamadosPage(){return heading('Mapa','dos chamados','Pedidos de ajuda abertos, por bairro e prioridade')+'<div id=\"eloChamados\"></div>'}\nfunction chatPage(){return heading('Chatbot','do painel','Assistente em preparação')+'<div id=\"eloChat\"></div>'}\nfunction eloHooks(){const st={page,isManager,area,pointer,focus};for(const f of (window.eloExt&&window.eloExt.afterRender)||[]){try{f(st)}catch(e){console.error('elo módulo:',e)}}}\nfunction go(n){",'hook');
  s=once(s,"frameZone();render();before=signature()\n",
           "window.eloApp={isManager,geo,keys:{pubKey,houseKey},state:()=>({page,area,pointer,focus}),refresh:()=>{before='';refresh()},go,ic,setLoc:(c,p)=>setLoc(c,p)}\nframeZone();render();before=signature()\n",'api');
  // 4) módulos carregados antes do script principal
  // config.js primeiro: diz ao sync.js onde está o servidor (vazio = o mesmo do site; no APK, o hospedado)
  const mods=['config.js','sync.js','ligacoes.js','locais-fora.js','mapa-gestos.js','mapa-base.js','rua-local.js','seletor.js','rotas.js',...(role==='gestor'?['historico.js','vendaval.js','risco.js','situacao.js','impacto.js','acompanhamento.js','caso2024.js']:['historico.js','vendaval.js','risco.js','impacto.js','guia.js'])].map(m=>`<script src="js/${m}"></script>`).join('');
  const css='<style>#elo .viewTools[hidden]{display:none!important}#elo .serviceChoice .tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:8px}'+
    'html body #elo#elo .serviceChoice .tools>button{width:100%;min-width:0;margin:0;height:auto;padding-inline:8px;line-height:1.25;font-size:min(var(--labelSize),4.2vw)}'+
    'html body #elo#elo section[aria-label="Telefones de emergência"] .numbers{margin-top:0}'+
    'html body #elo#elo section[aria-label="Telefones de emergência"] .numbers>a:first-child{padding-top:0}'+
    'html body #elo#elo .legend :is(.kindKey,.poiKey)::before{background:var(--k)!important;border-color:var(--k)!important}'+
    'html body #elo#elo .legend .kindKey::before{border-radius:50%}'+
    'html body #elo#elo .poiGroup{border-top:1px solid var(--line)}'+
    'html body #elo#elo .poiGroup>summary{display:flex;align-items:center;gap:8px;min-height:48px;cursor:pointer;font-weight:600}'+
    'html body #elo#elo .poiGroup>summary small{margin-left:auto;color:var(--muted);font-weight:400}'+
    'html body #elo#elo .poiDot{width:12px;height:12px;border-radius:3px;display:inline-block}'+
    'html body #elo#elo .waBtn{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:14px;margin-bottom:6px;border-radius:10px;background:#16723f;color:#fff;text-decoration:none;font-weight:600}'+
    'html body #elo#elo .waBtn .waNum{display:inline-flex;align-items:center;gap:8px;font-size:1.15em;font-weight:700}'+
    'html body #elo#elo .waBtn .waIco{flex:none}'+
    'html body #elo#elo .waBtn b{background:#fff;color:#16723f;border-radius:999px;padding:8px 16px;white-space:nowrap}'+
    // histórico de alagamentos (js/historico.js): azul mais forte com mais eventos no período
    'html #elo svg .histZona{fill:#2f7fb8;stroke:#1f5f8f;stroke-width:.6;pointer-events:none}'+
    'html #elo svg .histZona.n1{fill-opacity:.3}html #elo svg .histZona.n2{fill-opacity:.52}html #elo svg .histZona.n3{fill-opacity:.75}'+
    'html #elo svg .histRegiao{fill:url(#stripes);stroke:#3983ac;stroke-width:.5;opacity:.6;pointer-events:none}'+
    // seletor de período: botão grande (bom de tocar no celular) e lista com o número de registros de cada período
    '#elo .histSel{position:relative;margin:12px 0 10px}'+
    '#elo .histSelRotulo{display:block;font-size:14px;font-weight:650;color:#40294f;margin-bottom:6px}'+
    'html body #elo#elo .histSelBotao{width:100%;display:flex;align-items:center;gap:10px;min-height:52px;padding:12px 14px;margin:0;background:#fff;border:1.5px solid #d2c4dc;border-radius:12px;color:var(--p);font-size:16px;font-weight:650;line-height:1.2;text-align:left;cursor:pointer;box-shadow:0 1px 3px #3212430f;transition:border-color .15s,box-shadow .15s}'+
    'html body #elo#elo .histSelBotao:hover{border-color:#a98bbd}'+
    'html body #elo#elo .histSelBotao[aria-expanded="true"],html body #elo#elo .histSelBotao:focus-visible{border-color:var(--p);box-shadow:0 0 0 3px #5d396e26}'+
    '#elo .histSelBotao small{margin-left:auto;font-size:13px;font-weight:500;color:var(--muted);white-space:nowrap}'+
    '#elo .histSelSeta{flex:none;transition:transform .15s}#elo .histSelBotao[aria-expanded="true"] .histSelSeta{transform:rotate(180deg)}'+
    '#elo .histSelLista{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:30;margin:0;padding:6px;list-style:none;background:#fff;border:1px solid #dfdce6;border-radius:14px;box-shadow:0 12px 32px #2b153630;outline:none}'+
    '#elo .histSelLista[hidden]{display:none}'+
    '#elo .histSelLista li{display:flex;align-items:center;gap:10px;min-height:48px;padding:10px 12px;border-radius:10px;font-size:16px;color:#40294f;cursor:pointer}'+
    '#elo .histSelLista li small{margin-left:auto;font-size:13px;color:var(--muted);white-space:nowrap}'+
    '#elo .histSelLista li:hover,#elo .histSelLista li.ativo{background:#f6f0f9}'+
    '#elo .histSelLista li[aria-selected="true"]{background:#efe5f5;color:var(--p);font-weight:650}'+
    '#elo .histSelLista:focus li.ativo{box-shadow:inset 0 0 0 2px var(--p)}'+
    '#elo .histSelMarca{flex:none;width:16px;height:16px;display:inline-flex;color:var(--p)}'+
    '#elo .histTexto{margin:6px 0;font-size:14px;line-height:1.45;color:#40294f}'+
    '#elo .histLegenda{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;margin:8px 0}'+
    '#elo .histLegenda span::before{content:"";display:inline-block;width:11px;height:11px;margin-right:6px;vertical-align:-1px;border:1.5px solid #1f5f8f;border-radius:2px;background:#2f7fb8}'+
    '#elo .histLegenda .n1::before{opacity:.35}#elo .histLegenda .n2::before{opacity:.6}'+
    '#elo .histLegenda .reg::before{background:repeating-linear-gradient(45deg,white,white 2px,#327097 3px,#327097 4px);border-color:#3983ac}'+
    '</style>';
  s=once(s,"</div><script>(function(){\n'use strict'","</div>"+css+"<script>window.eloExt={afterRender:[]}</script>"+mods+"<script>(function(){\n'use strict'",'scripts');
  if(role==='morador') s=once(s,"#elo{--tabs:5}","#elo{--tabs:4}",'tabs');
  // gestor: a aba Situação é a de alertas; 4 abas; ícone do chat
  s=once(s,"heading('Alertas','da área','Horário de Pelotas · Boletins deste navegador')","heading('Alertas','para a população','Horário de Pelotas · Crie, atualize e envie alertas ao cidadão')",'titulo alertas');
  s=once(s," water:'M2 7q3-3 6 0t6 0t7 0M2 12q3-3 6 0t6 0t7 0M2 17q3-3 6 0t6 0t7 0'\n}"," water:'M2 7q3-3 6 0t6 0t7 0M2 12q3-3 6 0t6 0t7 0M2 17q3-3 6 0t6 0t7 0',chat:'M4 5h16v11H9l-5 4z M8 9h8 M8 12h5'\n}",'icone chat');
  if(role==='gestor') s=once(s,"#elo{--tabs:3}","#elo{--tabs:4}",'tabs gestor');
  // orientação: "Ficou ilhado? Acione os Bombeiros." é uma frase só (não quebra depois de "?")
  s=once(s,"split(/(?<=[.!?])\\s+(?=[A-ZÁÀÉÊÍÓÔÚÇ])|\\n+/)","split(/(?<=[.!])\\s+(?=[A-ZÁÀÉÊÍÓÔÚÇ])|\\n+/)",'frases');
  // escolas e pontos de saúde: saem do Mapa e vão para a aba Abrigo (o mapa mantém a camada)
  s=once(s,"<label class=\"check\"><input type=\"checkbox\" id=\"poiLayer\" ${poi?'checked':''}>Escolas e saúde</label>","<label class=\"check\"><input type=\"checkbox\" id=\"poiLayer\" ${poi?'checked':''}>Escolas e pontos de saúde</label>",'rotulo poi');
  { const a=s.indexOf('</section>\n <aside class="stack">'), b=s.indexOf('</div></section></aside></div>`',a);
    if(a<0||b<0||s.indexOf('</section>\n <aside class="stack">',a+1)>=0) throw new Error('lista de escolas no mapa: esperava 1 ocorrência');
    s=s.slice(0,a)+'</section></div>`'+s.slice(b+'</div></section></aside></div>`'.length); }
  s=once(s,"function shelterPage(){","function placesSection(){\n const z=zone(area),list=points.filter(p=>!z||p.code===area).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))\n return `<section class=\"panel box\"><div class=\"line\"><h2>Escolas e pontos de saúde</h2><small>${list.length} ${list.length===1?'local':'locais'}</small></div><p class=\"muted tight\">Locais de referência, sem confirmação de atendimento ou acolhimento. Toque para ver no mapa.</p>\n <div class=\"places\">${list.map(p=>`<button class=\"building\" data-do=\"site:${p.id}\"><span><strong>${e(p.name)}</strong><small>${p.kind}${z?'':' · '+e(locName(zone(p.code)))}</small></span>${ic('right',16)}</button>`).join('')||'<p>Nenhum local cadastrado na seleção.</p>'}</div></section>`\n}\nfunction shelterPage(){",'placesSection');
  s=once(s,"${list.map(r=>houseRow(r)).join('')}</div></div>`","${list.map(r=>houseRow(r)).join('')}</div>${isManager?'':placesSection()}</div>`",'abrigo com escolas');
  s=once(s,"case 'site':{const pt=points[+b];poi=true;","case 'site':{const pt=points[+b];if(!isManager&&page!==1)go(1);poi=true;",'site vai ao mapa');
  s=once(s,"render();$('land').scrollIntoView({block:'nearest'});return}","render();$('land')?.scrollIntoView({block:'nearest'});return}",'site scroll');
  // marcador e tipos de local da aba Abrigo
  s=once(s,"<rect x=\"-5\" y=\"-5\" width=\"10\" height=\"10\" rx=\"2\" stroke=\"#fff\" stroke-width=\"1.5\" fill=\"${p.id===picked?'#182034':p.kind.startsWith('Escola')?'#694879':'#087365'}\"/>","<rect x=\"-5\" y=\"-5\" width=\"10\" height=\"10\" rx=\"2\" stroke=\"#fff\" stroke-width=\"1.5\" fill=\"${p.kind.startsWith('Escola')?'#694879':'#087365'}\"/>",'marcador escolhido');
  s=once(s,"<section class=\"panel box stack serviceChoice\"><div class=\"tools\">${button('Abrigos com vagas','kindPlace:0',!supportOnly?'primary':'second')}${button('Pontos de apoio','kindPlace:1',supportOnly?'primary':'second')}</div>\n <label>","<section class=\"panel box stack serviceChoice\">\n <label>",'sem selecao abrigo');
  s=once(s,"const list=ranked(supportOnly?'points':'beds').filter(","const list=ranked('all').filter(",'lista unica');
  s=once(s,"function supportControls(){","const placeKinds={bed:'Abrigo com pernoite',point:'Ponto de apoio · sem pernoite',fuel:'Posto de combustível',dc:'Ponto da Defesa Civil'}\nconst kindOf=r=>placeKinds[r.type]?r.type:r.support?'point':'bed'\nfunction supportControls(){",'tipos');
  s=once(s,"<strong>${r.support?\"Ponto de apoio · sem pernoite\":\"Abrigo com pernoite\"}</strong>","<strong>${placeKinds[kindOf(r)]}</strong>",'rotulo tipo');
  s=once(s,"<label>Tipo de local<select id=\"placeType\"><option value=\"bed\">Abrigo com pernoite</option><option value=\"point\" ${r.support?'selected':''}>Ponto de apoio · sem pernoite</option></select></label>","<label>Tipo de local<select id=\"placeType\">${Object.keys(placeKinds).map(k=>`<option value=\"${k}\" ${kindOf(r)===k?'selected':''}>${placeKinds[k]}</option>`).join('')}</select></label>",'form tipo');
  s=once(s,"r.support=$('placeType').value==='point';r.blocked","r.type=placeKinds[$('placeType').value]?$('placeType').value:'bed';r.support=r.type!=='bed';r.blocked",'salvar tipo');
  s=once(s,"if(r.support){r.beds=0;r.used=0;if(!r.services.length&&!r.food&&!r.water)","if(r.support){r.beds=0;r.used=0;if(r.type==='point'&&!r.services.length&&!r.food&&!r.water)",'validar tipo');
  s=once(s,"const point=$('placeType').value==='point'","const point=$('placeType').value!=='bed'",'form campos');
  s=once(s,"$('houseSave').textContent=point?'Salvar ponto':'Salvar abrigo'","$('houseSave').textContent=point?'Salvar local':'Salvar abrigo'",'botao salvar');
  // aba Alertas sem o mapa pequeno (o mapa fica na aba Mapa)
  s=once(s,"<div class=\"stack master\">\n <section class=\"panel overview\">\n\n ${carto(z,true)}`+ (pointer?`<div class=\"box tightBox\"><p class=\"muted tight\">${positionInfo(z)}</p>${pointer?`<p class=\"tight\">${pointer.lat}, ${pointer.lon}</p>`:''}</div>`:'')+`</section>\n </div>\n ","",'home sem mapa');
  // rua escolhida vale como ponto para as distâncias, sem vencer em 15 minutos
  s=once(s,"const hasPoint=()=>gpsFresh()||!!(pointer?.manual&&Date.now()-pointer.at>=0&&Date.now()-pointer.at<=900000)",
           "const hasPoint=()=>gpsFresh()||!!(pointer?.manual&&(pointer.street||Date.now()-pointer.at>=0&&Date.now()-pointer.at<=900000))",'hasPoint');
  s=once(s,"pointer?.manual?'Ponto no mapa'","pointer?.street?'Minha rua':pointer?.manual?'Ponto no mapa'",'rotulo rua');
  // mapa: histórico de alagamentos desde 2024 (js/historico.js, do Diogo), ligado por padrão, com seletor de período.
  // Os polígonos fixos de geo.flood saem: o módulo pinta os bairros dentro de #eloHistLayer.
  s=once(s,"zoom=1,center=[600,420],hist=false",role==="gestor"?"zoom=1,center=[600,420],hist=true":"zoom=1,center=[600,420],hist=false",'camada ligada');
  s=once(s,"${!mini&&hist?geo.flood.map(p=>`<path class=\"flood\" d=\"${p}\"/>`).join(''):''}","${!mini&&hist?'<g id=\"eloHistLayer\"></g>'+(window.eloRisco?'<g id=\"eloRiscoBordas\">'+positions.map(p=>{const c=window.eloRisco.borda(p.code);return c?`<path d=\"${p.shape}\" class=\"${c}\"/>`:''}).join('')+'</g>':''):''}",'camada do mapa');
  s=once(s,"Alagamentos históricos</label>","Histórico de alagamentos</label>",'rotulo camada');
  s=once(s,"<span class=\"historicKey\">Alagamento histórico</span>","<span class=\"historicKey\">Histórico de alagamento</span>",'legenda');
  s=once(s,"<p class=\"tight muted\">Verde · Abrigo com vagas. Roxo · Ponto de apoio. O mapa não informa rotas ou condições de acesso.</p>",
           "<p class=\"tight muted\">Lilás · área selecionada. Rosa · aviso. Laranja · alerta severo. Vermelho · alerta extremo.${hist?' Azul · histórico de alagamento.':''} Verde · abrigo com vagas. Roxo · ponto de apoio.${poi?' Quadrado roxo · escola. Quadrado verde · saúde.':''}</p>",'cores');
  // aba Abrigo sem vagas, locais do OpenStreetMap, legenda por tipo e WhatsApp no topo
  s=once(s,"${supportControls()}<div class=\"stack\">","<div class=\"stack\">","sem filtro abrigo");
  s=once(s,"const list=ranked('all').filter(r=>!need||offered(r).includes(need)),ok=hasPoint()","const list=ranked('all'),ok=hasPoint()","lista sem filtro");
  s=once(s,"mode==='all'?available(r)||(r.support&&published(r))","mode==='all'?published(r)","todos publicados");
  s=once(s,"${capacity(r)} ${r.services?.length?`<p class=\"serviceText\">${r.services.map(e).join(\" · \")}</p>`:\"\"}","","sem vagas e itens");
  s=once(s,":!r.support&&!free(r)?'Lotado':'Aberto'",":'Aberto'","sem lotado");
  s=once(s,"badge(published(r)&&(r.support||free(r)>0)?2:3,status)","badge(published(r)?2:3,status)","badge");
  s=once(s,"const placeKinds={bed:'Abrigo com pernoite',point:'Ponto de apoio · sem pernoite',fuel:'Posto de combustível',dc:'Ponto da Defesa Civil'}","const placeKinds={bed:'Abrigo com pernoite',point:'Ponto de apoio · sem pernoite',fuel:'Posto de combustível',church:'Igreja',market:'Mercado',dc:'Ponto da Defesa Civil'}\nconst placeColor={bed:'#056a59',point:'#563a94',fuel:'#b4470b',church:'#2f5f9e',market:'#0b6f7d',dc:'#7a2e8e'}","tipos e cores");
  s=once(s,"<title>${e(r.name)} · ${r.support?'Ponto de apoio':free(r)+' vagas'}</title>${pinGraphic(r.x,r.y,1.3/scale,r.support?'#563a94':'#056a59',true)","<title>${e(r.name)} · ${placeKinds[kindOf(r)]}</title>${pinGraphic(r.x,r.y,1.3/scale,placeColor[kindOf(r)],true)","pino por tipo");
  s=once(s," <div class=\"fields\">${field('Camas totais','beds',r.beds)}${field('Camas ocupadas','used',r.used??0)}${field('Refeições disponíveis','food',r.food)}${field('Água potável (L)','water',r.water)}</div>\n <div id=\"balance\" class=\"advice\" role=\"status\">Informe a capacidade e a ocupação.</div>\n","","form sem vagas");
  s=once(s,"Acesso adaptado</label> ${serviceFields(r)}","Acesso adaptado</label>\n <label class=\"check\"><input type=\"checkbox\" id=\"blocked\" ${r.blocked?'checked':''}>Acesso bloqueado · retirar das opções</label>","form sem servicos");
  s=once(s,"beds:+$('beds').value,used:+$('used').value,food:+$('food').value,water:+$('water').value,","beds:0,used:0,food:0,water:0,","salvar sem vagas");
  s=once(s," r.services=[...root.querySelectorAll('[name=services]:checked')].map(t=>services[+t.value])\n if(r.support){r.beds=0;r.used=0;if(r.type==='point'&&!r.services.length&&!r.food&&!r.water)return message('Indique ao menos um serviço, água ou refeições para este ponto.')}\n"," r.services=[]\n","salvar sem servicos");
  s=once(s,"\n const n=$('beds').valueAsNumber-$('used').valueAsNumber\n $('balance').textContent=Number.isNaN(n)?'Informe a capacidade e a ocupação.':n<0?'Ocupação acima do total de camas.':n+' camas livres'\n","\n","sem saldo de camas");
  s=once(s," for(const name of ['beds','used']){\n  $(name).closest('label').hidden=point;$(name).disabled=point\n }\n $('balance').hidden=point\n","","tipo sem camas");
  s=once(s,"function placesSection(){\n const z=zone(area),list=points.filter(p=>!z||p.code===area).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))\n return `<section class=\"panel box\"><div class=\"line\"><h2>Escolas e pontos de saúde</h2><small>${list.length} ${list.length===1?'local':'locais'}</small></div><p class=\"muted tight\">Locais de referência, sem confirmação de atendimento ou acolhimento. Toque para ver no mapa.</p>\n <div class=\"places\">${list.map(p=>`<button class=\"building\" data-do=\"site:${p.id}\"><span><strong>${e(p.name)}</strong><small>${p.kind}${z?'':' · '+e(locName(zone(p.code)))}</small></span>${ic('right',16)}</button>`).join('')||'<p>Nenhum local cadastrado na seleção.</p>'}</div></section>`\n}","const poiGroups=[['Postos de combustível',k=>k==='Posto de combustível'],['Igrejas',k=>k==='Igreja'],['Mercados',k=>k==='Mercado'],['Escolas',k=>k.startsWith('Escola')],['Saúde',k=>!k.startsWith('Escola')&&!['Posto de combustível','Igreja','Mercado'].includes(k)]]\nconst poiLook=k=>k==='Posto de combustível'?['#b4470b','P']:k==='Igreja'?['#2f5f9e','I']:k==='Mercado'?['#0b6f7d','M']:k.startsWith('Escola')?['#694879','']:['#087365','+']\nfunction placesSection(){\n const z=zone(area),list=points.filter(p=>!z||p.code===area).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))\n return `<section class=\"panel box stack\"><div class=\"line\"><h2>Outros locais de referência</h2><small>${list.length} ${list.length===1?'local':'locais'}</small></div><p class=\"muted tight\">Postos, igrejas, mercados, escolas e saúde${z?' nesta área':''}. Sem confirmação de atendimento ou acolhimento. Toque para ver no mapa.</p>\n ${poiGroups.map(([t,f])=>{const g=list.filter(p=>f(p.kind));return g.length?`<details class=\"poiGroup\"${z?' open':''}><summary><span class=\"poiDot\" style=\"background:${poiLook(g[0].kind)[0]}\"></span>${t}<small>${g.length}</small></summary><div class=\"places\">${g.map(p=>`<button class=\"building\" data-do=\"site:${p.id}\"><span><strong>${e(p.name)}</strong><small>${p.kind}${z?'':' · '+e(locName(zone(p.code)))}</small></span>${ic('right',16)}</button>`).join('')}</div></details>`:''}).join('')||'<p>Nenhum local cadastrado na seleção.</p>'}\n <small class=\"muted\">Postos, igrejas e mercados: © colaboradores do OpenStreetMap (ODbL).</small></section>`\n}","locais agrupados");
  s=once(s,"fill=\"${p.kind.startsWith('Escola')?'#694879':'#087365'}\"/>${p.kind.startsWith('Escola')?'':'<path stroke=\"white\" stroke-width=\"1.5\" d=\"M-3 0H3M0 -3V3\"/>'}","fill=\"${poiLook(p.kind)[0]}\"/>${poiLook(p.kind)[1]==='+'?'<path stroke=\"white\" stroke-width=\"1.5\" d=\"M-3 0H3M0 -3V3\"/>':poiLook(p.kind)[1]?`<text x=\"0\" y=\"0.4\" fill=\"#fff\" font-size=\"7.5\" font-weight=\"700\" text-anchor=\"middle\" dominant-baseline=\"middle\" style=\"pointer-events:none\">${poiLook(p.kind)[1]}</text>`:''}","marcador por tipo");
  s=once(s,">Escolas e pontos de saúde</label>",">Escolas, saúde e outros locais</label>","rotulo poi 2");
  s=once(s,"${hist?'<span class=\"historicKey\">Histórico de alagamento</span>':''}</div><p class=\"tight muted\">Lilás · área selecionada. Rosa · aviso. Laranja · alerta severo. Vermelho · alerta extremo.${hist?' Azul · histórico de alagamento.':''} Verde · abrigo com vagas. Roxo · ponto de apoio.${poi?' Quadrado roxo · escola. Quadrado verde · saúde.':''}</p></div>","${[...new Set(ranked('all').filter(r=>!z||z.code===r.code).map(kindOf))].map(k=>`<span class=\"kindKey\" style=\"--k:${placeColor[k]}\">${placeKinds[k].split(' · ')[0]}</span>`).join('')}${poi?poiGroups.filter(([t,f])=>points.some(p=>f(p.kind)&&(!z||p.code===z.code))).map(([t,f])=>`<span class=\"poiKey\" style=\"--k:${poiLook(points.find(p=>f(p.kind)).kind)[0]}\">${t}</span>`).join(''):''}</div>${hist?'<div id=\"eloHist\"></div>':''}</div>","legenda sem descricao");
  s=once(s,"const emergency=()=>`<section class=\"panel box\" aria-label=\"Telefones de emergência\">${hotline()}<a class=\"dc\" href=\"tel:+5553997007575\">Defesa Civil de Pelotas <strong>(53) 99700-7575</strong></a></section>`","const emergency=()=>`<section class=\"panel box\" aria-label=\"Telefones de emergência\"><a class=\"waBtn\" href=\"https://wa.me/5553997007575\" target=\"_blank\" rel=\"noopener noreferrer\" aria-label=\"WhatsApp da Defesa Civil de Pelotas, (53) 99700-7575: preciso de atendimento\"><span class=\"waTit\">WhatsApp da Defesa Civil de Pelotas</span><span class=\"waNum\"><svg class=\"waIco\" viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 1.8a8.2 8.2 0 1 1-4.2 15.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 0 1 12 3.8z\"/><path fill=\"currentColor\" d=\"M9.1 7.3c-.2-.5-.4-.5-.6-.5h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.9 4.5 4 2.2.9 2.7.7 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3l-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.3 0-.4.1-.5l.4-.4.3-.4c.1-.2 0-.3 0-.5l-.8-1.9z\"/></svg>(53) 99700-7575</span><b>Preciso de atendimento</b></a>${hotline()}</section>`","whatsapp topo");
  s=once(s,"scale(${(p.id===picked?1.45:1)/s})","scale(${1/s})","poi escolhido igual");
  // sem tema escuro: tira o botão do sol/lua
  s=once(s,"<button type=\"button\" id=\"theme\" aria-pressed=\"false\" aria-label=\"Tema escuro\" title=\"Ativar tema escuro\"><svg class=\"sun\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><path d=\"M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5\"/></svg><svg class=\"moon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z\"/></svg></button>","","sem botao tema");
  // sem a descrição dos avisos do navegador (o status só aparece depois de ligar ou desligar)
  s=once(s,"<small id=\"notifyStatus\" role=\"status\">${bridge.wantsNotify()?'Avisos do navegador ativos com a página em segundo plano.':'Em navegadores compatíveis, mantenha a página aberta para receber avisos em segundo plano.'} O HTML não recebe alertas oficiais automaticamente.</small>","<small id=\"notifyStatus\" role=\"status\"></small>","sem descricao avisos");
  // zoom com dois dedos (pinça) no mapa, mantendo o ponto entre os dedos parado; Ctrl+roda/pinça do touchpad também
  s=once(s," land.onpointerdown=v=>{drag=[v.clientX,v.clientY,...center];moved=false}\n land.onpointermove=v=>{\n  if(!drag||zoom===1)return\n  const dx=v.clientX-drag[0],dy=v.clientY-drag[1]\n  if(Math.hypot(dx,dy)<5)return\n  moved=true;land.setPointerCapture(v.pointerId)\n  const r=land.getBoundingClientRect(),s=Math.min(r.width/1300,r.height/960)*zoom\n  center=[Math.max(0,Math.min(1200,drag[2]-dx/s)),Math.max(0,Math.min(840,drag[3]-dy/s))];draw()\n }\n land.onpointerup=land.onpointercancel=()=>{drag=null}\n"," const touches=new Map();let pinch=null\n const pinchStart=()=>{\n  const [a,b]=[...touches.values()],r=land.getBoundingClientRect(),s=Math.min(r.width/1300,r.height/960)*zoom\n  const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2\n  pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1])||1,z:zoom,px:center[0]+(mx-r.left-r.width/2)/s,py:center[1]+(my-r.top-r.height/2)/s}\n  drag=null;moved=true\n }\n land.onpointerdown=v=>{\n  touches.set(v.pointerId,[v.clientX,v.clientY])\n  if(touches.size===2){try{land.setPointerCapture(v.pointerId)}catch{}pinchStart();return}\n  drag=[v.clientX,v.clientY,...center];moved=false\n }\n land.onpointermove=v=>{\n  if(touches.has(v.pointerId))touches.set(v.pointerId,[v.clientX,v.clientY])\n  if(pinch&&touches.size>=2){\n   v.preventDefault()\n   const [a,b]=[...touches.values()],r=land.getBoundingClientRect()\n   zoom=Math.max(1,Math.min(28,pinch.z*Math.hypot(a[0]-b[0],a[1]-b[1])/pinch.d))\n   const s=Math.min(r.width/1300,r.height/960)*zoom,mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2\n   center=zoom===1?[600,420]:[Math.max(0,Math.min(1200,pinch.px-(mx-r.left-r.width/2)/s)),Math.max(0,Math.min(840,pinch.py-(my-r.top-r.height/2)/s))]\n   draw();return\n  }\n  if(!drag||zoom===1)return\n  const dx=v.clientX-drag[0],dy=v.clientY-drag[1]\n  if(Math.hypot(dx,dy)<5)return\n  moved=true;land.setPointerCapture(v.pointerId)\n  const r=land.getBoundingClientRect(),s=Math.min(r.width/1300,r.height/960)*zoom\n  center=[Math.max(0,Math.min(1200,drag[2]-dx/s)),Math.max(0,Math.min(840,drag[3]-dy/s))];draw()\n }\n land.onpointerup=land.onpointercancel=v=>{\n  touches.delete(v.pointerId)\n  if(pinch){if(touches.size<2)pinch=null;if(touches.size===1){const [q]=[...touches.values()];drag=[q[0],q[1],...center]}else drag=null;return}\n  drag=null\n }\n land.addEventListener('wheel',v=>{if(!v.ctrlKey)return;v.preventDefault();scale(v.deltaY<0?1.15:1/1.15)},{passive:false})\n","zoom com toque");
  // textos do gestor: os dados vão para o servidor e chegam a todos os cidadãos
  if(role==="gestor") s=once(s,"Salvar alerta local","Publicar alerta","botao publicar alerta");
  if(role==="gestor") s=once(s,"Os dados serão exibidos no perfil Cidadão deste navegador. Não há reserva automática.","Os dados são publicados para todos os cidadãos. Não há reserva automática.","nota do cadastro");
  if(role==="gestor") s=once(s,"message(ok?'Cadastro atualizado neste navegador.':","message(ok?'Local publicado.':","msg cadastro");
  if(role==="gestor") s=once(s,"message('Boletins locais atualizados.','ok')","message('Alertas publicados.','ok')","msg alertas");
  // gravidade com os nomes do gestor; nível do canal dentro do alerta; aba Histórico no gestor
  {const n=s.split("['Aviso','Alerta moderado','Alerta severo','Alerta extremo']").length-1;if(n!==2)throw new Error("troca nomes gravidade: esperava 2, achei "+n);s=s.split("['Aviso','Alerta moderado','Alerta severo','Alerta extremo']").join("['Gravidade não informada','Gravidade moderada','Gravidade severa','Gravidade extrema']")}
  s=once(s,"[last(b).severity]||'Aviso'","[last(b).severity]||'Gravidade não informada'","gravidade padrao");
  s=once(s,"<span>Aviso</span><span class=\"severeKey\">Severo</span><span class=\"extremeKey\">Extremo</span>","<span>Moderada</span><span class=\"severeKey\">Severa</span><span class=\"extremeKey\">Extrema</span>","legenda gravidade");
  s=once(s,"title:'Severo · Vendaval'","title:'Severa · Vendaval'","modelo vendaval");
  s=once(s,"title:'Extremo · Inundação'","title:'Extrema · Inundação'","modelo inundacao");
  s=once(s,"<label>Gravidade informada<select id=\"severity\">${options(severities,b?last(b).severity||0:0)}</select></label>","<label>Gravidade informada<select id=\"severity\">${options(severities,b?last(b).severity||0:0)}</select></label><label>Nível previsto do canal (m) · opcional<input id=\"alertLevel\" type=\"number\" inputmode=\"decimal\" min=\"0\" max=\"6\" step=\"0.01\" placeholder=\"Ex.: 2,5\" value=\"${b&&last(b).level_m!=null?last(b).level_m:''}\"></label>","campo nivel");
  s=once(s,"if(!source||!action||!(localMs(until)>Date.now()))return warn('Confira fonte, orientação e validade futura do boletim.')","if(!source||!action||!(localMs(until)>Date.now()))return warn('Confira fonte, orientação e validade futura do boletim.')\n const lvRaw=($('alertLevel')?.value||'').trim().replace(',','.'),level_m=lvRaw===''?null:Math.round(+lvRaw*100)/100\n if(lvRaw!==''&&!(level_m>=0&&level_m<=6))return warn('Informe o nível do canal entre 0 e 6 m, ou deixe em branco.')","valida nivel");
  s=once(s,"versions.push({code,source,until,action,severity:+$('severity').value,time:stamp()})","versions.push({code,source,until,action,severity:+$('severity').value,level_m,time:stamp()})","grava nivel");
  s=once(s,"<p>${e(whereName(b.code))} · Até ${fmt(validTime(b.until))}</p>","<p>${e(whereName(b.code))} · Até ${fmt(validTime(b.until))}${q.level_m!=null?' · Nível previsto do canal: '+String(q.level_m).replace('.',',')+' m':''}</p>","nivel no cartao");
  s=once(s,"<p>${e(whereName(b.code))} · Pelotas</p>","<p>${e(whereName(b.code))} · Pelotas</p>${q.level_m!=null?`<p><strong>Nível previsto do canal: ${String(q.level_m).replace('.',',')} m</strong></p>`:''}","nivel no detalhe");
  s=once(s,"case 'place':page=isManager?0:1;","case 'place':page=isManager?(page>=2?page:0):1;","place gestor");
  // análise de impacto do alerta (IA): gestor gera e aprova, cidadão vê dentro do alerta
  if(role==="gestor") s=once(s,"const list=shown.map(v=>`<div class=\"bullet\"><div class=\"line\">","const list=shown.map(v=>`<div class=\"bullet\" data-alerta=\"${v.id}\"><div class=\"line\">","bullet id");
  // alertas publicados com o mesmo cartão do app do cidadão (só no gestor): cor e ícone da gravidade, "Gravidade X · Tipo · Área" no título
  if(role==="gestor") s=once(s,"<div class=\"bullet\" data-alerta=\"${v.id}\"><div class=\"line\"><b>${hazards[v.kind]} · ${whereName(v.code)}${last(v).severity?\" · Gravidade \"+severities[last(v).severity].toLowerCase():\"\"}</b>","<div class=\"bullet brief${last(v).severity?' level'+last(v).severity:''}\" data-alerta=\"${v.id}\"><div class=\"line\"><b class=\"bulletTitulo\">${ic('warn',18)}Gravidade ${(severities[last(v).severity]||severities[0]).toLowerCase()} · ${hazards[v.kind]} · ${whereName(v.code)}</b>",'alerta publicado no tema do cidadao');
  if(role==="gestor") s=once(s,"${v.versions.length>1?`<details><summary>Versões anteriores","${live(v)&&!board?`<div class=\"eloImpacto\" data-alerta=\"${v.id}\"></div>`:''}${v.versions.length>1?`<details><summary>Versões anteriores","impacto no cartao");
  if(role==="gestor") s=once(s,"if(!['Actual'].includes(txt(node,'status'))","if(!['Actual','Exercise'].includes(txt(node,'status'))","cap exercise");
  if(role==="gestor") s=once(s,"imported.push({event,stamp,kind,severity,desc,action,ref})","const exercicio=txt(node,'status')==='Exercise',lv=elements(info,'parameter').find(p=>/n[ií]vel|level/i.test(txt(p,'valueName'))),level_m=lv&&isFinite(parseFloat(txt(lv,'value').replace(',','.')))?Math.round(parseFloat(txt(lv,'value').replace(',','.'))*100)/100:null\n    imported.push({event,stamp,kind,severity,desc,action,ref:(exercicio?'EXERCÍCIO · ':'')+ref,level_m})","cap nivel");
  if(role==="gestor") s=once(s,"$('hazard').value=x.kind;$('severity').value=x.severity","$('hazard').value=x.kind;$('severity').value=x.severity;if($('alertLevel'))$('alertLevel').value=x.level_m!=null?x.level_m:''","cap preenche nivel");
  if(role==="morador") s=once(s,"<div>${button(done?'Rever alerta':'Abrir alerta','alert:'+b.id,'second')}</div></article>","${window.eloImpactoLinha?window.eloImpactoLinha(b):''}<div>${button(done?'Rever alerta':'Abrir alerta','alert:'+b.id,'second')}</div></article>","linha impacto");
  if(role==="morador") s=once(s," ${button('Apoio','alertTab:4','second','home')}"," ${window.eloImpacto?window.eloImpacto(b,atHome()):''}\n ${button('Apoio','alertTab:4','second','home')}","impacto no alerta");
  // mapa do cidadão: escala de risco de alagamento (js/risco.js) no lugar da cor por gravidade do alerta,
  // cartão "Seu local", foco no ponto da pessoa e ponto azul no estilo dos mapas de celular
  if(role==="morador"){
    s=once(s,"function riskAt(z){\n const b=active.filter(x=>covers(x,z))",
             "function riskAt(z){\n if(window.eloRisco)return hist?'':window.eloRisco.css(z.code)\n const b=active.filter(x=>covers(x,z))",'risco no mapa');
    s=once(s,"<div class=\"legend\"><span>Área selecionada</span><span>Moderada</span><span class=\"severeKey\">Severa</span><span class=\"extremeKey\">Extrema</span>",
             "<div class=\"legend\">${window.eloRisco?window.eloRisco.legenda(!!(pointer&&Number.isFinite(pointer.x)),hist):'<span>Área selecionada</span><span>Moderada</span><span class=\"severeKey\">Severa</span><span class=\"extremeKey\">Extrema</span>'}",'legenda do risco');
    s=once(s,"'alert:'+b.id,'second','warn')).join('')}</div>\n ${carto(z)}",
             "'alert:'+b.id,'second','warn')).join('')}</div>\n ${window.eloRisco?window.eloRisco.cartao(atHome(),pointer,hist):''}\n ${carto(z)}",'cartao do risco');
    s=once(s," const [x,y,w,h]=z.box;center=[x+w/2,y+h/2];zoom=Math.max(1,Math.min(10,Math.min(770/(w+25),550/(h+25))))\n}",
             " const [x,y,w,h]=z.box;center=[x+w/2,y+h/2];zoom=Math.max(1,Math.min(10,Math.min(770/(w+25),550/(h+25))))\n"+
             " if(pointer&&Number.isFinite(pointer.x)&&Number.isFinite(pointer.y)&&pointer.x>=x-5&&pointer.x<=x+w+5&&pointer.y>=y-5&&pointer.y<=y+h+5){center=[pointer.x,pointer.y];zoom=Math.min(10,Math.max(zoom,5))}\n}",'foco no ponto');
    s=once(s,"(pointer?`<g pointer-events=\"none\" transform=\"translate(${pointer.x} ${pointer.y})\"><circle r=\"${Math.min(1200,pointer.accuracy*.046)}\" fill=\"#3866b523\" stroke=\"#3960a5\" vector-effect=\"non-scaling-stroke\"/><circle r=\"${6/s}\" fill=\"#2767cb\" stroke=\"white\" stroke-width=\"${2/s}\"/></g>`:'')",
             "(pointer&&Number.isFinite(pointer.x)&&Number.isFinite(pointer.y)?`<g pointer-events=\"none\" transform=\"translate(${pointer.x} ${pointer.y})\" class=\"voceAqui\"><circle r=\"${Math.min(1200,Math.max((+pointer.accuracy||0)*.046,20/s))}\" fill=\"#2767cb\" fill-opacity=\".16\" stroke=\"#2767cb\" stroke-opacity=\".35\" vector-effect=\"non-scaling-stroke\"/><circle r=\"${10/s}\" fill=\"#000\" fill-opacity=\".18\"/><circle r=\"${8/s}\" fill=\"white\"/><circle r=\"${5.6/s}\" fill=\"#2767cb\"/></g>`:'')",'ponto azul');
  }
  // mapa de risco também no gestor (aba Histórico): mesmo cálculo e mesmas cores do mapa do cidadão, sem "Você está aqui"
  if(role==="gestor"){
    s=once(s,"function riskAt(z){\n const b=active.filter(x=>covers(x,z))",
             "function riskAt(z){\n if(window.eloRisco)return hist?'':window.eloRisco.css(z.code)\n const b=active.filter(x=>covers(x,z))",'risco no mapa do gestor');
    s=once(s,"<div class=\"legend\"><span>Área selecionada</span><span>Moderada</span><span class=\"severeKey\">Severa</span><span class=\"extremeKey\">Extrema</span>",
             "<div class=\"legend\">${window.eloRisco?window.eloRisco.legenda(false,hist):'<span>Área selecionada</span><span>Moderada</span><span class=\"severeKey\">Severa</span><span class=\"extremeKey\">Extrema</span>'}",'legenda do risco no gestor');
  }
  // número do alerta novo: o maior número já usado + 1 (antes era o tamanho da lista, que repetia números depois de um alerta apagado)
  {const de="b={id:state.bulletins.length+1,kind,versions:[]}",para="b={id:state.bulletins.reduce((m,v)=>Math.max(m,+v.id||0),0)+1,kind,versions:[]}",n=s.split(de).length-1;if(n>1)throw new Error('id do alerta: esperava 0 ou 1, achei '+n);s=s.split(de).join(para)}
  // vendaval: aviso "Tempestade" do INMET conta como vendaval; orientação curta do modelo; protocolo completo (js/vendaval.js)
  s=once(s,"/vendaval|vento/i.test(event)?1","/vendaval|vento|tempestade|ciclone|tornado/i.test(event)?1","cap tempestade");
  s=once(s,"action:'Procure abrigo firme. Vá para um cômodo interno sem janelas. Afaste-se de árvores e postes.'","action:'Prepare-se já: o temporal pode chegar antes do previsto. Na hora, fique no banheiro ou num corredor, longe de janelas. Afaste-se de árvores e postes.'","orientacao vendaval");
  if(role==="gestor"){
    // aviso do INMET (js/situacao.js) preenche o formulário de alerta; uma pessoa confere e publica
    s=once(s,"setLoc:(c,p)=>setLoc(c,p)}\nframeZone();","setLoc:(c,p)=>setLoc(c,p),prefillAlert:x=>prefillAlert(x)}\nframeZone();","api preencher alerta");
    s=once(s,"function applyModel(n){","function prefillAlert(x){\n if(!x)return\n if(page!==0)go(0)\n if(page!==0)return\n editing=0;board=false;render(true)\n if(!$('hazard'))return\n $('hazard').value=x.kind;$('scope').value=x.code||'all';$('issuer').value=String(x.ref||'').slice(0,130);$('expiry').value=x.stamp||'';$('severity').value=x.severity||0\n if($('alertLevel'))$('alertLevel').value=''\n $('guidance').value=String(x.action||'').slice(0,320)\n formDirty=true;refreshSummary()\n const h=$('capHint');if(h){h.textContent=x.hint||'';const d=h.closest('details');if(d)d.open=true}\n $('hazard').scrollIntoView({block:'center'})\n}\nfunction applyModel(n){","funcao preencher alerta");
  }
  if(role==="morador"){
    s=once(s,"<ul class=\"steps\">${sentences(msg)}</ul><small>","<ul class=\"steps\">${sentences(msg)}</ul>${v.kind===1&&window.eloVendaval?window.eloVendaval.protocolo():''}<small>","protocolo no alerta da area");
    s=once(s,"${hazards[m.kind]}</summary><ul>${sentences(m.action)}</ul></details>","${hazards[m.kind]}</summary>${m.kind===1&&window.eloVendaval?window.eloVendaval.protocolo():`<ul>${sentences(m.action)}</ul>`}</details>","protocolo geral");
    s=once(s," ${window.eloImpacto?window.eloImpacto(b,atHome()):''}\n ${button('Apoio','alertTab:4','second','home')}"," ${window.eloImpacto?window.eloImpacto(b,atHome()):''}\n ${b.kind===1&&window.eloVendaval?window.eloVendaval.protocolo(true)+button('Ver orientações completas','alertTab:3','link'):''}\n ${button('Apoio','alertTab:4','second','home')}","protocolo no alerta aberto");
  }
  // ---- mapas: os mesmos gestos em todos (js/mapa-gestos.js, adaptado do mapa-local.js da branch do Diogo) ----
  {
    const A=" const touches=new Map();let pinch=null\n",B=" land.addEventListener('wheel',v=>{if(!v.ctrlKey)return;v.preventDefault();scale(v.deltaY<0?1.15:1/1.15)},{passive:false})\n";
    const a=s.indexOf(A),b=s.indexOf(B,a);
    if(a<0||b<0||s.indexOf(A,a+1)>=0)throw new Error('gestos do mapa: trecho não encontrado');
    const G=" if(window.eloMapa)window.eloMapa.ligar(land,{botoes:false,limites:{minW:1,maxW:1e6,x0:0,y0:0,x1:1200,y1:840},\n"+
      "  vista:()=>{const r=land.getBoundingClientRect();if(!r.width||!r.height)return null;const k=Math.min(r.width/1300,r.height/960)*zoom;return{x:center[0]-r.width/2/k,y:center[1]-r.height/2/k,w:r.width/k,h:r.height/k}},\n"+
      "  mudar:v=>{const r=land.getBoundingClientRect();if(!r.width||!r.height)return;const k=Math.min(r.width/1300,r.height/960);zoom=Math.max(1,Math.min(28,r.width/v.w/k));center=zoom===1?[600,420]:[Math.max(0,Math.min(1200,v.x+v.w/2)),Math.max(0,Math.min(840,v.y+v.h/2))];draw()},\n"+
      "  completa:()=>{zoom=1;center=[600,420];draw()}})\n";
    s=s.slice(0,a)+G+s.slice(b+B.length);
  }
  s=once(s,"land.style.touchAction=zoom>1&&!mini?'none':'pan-y'","land.style.touchAction=mini?'pan-y':'none'","mapa arrasta sempre");
  // aba Mapa: mapa logo abaixo da localidade; camadas (e o período do histórico) logo abaixo do mapa; cartão, avisos e legenda depois
  {
    const cart=role==="morador"?" ${window.eloRisco?window.eloRisco.cartao(atHome(),pointer,hist):''}\n":"";
    // no gestor entra o resumo do mapa de risco (quantos bairros em cada cor); o texto original não tem cartão
    const cartNovo=role==="morador"?cart:" ${window.eloRisco&&window.eloRisco.resumoGestor?window.eloRisco.resumoGestor():''}\n";
    s=once(s,"<select id=\"scope\" aria-label=\"Localidade do mapa\">${choices(focus)}</select>\n <div class=\"tools\">","<select id=\"scope\" aria-label=\"Localidade do mapa\">${choices(focus)}</select></div>\n ${carto(z)}\n <div class=\"box tightBox stack\"><div class=\"tools\">","mapa: camadas abaixo");
    s=once(s,"Escolas, saúde e outros locais</label></div>\n ${active.filter(b=>covers(b,z)||!z)","Escolas, saúde e outros locais</label></div>${hist?'<div id=\"eloHist\"></div>':''}</div>\n"+cartNovo+" <div class=\"box tightBox stack eloMapAlertas\">${active.filter(b=>covers(b,z)||!z)","mapa: avisos abaixo");
    s=once(s,"'alert:'+b.id,'second','warn')).join('')}</div>\n"+cart+" ${carto(z)}\n <div class=\"box tightBox\"><div class=\"legend\">","'alert:'+b.id,'second','warn')).join('')}</div>\n <div class=\"box tightBox\"><div class=\"legend\">","mapa: tira o mapa de baixo");
    s=once(s,"</div>${hist?'<div id=\"eloHist\"></div>':''}</div></section></div>`","</div></div></section></div>`","mapa: historico junto das camadas");
  }
  // mapa do alerta e do cadastro de local: mesmo quadro e botões do mapa da aba Mapa; bairro da pessoa com contorno, na cor do alerta
  s=once(s,"function smallMap(","function pinFixo(x,y,cor,alvo,svg){const W=svg&&svg.viewBox&&svg.viewBox.baseVal&&svg.viewBox.baseVal.width||1330;return `<g data-fixo=\"${x} ${y}\" data-fixo-w=\"${W}\">${pinGraphic(x,y,W/360,cor,alvo)}</g>`}\nfunction smallMap(","pino fixo");
  s=once(s,"return `<svg ${editing?'id=\"houseMap\"':''} class=\"locmap\" viewBox=\"${x} ${y} ${w} ${hh}\" role=\"img\" aria-label=\"Mapa de Pelotas · ${e(locName(z))}\">${areasSvg}<path d=\"${geo.borders}\" fill=\"none\" stroke=\"#917d9f\" stroke-width=\".8\" vector-effect=\"non-scaling-stroke\"/>\n ${p?pinGraphic(p.x,p.y,w/360,'#1265bd'):''}<g ${editing?'id=\"spotMark\"':''}>${target?pinGraphic(target.x,target.y,w/360,'#056a59',true):''}</g></svg>`",
    "return `<div class=\"atlas eloAtlas\"><svg ${editing?'id=\"houseMap\"':''} data-mapa=\"${editing?'local-apoio':'alerta'}\" class=\"locmap\" viewBox=\"${x} ${y} ${w} ${hh}\" role=\"img\" aria-label=\"Mapa de Pelotas · ${e(locName(z))}\">${areasSvg}<path d=\"${geo.borders}\" fill=\"none\" stroke=\"#917d9f\" stroke-width=\".8\" vector-effect=\"non-scaling-stroke\"/>${z&&!editing?`<path d=\"${z.shape}\" class=\"eloSeuBairro\" fill=\"none\" stroke=\"#2b1a38\" stroke-width=\"3\" vector-effect=\"non-scaling-stroke\" pointer-events=\"none\"/>`:''}\n ${p?`<g data-fixo=\"${p.x} ${p.y}\" data-fixo-w=\"${w}\">${pinGraphic(p.x,p.y,w/360,'#1265bd')}</g>`:''}<g ${editing?'id=\"spotMark\"':''}>${target?`<g data-fixo=\"${target.x} ${target.y}\" data-fixo-w=\"${w}\">${pinGraphic(target.x,target.y,w/360,'#056a59',true)}</g>`:''}</g></svg></div>`","mapa pequeno com gestos");
  s=once(s,"pinGraphic(spot.x,spot.y,3.7,'#056a59',true)","pinFixo(spot.x,spot.y,'#056a59',true,$('houseMap'))","pino do local");
  // janela "Minha localização": mesmo quadro; tocar no mapa marca o ponto sem perder o zoom
  s=once(s,"<svg id=\"pickMap\" role=\"img\" aria-label=\"Mapa de Pelotas para marcar um ponto\"></svg>","<div class=\"atlas eloAtlas\"><svg id=\"pickMap\" data-mapa=\"minha-localizacao\" role=\"img\" aria-label=\"Mapa de Pelotas para marcar um ponto\"></svg></div>","mapa da localizacao");
  s=once(s,"function drawPicker(){","function drawPicker(keep){","desenho mantem zoom");
  s=once(s," svg.setAttribute('viewBox',[x+w/2-width/2,y+h/2-height/2,width,height].join(' '))\n"," if(!(keep&&svg.dataset.gestos))svg.setAttribute('viewBox',[x+w/2-width/2,y+h/2-height/2,width,height].join(' '))\n const W=svg.viewBox.baseVal.width||width\n","vista da localizacao");
  s=once(s,"(pin?pinGraphic(pin.x,pin.y,width/340,'#1768b4'):'')","(pin?`<g data-fixo=\"${pin.x} ${pin.y}\" data-fixo-w=\"${W}\">${pinGraphic(pin.x,pin.y,W/340,'#1768b4')}</g>`:'')","pino da localizacao");
  s=once(s,"draftPoint={code:hit.zone.code,x:hit.x,y:hit.y,lat,lon,manual:true,at:Date.now(),accuracy:0}\n  drawPicker()","draftPoint={code:hit.zone.code,x:hit.x,y:hit.y,lat,lon,manual:true,at:Date.now(),accuracy:0}\n  drawPicker(true)","toque mantem zoom");
  // "Usar meu GPS" (e o aviso dele) abaixo do botão Salvar localização
  s=once(s," <button id=\"useGPS\" class=\"second\" data-do=\"gps\" type=\"button\">${ic('gps',18)}Usar meu GPS</button>\n <div id=\"gpsState\" aria-live=\"polite\"></div>\n","","gps sai do topo da janela");
  s=once(s,"<button type=\"button\" id=\"useArea\" data-do=\"useArea\" class=\"primary\">Salvar localização</button></div>\n",
           "<button type=\"button\" id=\"useArea\" data-do=\"useArea\" class=\"primary\">Salvar localização</button></div>\n <button id=\"useGPS\" class=\"second\" data-do=\"gps\" type=\"button\">${ic('gps',18)}Usar meu GPS</button>\n <div id=\"gpsState\" aria-live=\"polite\"></div>\n","gps abaixo do salvar");
  // sem a escolha de perfil, os botões do topo "versão PC/app" e "voltar à escolha de perfil" saem
  s=once(s,'<div class="viewTools" role="group" aria-label="Tela e perfil">','<div class="viewTools" role="group" aria-label="Tela e perfil" hidden>','sem botoes de tela e perfil');
  // alerta aberto: sem o botão Apoio
  if(role==="morador") s=once(s," ${b.kind===1&&window.eloVendaval?window.eloVendaval.protocolo(true)+button('Ver orientações completas','alertTab:3','link'):''}\n ${button('Apoio','alertTab:4','second','home')}"," ${window.eloProtocolo&&window.eloProtocolo.tem(b.kind)?window.eloProtocolo.de(b.kind,true)+button('Ver orientações completas','alertTab:3','link'):''}","alerta sem apoio");
  else s=once(s," ${button('Apoio','alertTab:4','second','home')}\n","","alerta sem apoio");
  // Orientações (aba Contatos): cada guia é uma lista recolhível, no estilo do vendaval; o alerta aberto por último vem aberto
  if(role==="morador"){
    // Orientações: uma lista fechada por tipo de evento, só com o protocolo (antes, durante, depois).
    // O tipo com alerta em vigor vem primeiro, com fundo claro na cor do nível, sem selo.
    {
      const A="function guide(){\n",B="</section>`\n}\n";
      const i=s.indexOf(A),j=s.indexOf(B,i);
      if(i<0||j<0)throw new Error('guia: função não encontrada');
      const G="function guide(){\n"+
        " const top=k=>here().filter(v=>v.kind===k).sort((a,b)=>last(b).severity-last(a).severity)[0]\n"+
        " const nivel=k=>{const v=top(k);return v?(last(v).severity||1):0}\n"+
        " const kinds=[0,1,2,...new Set(here().map(v=>v.kind).filter(k=>k>2))].sort((a,b)=>nivel(b)-nivel(a))\n"+
        " const item=k=>{const v=top(k),n=nivel(k),corpo=window.eloProtocolo&&window.eloProtocolo.tem(k)?window.eloProtocolo.de(k):`<ul>${sentences(displayInstructions(last(v).action))}</ul>`\n"+
        "  return `<details class=\"guiaItem${n?' guiaAtivo level'+n:''}\"><summary>${ic(k===0?'water':k===1?'wind':'warn')}${hazards[k]}${n?'<span class=\"guiaOculto\"> · alerta em vigor</span>':''}</summary>${corpo}</details>`}\n"+
        " return `<section class=\"panel box guide stack\"><h2>Orientações</h2>${kinds.map(item).join('')}</section>`\n}\n";
      s=s.slice(0,i)+G+s.slice(j+B.length);
    }
  }
  // alertas do cidadão: os publicados mais os avisos automáticos do INMET (js/sync.js)
  if(role==="morador") s=once(s,"const pubRead=()=>{try{return JSON.parse(localStorage.getItem(pubKey))||[]}catch{return getData(pubKey,[])}}",
    "const pubRead=()=>{let v;try{v=JSON.parse(localStorage.getItem(pubKey))||[]}catch{v=getData(pubKey,[])}return [...(Array.isArray(v)?v:[]),...(window.eloApi&&eloApi.inmetAlertas?eloApi.inmetAlertas():[])]}","alertas do cidadao com INMET");
  // locais com rua e bairro logo abaixo do nome (rua: endereço do IBGE mais próximo, dados/ruas_locais.json)
  s=once(s,"const points=rawPlaces.map(([kind,name,code,x,y,hist],id)=>({kind,name,code,x,y,hist,id}))",
    "const points=rawPlaces.map(([kind,name,code,x,y,hist,rua],id)=>({kind,name,code,x,y,hist,rua:rua||'',id}))\nconst bairroDe=code=>{const z=zone(code);return z?titleOf(z):''}",'rua dos locais');
  // locais padrão que o gestor retirou da lista do cidadão (js/locais-fora.js): o cidadão não os vê na lista nem no mapa
  s=once(s,"const points=rawPlaces.map(([kind,name,code,x,y,hist,rua],id)=>({kind,name,code,x,y,hist,rua:rua||'',id}))\nconst bairroDe=code=>{const z=zone(code);return z?titleOf(z):''}",
    "const pointsAll=rawPlaces.map(([kind,name,code,x,y,hist,rua],id)=>({kind,name,code,x,y,hist,rua:rua||'',id}))\nconst bairroDe=code=>{const z=zone(code);return z?titleOf(z):''}\nlet points=pointsAll\nwindow.eloPontos={todos:pointsAll,bairroDe}",'locais retirados: todos');
  s=once(s,"case 'site':{const pt=points[+b]","case 'site':{const pt=pointsAll[+b]",'locais retirados: site');
  if(role==="morador") s=once(s,"function render(scroll=false){\n observer?.disconnect()\n","function render(scroll=false){\n observer?.disconnect()\n points=window.eloLocaisFora?pointsAll.filter(p=>!eloLocaisFora.fora(p)):pointsAll\n",'locais retirados: filtro');
  if(role==="gestor") s=once(s,"`<section class=\"panel box stack\"><h2>Nenhum local cadastrado</h2></section>`)\n}","`<section class=\"panel box stack\"><h2>Nenhum local cadastrado</h2></section>`)+(window.eloLocaisFora?window.eloLocaisFora.painel():'')\n}",'locais retirados: painel');
  s=once(s,"<div><strong>${placeKinds[kindOf(r)]}</strong><p>${e(r.address)}</p><small>${e(locName(zone(r.code)))}${r.access?' · Acesso adaptado':''}</small></div>",
    "<p class=\"placeSub\">${e([r.address,bairroDe(r.code)].filter(Boolean).join(' · '))}</p><div><strong>${placeKinds[kindOf(r)]}</strong>${r.access?'<small> · Acesso adaptado</small>':''}</div>",'abrigo: rua e bairro');
  s=once(s,"<span><strong>${e(p.name)}</strong><small>${p.kind}${z?'':' · '+e(locName(zone(p.code)))}</small></span>",
    "<span><strong>${e(p.name)}</strong><small class=\"placeSub\">${e([p.rua,bairroDe(p.code)].filter(Boolean).join(' · '))}</small><small>${p.kind}</small></span>",'locais: rua e bairro');
  if(role==="morador"){
    // botão de cada alerta ativo: sai da aba Mapa e fica em Contatos, acima das Orientações, na cor do nível
    s=once(s,"\n <div class=\"box tightBox stack eloMapAlertas\">${active.filter(b=>covers(b,z)||!z).map(b=>button(e(tier(b)+' · '+hazards[b.kind]+(z&&b.code===z.code?'':' · '+whereName(b.code))),'alert:'+b.id,'second','warn')).join('')}</div>","",'mapa sem botao de alerta');
    // (13/12) o botão do alerta em Contatos saiu: o alerta continua na aba Alertas e o guia do evento fica em destaque
  }
  // ---- cenário offline: GPS sem rede, dados guardados e baixo risco ----
  // GPS: sem internet o primeiro sinal de satélite demora; espera até 1 minuto e aceita a posição dos últimos 10 minutos.
  s=once(s,"{timeout:12000,maximumAge:0,enableHighAccuracy:true}","{timeout:60000,maximumAge:600000,enableHighAccuracy:true}",'gps espera mais');
  s=once(s,"state.textContent='Buscando posição…'","state.textContent='Buscando posição… sem internet, pode levar até 1 minuto.'",'gps aviso de espera');
  s=once(s,"fail('Não foi possível obter o GPS.')","fail('Não foi possível obter o GPS. Escolha o bairro na lista ou tente de novo num lugar aberto.')",'gps falhou');
  s=once(s,"state.textContent='GPS encontrado · precisão de '+draftPoint.accuracy+' m. Confira e salve.'",
    "state.textContent='GPS encontrado'+(Date.now()-pos.timestamp>120000?' (posição de '+fmt(pos.timestamp)+')':'')+' · precisão de '+draftPoint.accuracy+' m. Confira e salve.'",'gps posicao guardada');
  if(role==="morador"){
    // aba Alertas sem alerta: orientação de baixo risco (js/risco.js) e aviso de que os dados são os guardados
    s=once(s,"<p>Confira os canais oficiais. Ainda pode haver risco.</p></div>`:''}",
      "<p>Confira os canais oficiais. Ainda pode haver risco.</p>${area&&window.eloRisco&&eloRisco.baixoRisco?eloRisco.baixoRisco(area):''}${dadosGuardados()}</div>`:''}",'alertas: baixo risco e dados guardados');
    // janela do alerta: o texto do próprio alerta (orientação da Defesa Civil ou riscos e instruções do INMET), antes do mapa
    s=once(s,"· Até ${fmt(validTime(b.until))}</small></div>\n\n <div class=\"alertLocation\">","· Até ${fmt(validTime(b.until))}</small></div>\n ${q.action?`<div class=\"alertaTexto\"><p class=\"vd-rot\">${b.inmet?'O que diz o INMET':'Orientação do alerta'}</p><p>${e(q.action)}</p></div>`:''}\n <div class=\"alertLocation\">",'texto do alerta na janela');
    // cartão do alerta: aviso automático do INMET diz de onde veio, o evento como o INMET chama e a cor do grau
    s=once(s,"<p>${e(whereName(b.code))} · Até ${fmt(validTime(b.until))}","${b.inmet?`<p class=\"inmetFonte\">Aviso do INMET · ${e(b.inmet.evento)}${b.inmet.cor?' · '+e(b.inmet.cor):''}${b.inmet.comeca?' · começa em '+e(b.inmet.comeca):''}</p>${b.inmet.depois?`<p class=\"inmetDepois\">Depois: ${e(b.inmet.depois)}</p>`:''}`:''}<p>${e(whereName(b.code))} · Até ${fmt(validTime(b.until))}",'alerta do inmet no cartao');
    s=once(s,"function contacts(){","function dadosGuardados(){\n const st=window.eloApi&&eloApi.status?eloApi.status():null\n if(!st||st.online||!st.erro)return ''\n const t=st.sincronizadoEm?new Date(st.sincronizadoEm).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):''\n return `<p class=\"eloGuardado\">Sem conexão com o servidor: alertas novos não chegam. ${t?'Este aparelho conferiu os alertas pela última vez em '+e(t)+'.':'Este aparelho ainda não recebeu alertas do servidor.'}</p>`\n}\nfunction semSinal(){\n const itens=['Mande SMS a um familiar com seu endereço: a mensagem costuma passar quando a ligação não completa.','Procure um lugar mais alto ou aberto para pegar sinal, sem se arriscar.','Ouça o rádio: a Defesa Civil passa orientações por ele.','Ficou ilhado? Fique no ponto mais alto e sinalize com pano claro ou lanterna.']\n return `<section class=\"panel box stack semSinal\"><h2>Sem sinal?</h2><ul>${itens.map(t=>'<li>'+t+'</li>').join('')}</ul><button class=\"second\" type=\"button\" data-do=\"page:4\">Ver pontos de apoio (funciona sem internet)</button></section>`\n}\nfunction contacts(){",'dados guardados e sem sinal');
  }
  // ---- ajustes de 13/12: alerta mais curto, leitura confirmada antes de sair, rua e bairro, WhatsApp sem internet ----
  // rua da posição (js/rua-local.js) como subtítulo da localização
  s=once(s,"function locationBar(){","function ruaDoPonto(){const p=pointer;if(!p||!window.eloRuaLocal)return '';const lat=Number.isFinite(+p.lat)?+p.lat:-31.635-p.y/5100,lon=Number.isFinite(+p.lon)?+p.lon:p.x/4340-52.477;return window.eloRuaLocal.de(lat,lon)}\nfunction ruaBairro(){const z=atHome(),r=ruaDoPonto();return z&&r?`<small class=\"locSub\">${e(r)} · ${e(titleOf(z))}</small>`:''}\nfunction locationBar(){",'rua: funções');
  s=once(s,"<strong>${z?e(locName(z)):'Não definida'}</strong></div></div>","<strong>${z?e(locName(z)):'Não definida'}</strong>${ruaBairro()}</div></div>",'rua: barra de localização');
  s=once(s,"${local?'':' · Confira a área do aviso'}</p>","${local?'':' · Confira a área do aviso'}</p>${ruaBairro()}",'rua: janela do alerta');
  // janela do alerta: sem o texto do INMET (a orientação escrita pela Defesa Civil continua)
  if(role==="morador") s=once(s,"${q.action?`<div class=\"alertaTexto\"><p class=\"vd-rot\">${b.inmet?'O que diz o INMET':'Orientação do alerta'}</p><p>${e(q.action)}</p></div>`:''}","${q.action&&!b.inmet?`<div class=\"alertaTexto\"><p class=\"vd-rot\">Orientação do alerta</p><p>${e(q.action)}</p></div>`:''}",'alerta: sem o texto do INMET');
  // "Li o alerta": o botão só fica sólido depois da caixa marcada; sair sem marcar (fechar ou ir aos guias) avisa em vermelho
  s=once(s,"<div class=\"readBar\"><label class=\"check\"><input type=\"checkbox\" id=\"confirmRead\">Li o alerta</label><button class=\"primary\" type=\"button\" id=\"dismiss\" disabled>Confirmar e fechar</button></div>","<div class=\"readBar\"><label class=\"check\" id=\"readCheck\"><input type=\"checkbox\" id=\"confirmRead\" aria-describedby=\"readWarn\">Li o alerta</label><button class=\"primary readPend\" type=\"button\" id=\"dismiss\" aria-describedby=\"readWarn\">Confirmar e fechar</button><p id=\"readWarn\" class=\"readWarn\" role=\"alert\"></p></div>",'leitura: barra');
  s=once(s,"$('confirmRead').onchange=()=>{$('dismiss').disabled=!$('confirmRead').checked}","$('confirmRead').onchange=()=>{const ok=$('confirmRead').checked;$('dismiss').classList.toggle('readPend',!ok);if(ok){$('readCheck').classList.remove('readFalta');$('readWarn').textContent=''}}",'leitura: caixa');
  s=once(s,"$('confirmRead').checked=checked;$('dismiss').disabled=!checked;","$('confirmRead').checked=checked;$('dismiss').classList.toggle('readPend',!checked);",'leitura: sincronizar com o alerta aberto');
  s=once(s,"if(!$('confirmRead').checked)return\n","if(!$('confirmRead').checked)return readWarn()\n",'leitura: fechar');
  s=once(s,"function alertTab(n){\n","function readWarn(){const c=$('readCheck'),w=$('readWarn');if(c)c.classList.add('readFalta');if(w)w.textContent='Marque “Li o alerta” antes de sair do alerta.';$('confirmRead')?.focus()}\nfunction alertTab(n){\n if($('alertBox')?.open&&$('confirmRead')){if(!$('confirmRead').checked)return readWarn();alertRead={...alertRead,...safeGet('seg-read-6',{}),[inDialog]:true};safeSet('seg-read-6',alertRead)}\n",'leitura: sair pelos guias');
  // abrigo marcado pelo gestor a partir de um local padrão: a descrição aparece no cartão
  s=once(s,"<div><strong>${placeKinds[kindOf(r)]}</strong>${r.access?'<small> · Acesso adaptado</small>':''}</div>","<div><strong>${placeKinds[kindOf(r)]}</strong>${r.access?'<small> · Acesso adaptado</small>':''}</div>${r.descricao?`<p class=\"placeDesc\">${e(r.descricao)}</p>`:''}",'abrigo: descrição');
  if(role==="gestor") s=once(s,"const rows=houses(),r={...spot,id:editingHouse||Date.now(),","const rows=houses(),antigo=rows.find(q=>q.id===editingHouse)||{},r={...spot,...(antigo.origem?{origem:antigo.origem}:{}),...(antigo.descricao?{descricao:antigo.descricao}:{}),id:editingHouse||Date.now(),",'abrigo: editar mantém descrição');
  // WhatsApp sem internet: riscado, com aviso
  if(role==="morador"){
    s=once(s,"<a class=\"waBtn\" href=\"https://wa.me/5553997007575\" target=\"_blank\" rel=\"noopener noreferrer\" aria-label=\"WhatsApp da Defesa Civil de Pelotas, (53) 99700-7575: preciso de atendimento\">","<a class=\"waBtn${semRede()?' semRede':''}\" href=\"https://wa.me/5553997007575\" target=\"_blank\" rel=\"noopener noreferrer\" aria-label=\"WhatsApp da Defesa Civil de Pelotas, (53) 99700-7575: ${semRede()?'sem internet, não funciona agora':'preciso de atendimento'}\">",'whatsapp: sem internet');
    s=once(s,"<b>Preciso de atendimento</b></a>","<b>Preciso de atendimento</b></a>${semRede()?'<p class=\"waAviso\">Sem internet: o WhatsApp não funciona agora. Se houver sinal de celular, ligue para os números abaixo.</p>':''}",'whatsapp: aviso');
    s=once(s,"function contacts(){","const semRede=()=>navigator.onLine===false\naddEventListener('online',()=>window.eloApp&&eloApp.refresh());addEventListener('offline',()=>window.eloApp&&eloApp.refresh())\nfunction contacts(){",'whatsapp: estado da rede');
  }
  s=once(s,"</head>","<style id=\"eloAjustes13\">html body #elo .locSub{display:block;margin:1px 0 0;color:var(--muted);font-size:.86em;font-weight:500}html body #elo .placeDesc{margin:4px 0 0}"+
    "html body #elo#elo .readFalta{color:#a3112e;background:#fdeef3;outline:2px solid #b81240;outline-offset:2px;border-radius:6px;padding:2px 6px}"+
    "html body #elo#elo .readBar #dismiss.readPend{background:transparent!important;color:var(--ink,#102b45)!important;border:2px solid currentColor!important;box-shadow:none!important}"+
    "html body #elo#elo .readWarn{flex-basis:100%;margin:0;color:#a3112e;font-weight:650}html body #elo#elo .readWarn:empty{display:none}"+
    "html body #elo#elo .waBtn.semRede{background:#e6e9ed;color:#4a525c}html body #elo#elo .waBtn.semRede :is(.waTit,.waNum,b){text-decoration:line-through}"+
    "html body #elo#elo .waAviso{margin:0 0 8px;color:#a3112e;font-weight:650;text-align:center}html body #elo#elo .placeLotado{margin:4px 0 0;color:#a3112e;font-weight:700}html body #elo#elo .eloSiteCard h2{margin:0}html body #elo#elo .eloSiteCard p{margin:0}</style></head>",'css ajustes 13/12');
  // ---- gestor em 4 abas (13/12): Alertas, Histórico de alertas, Mapa dos alertas (com pontos de apoio) e Análise ----
  if(role==="gestor"){
    s=once(s,"if(isManager)board=false;formDirty=false;page=n;","if(isManager){board=n===1;if(n===2){hist=false;poi=true}if(n===3)poi=false}formDirty=false;page=n;","abas: estado ao trocar");
    s=once(s,"<div class=\"tools\">${past.length||board?btn(board?'Ver vigentes':'Hist\u00f3rico ('+past.length+')','board','second'):''}${btn('Novo alerta','edit:0','primary')}</div>","<div class=\"tools\">${board?'':btn('Novo alerta','edit:0','primary')}</div>","alertas: sem botao de historico");
    s=once(s,"<h2>${board?'Hist\u00f3rico':'Vigentes'} \u00b7 ${shown.length}</h2>","<h2>${board?'Encerrados e vencidos':'Em vigor'} \u00b7 ${shown.length}</h2>","alertas: titulo da lista");
    s=once(s,"${live(v)?btn('Ver no mapa','scope:'+v.code,'link'):''}","${live(v)?btn('Ver no mapa','alertMap:'+v.id,'link'):''}","alertas: ver no mapa");
    s=once(s,"case 'edit':if(isManager){editing=+b;render(true);return}","case 'alertMap':{mapAlert=b;const a=mapAlerts().find(x=>String(x.id)===b);page=2;board=false;editing=-1;editingHouse=null;hist=false;poi=true;picked=-1;focus=a&&zone(a.code)?a.code:'';frameZone();render(true);return}\n case 'edit':if(isManager){page=0;board=false;editing=+b;render(true);return}","alertas: editar na aba Alertas");
    s=once(s,"if(id==='scope'&&!ev.target.form){focus=value;picked=-1;frameZone();render()}","if(id==='scope'&&!ev.target.form){focus=value;picked=-1;frameZone();render()}\n if(id==='eloMapaAlerta'){mapAlert=value;const a=mapAlerts().find(x=>String(x.id)===value);focus=a&&zone(a.code)?a.code:'';picked=-1;frameZone();render();return}","mapa: troca de alerta");
    s=once(s,"(isManager?markers(s):shelterMarks(s))","(isManager&&page!==2?markers(s):shelterMarks(s))","mapa: abrigos no mapa do gestor");
    s=once(s,"case 'houseView':{","case 'houseView':{if(isManager){const r=houses().find(x=>x.id===+b);if(r&&r.origem&&window.eloLocaisFora&&window.eloLocaisFora.abrir){window.eloLocaisFora.abrir(r.origem);return}editingHouse=+b;spot=r||null;return render(true)}","mapa: abrigo no mapa abre a situacao");
    s=once(s,"return heading('Mapa de','Pelotas','Selecione um local para consultar os servi\u00e7os.',offlineText())+","return (page===2?heading('Mapa','dos alertas','\u00c1rea de cada alerta e situa\u00e7\u00e3o dos pontos de apoio'):heading('An\u00e1lise','de risco','Hist\u00f3rico de alagamentos e leituras do n\u00edvel do canal'))+","mapa: titulos");
    s=once(s,"<select id=\"scope\" aria-label=\"Localidade do mapa\">${choices(focus)}</select>","${page===2?alertaSelect():`<select id=\"scope\" aria-label=\"Localidade do mapa\">${choices(focus)}</select>`}","mapa: lista de alertas");
    s=once(s,"<div class=\"box tightBox stack\"><div class=\"tools\"><label class=\"check\"><input type=\"checkbox\" id=\"historyLayer\" ${hist?'checked':''}>Hist\u00f3rico de alagamentos</label>\n <label class=\"check\"><input type=\"checkbox\" id=\"poiLayer\" ${poi?'checked':''}>Escolas, sa\u00fade e outros locais</label></div>","<div class=\"box tightBox stack\">${page===2?'<p class=\"muted tight\">Os pontos de apoio ficam sempre no mapa. Toque num ponto para definir a situa\u00e7\u00e3o.</p>':`<div class=\"tools\"><label class=\"check\"><input type=\"checkbox\" id=\"historyLayer\" ${hist?'checked':''}>Hist\u00f3rico de alagamentos</label></div>`}","mapa: camadas por aba");
    s=once(s," ${carto(z)}\n <div class=\"box tightBox stack\">"," ${carto(z)}\n ${page===2?siteCard():''}\n <div class=\"box tightBox stack\">","mapa: cartao do ponto");
    s=once(s,"+bulletinPanel()\n}","+(editing<0?'<div id=\"eloInmetBox\" class=\"stack\"></div>':'')+bulletinPanel()\n}","alertas: avisos online");
    s=once(s,"function bulletinPage(){\n","function bulletinPage(){\n board=false\n","alertas: so vigentes");
    s=once(s,"window.eloApp={isManager,","window.eloApp={mapaAlerta:()=>page===2?mapAlert:'todos',isManager,","api: alerta do mapa");
    s=once(s,"function histPage(){","let mapAlert='todos'\nfunction alertHistoryPage(){board=true;return (editing<0?heading('Hist\u00f3rico','de alertas','Alertas encerrados e vencidos'):'')+bulletinPanel()}\nfunction mapaGestorPage(){if(editingHouse!==null)return managerHouses();return mapScreen()+apoioLista()}\nfunction analisePage(){return mapScreen()+'<div id=\"eloSituacao\" class=\"stack\"></div>'}\nconst mapAlerts=()=>[...state.bulletins.filter(live),...(window.eloApi&&typeof eloApi.inmetAlertas==='function'?eloApi.inmetAlertas():[])]\nfunction alertaRotulo(a){const q=last(a)||{};return [q.severity?'Gravidade '+severities[q.severity].toLowerCase():'',hazards[a.kind],whereName(a.code),a.inmet?'INMET':''].filter(Boolean).join(' \u00b7 ')}\nfunction alertaSelect(){const l=mapAlerts();if(mapAlert!=='todos'&&!l.some(a=>String(a.id)===mapAlert))mapAlert='todos';return `<label>Alerta no mapa<select id=\"eloMapaAlerta\"><option value=\"todos\">${l.length?'Todos os alertas em vigor ('+l.length+')':'Nenhum alerta em vigor'}</option>${l.map(a=>`<option value=\"${e(String(a.id))}\"${String(a.id)===mapAlert?' selected':''}>${e(alertaRotulo(a))}</option>`).join('')}</select></label>`}\nfunction siteCard(){const p=pointsAll[picked],L=window.eloLocaisFora;if(!p||!L||!L.abrigoDe)return '';const ab=L.abrigoDe(p),st=L.situacao(ab);return `<section class=\"panel box stack eloSiteCard\" aria-labelledby=\"eloSiteTit\"><h2 id=\"eloSiteTit\">${e(p.name)}</h2><p class=\"placeSub\">${e([p.rua,bairroDe(p.code)].filter(Boolean).join(' \u00b7 '))}</p><p>${e(p.kind)}${st?' \u00b7 <b>'+e(st)+'</b>':''}</p>${ab&&ab.descricao?`<p class=\"placeDesc\">${e(ab.descricao)}</p>`:''}<div class=\"tools\"><button type=\"button\" class=\"primary\" data-abrigo=\"${e(L.chave(p))}\" aria-haspopup=\"dialog\">Situa\u00e7\u00e3o do local</button></div></section>`}\nfunction apoioLista(){const rows=houses();return `<section class=\"panel box stack\" aria-labelledby=\"eloApoioTit\"><div class=\"line\"><h2 id=\"eloApoioTit\">Abrigos cadastrados \u00b7 ${rows.length}</h2>${button('Cadastrar local','houseEdit:0','primary','add')}</div>${rows.length?`<div class=\"houses\">${rows.map(r=>houseRow(r,true)).join('')}</div>`:'<p class=\"muted\">Nenhum abrigo cadastrado.</p>'}</section>`+(window.eloLocaisFora?window.eloLocaisFora.painel():'')}\nfunction histPage(){","gestor: paginas novas");
  }
  s=once(s,"${r.descricao?`<p class=\"placeDesc\">${e(r.descricao)}</p>`:''}","${!admin&&r.situacao==='lotado'?'<p class=\"placeLotado\">Abrigo lotado</p>':''}${admin&&r.used>0?`<small>Pessoas no local: ${r.used}</small>`:''}${r.descricao?`<p class=\"placeDesc\">${e(r.descricao)}</p>`:''}",'abrigo: situacao no cartao');
  if(role==="gestor") s=once(s,"r.blocked?'Bloqueado':'Aberto'","r.blocked?'Bloqueado':r.situacao==='lotado'?'Lotado':'Aberto'",'abrigo: selo lotado');
  // tela de computador: na aba Alertas do cidadão, os alertas à esquerda e notificações e avisos anteriores à direita
  if(role==="morador"){
    s=once(s,"</div>\n ${hits.length&&!area?'<small>Todos os avisos","</div>\n <div class=\"riskLista stack\">${hits.length&&!area?'<small>Todos os avisos","alertas: coluna dos alertas");
    s=once(s,"${viewAll?active.filter(b=>!hits.includes(b)).map(brief).join(''):''}\n ${notifPrefs()}\n ","${viewAll?active.filter(b=>!hits.includes(b)).map(brief).join(''):''}</div>\n <div class=\"riskLado stack\">${notifPrefs()}\n ","alertas: coluna lateral");
    s=once(s,".join('')}</details>`:''}</section>`\n}",".join('')}</details>`:''}</div></section>`\n}","alertas: fecha coluna lateral");
  }
  // ---- guia até o local (cidadão), acompanhamento e métricas (gestor) (13/12) ----
  s=once(s,"const titles= isManager?['Alertas','Hist\u00f3rico','Mapa','An\u00e1lise']:['Alertas','Mapa','Situa\u00e7\u00e3o','Contatos','Abrigo'],navLabels=titles","const titles= isManager?['Alertas','Hist\u00f3rico','Mapa','An\u00e1lise','Acompanhamento','M\u00e9tricas']:['Alertas','Mapa','Situa\u00e7\u00e3o','Contatos','Abrigo'],navLabels=isManager?['Alertas','Hist\u00f3rico','Mapa','An\u00e1lise','Trajetos','M\u00e9tricas']:titles","abas novas");
  s=once(s,"const navIcons=isManager?['warn','list','map','water']:['warn','map','shield','call','home']","const navIcons=isManager?['warn','list','map','water','route','chart']:['warn','map','shield','call','home']","icones novos");
  s=once(s,"[bulletinPage,alertHistoryPage,mapaGestorPage,analisePage]:[home,mapScreen,report,contacts,shelterPage]","[bulletinPage,alertHistoryPage,mapaGestorPage,analisePage,acompPage,metricasPage]:[home,mapScreen,report,contacts,shelterPage]","paginas novas");
  // guia até o local: abre no topo da aba Abrigo (abas Abrigo e Guia juntas); js/guia.js põe o guia neste espaço
  if(role==="morador") s=once(s,'<div class="singleColumn"><div class="stack">\n <small role="status">${count}','<div id="eloGuiaVaga"></div><div class="singleColumn"><div class="stack" hidden>\n <small role="status">${count}','guia na aba abrigo');
  // a lista antiga de abrigos fica escondida e "Outros locais de referência" sai: o guia mostra o local de apoio mais perto
  // e a busca acima do mapa acha todos os outros (abrigos, escolas, postos, igrejas, mercados, saúde)
  if(role==="morador") s=once(s,"${list.map(r=>houseRow(r)).join('')}</div>${isManager?'':placesSection()}</div>`","${list.map(r=>houseRow(r)).join('')}</div></div>`",'sem outros locais na aba abrigo');
  s=once(s,"chat:'M4 5h16v11H9l-5 4z","route:'M6 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.5 18.5H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5',chart:'M4 20V11M10 20V5M16 20v-7M21 20H3',chat:'M4 5h16v11H9l-5 4z","icone rota e grafico");
  s=once(s,"function histPage(){","function acompPage(){return heading('Acompanhamento','de trajetos','Quem est\u00e1 indo at\u00e9 um local e compartilhou a localiza\u00e7\u00e3o')+'<div id=\"eloAcomp\"></div>'}\nfunction metricasPage(){return heading('M\u00e9tricas','de uso','Cliques nos contatos e uso do guia, an\u00f4nimos')+'<div id=\"eloMetricas\"></div>'}\nfunction locaisGuia(){return [...ranked('all').map(r=>({ref:'h'+r.id,nome:r.name,sub:[r.address,bairroDe(r.code)].filter(Boolean).join(' \u00b7 '),tipo:placeKinds[kindOf(r)]+(r.situacao==='lotado'?' \u00b7 lotado':''),x:r.x,y:r.y,abrigo:true,cor:placeColor[kindOf(r)],sinal:'casa'})),...points.map(p=>({ref:'p'+p.id,nome:p.name,sub:[p.rua,bairroDe(p.code)].filter(Boolean).join(' \u00b7 '),tipo:p.kind,x:p.x,y:p.y,abrigo:false,cor:poiLook(p.kind)[0],sinal:poiLook(p.kind)[1]}))].filter(d=>Number.isFinite(d.x)&&Number.isFinite(d.y))}\nfunction guiaCartao(p){return `<div class=\"box tightBox stack eloSiteCard\"><h2>${e(p.name)}</h2><p class=\"placeSub\">${e([p.rua,bairroDe(p.code)].filter(Boolean).join(' \u00b7 '))}</p><p>${e(p.kind)}</p><div class=\"tools\">${button('Ir at\u00e9 o local','guia:p'+p.id,'primary','route')}</div></div>`}\nfunction histPage(){","funcoes do guia");
  s=once(s,"go,ic,setLoc:(c,p)=>setLoc(c,p)","go,ic,setLoc:(c,p)=>setLoc(c,p),locaisGuia","eloApp locaisGuia");
  s=once(s," case 'in':return scale(1.45)"," case 'guia':{const d=locaisGuia().find(x=>x.ref===b);if(d&&window.eloGuia)window.eloGuia.ir(d);return}\n case 'in':return scale(1.45)","acao guia");
  s=once(s,"${r.descricao?`<p class=\"placeDesc\">${e(r.descricao)}</p>`:''}","${r.descricao?`<p class=\"placeDesc\">${e(r.descricao)}</p>`:''}${!admin&&!isManager?`<div class=\"tools\">${button('Ir at\u00e9 o local','guia:h'+r.id,'primary','route')}</div>`:''}","botao no abrigo");
  if(role==='morador'){
    s=once(s,"\n ${carto(z)}\n","\n ${carto(z)}\n ${picked>=0&&pointsAll[picked]?guiaCartao(pointsAll[picked]):\"\"}\n",'cartao do local no mapa');
    // 4 abas no cidadão (Alertas, Mapa, Contatos, Abrigo): o guia fica dentro da aba Abrigo, então --tabs continua 4
  }
  if(role==='gestor') s=once(s,'#elo{--tabs:4}','#elo{--tabs:7}','7 abas no gestor');
  // ---- aba Apoio do gestor (13/12): cadastro de abrigos e situação dos locais fora da aba Mapa ----
  if(role==='gestor'){
    s=once(s,"'An\u00e1lise','Acompanhamento','M\u00e9tricas']:['Alertas'","'An\u00e1lise','Acompanhamento','M\u00e9tricas','Apoio']:['Alertas'","titulo aba apoio");
    s=once(s,"'Trajetos','M\u00e9tricas']:titles","'Trajetos','M\u00e9tricas','Apoio']:titles","rotulo aba apoio");
    s=once(s,"['warn','list','map','water','route','chart']","['warn','list','map','water','route','chart','home']","icone aba apoio");
    s=once(s,"analisePage,acompPage,metricasPage]","analisePage,acompPage,metricasPage,apoioPage]","pagina apoio");
    s=once(s,"$('nav').innerHTML=titles.map((t,i)=>hiddenTabs.includes(i)?'':btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')).join('')","$('nav').innerHTML=(isManager?[0,1,2,6,3,4,5]:titles.map((_,i)=>i)).map(i=>{const t=titles[i];return hiddenTabs.includes(i)?'':btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')}).join('')","ordem das abas do gestor");
    s=once(s,"function mapaGestorPage(){if(editingHouse!==null)return managerHouses();return mapScreen()+apoioLista()}","function mapaGestorPage(){return mapScreen()}\nfunction apoioPage(){if(editingHouse!==null)return managerHouses();return heading('Abrigos','e apoio','Cadastre abrigos e defina a situa\u00e7\u00e3o dos locais que o cidad\u00e3o v\u00ea')+apoioLista()}","apoio fora do mapa");
    s=once(s,"case 'houseEdit':editingHouse=+b;","case 'houseEdit':if(isManager)page=6;editingHouse=+b;","cadastro na aba apoio");
    s=once(s,"abrir(r.origem);return}editingHouse=+b;spot=r||null;","abrir(r.origem);return}page=6;editingHouse=+b;spot=r||null;","editar na aba apoio");
    s=once(s,"<div class=\"tools\"><button type=\"button\" class=\"primary\" data-abrigo=\"${e(L.chave(p))}\" aria-haspopup=\"dialog\">Situa\u00e7\u00e3o do local</button></div></section>`}","<div class=\"tools\">${button('Gerenciar na aba Apoio','apoioLocal:'+picked,'primary','home')}</div></section>`}","cartao do mapa leva a aba apoio");
    s=once(s," case 'houseCancel':"," case 'apoioLocal':{const p=pointsAll[+b];if(p&&window.eloLocaisFora&&eloLocaisFora.procurar)eloLocaisFora.procurar(p);editingHouse=null;page=6;return render(true)}\n case 'houseCancel':","acao apoioLocal");
    s=once(s,'</head>',"<style id=\"eloApoioCss\">@media (min-width:1000px){html body #elo#elo #content[data-page=\"6\"]:has(#eloApoioTit){display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 20px;align-items:start}html body #elo#elo #content[data-page=\"6\"]:has(#eloApoioTit)>.title{grid-column:1/-1}}@media (max-width:420px){html body #elo#elo #nav .mini{font-size:11px;letter-spacing:-.01em}}@media (min-width:761px) and (max-width:1279px){html body #elo#elo #nav .long{display:none!important}html body #elo#elo #nav .mini{display:inline!important}}</style></head>",'layout aba apoio');
  }
  // entre 1000 e 1210 px o menu fica numa linha própria, abaixo do logo (como o protótipo já fazia até 1210 px)
  s=once(s,'</head>',"<style id=\"eloBarraMeio\">@media (min-width:1000px) and (max-width:1210px){html body #elo#elo header .frame.bar>#nav{grid-column:1/-1;grid-row:2;justify-self:stretch}html body #elo#elo header .frame.bar>:last-child{grid-column:3;grid-row:1}}html body #elo#elo a[href^=\"tel:\"]>b{white-space:nowrap}</style></head>",'menu em linha propria');
  // tela de computador (13/12): abas no centro do cabeçalho, alinhado ao conteúdo, e cada aba usando a largura
  s=once(s,"</head>","<style id=\"eloLayoutPc\">@media (min-width:761px){html body #elo#elo #content .singleColumn{margin-inline:auto}html body #elo#elo #content .dashboard{grid-template-columns:minmax(0,1fr)!important}}@media (min-width:1000px){html body #elo#elo header .frame.bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;max-width:1272px;margin-inline:auto;padding-inline:48px;box-sizing:border-box}html body #elo#elo header .frame.bar>.brand{justify-self:start}html body #elo#elo header .frame.bar>#nav{justify-self:center}html body #elo#elo header .frame.bar>:last-child{justify-self:end}html body #elo#elo #content .singleColumn{max-width:none}html body #elo#elo #content .dashboard>section.panel{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(320px,1fr);grid-template-rows:repeat(9,auto) 1fr;column-gap:0;row-gap:0;align-items:start}html body #elo#elo #content .dashboard>section.panel>*{grid-column:2;min-width:0}html body #elo#elo #content .dashboard>section.panel>.atlas{grid-column:1;grid-row:1 / -1;align-self:stretch;min-height:520px;border-right:1px solid var(--line)}html body #elo#elo #content[data-page=\"0\"] .homeLayout .riskArea{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(300px,1fr);gap:12px 24px;align-items:start}html body #elo#elo #content[data-page=\"0\"] .homeLayout .riskArea>.line{grid-column:1/-1}html body #elo#elo #content[data-page=\"0\"] .homeLayout .riskArea>.riskLado{grid-column:2}html body #elo#elo #content[data-page=\"3\"] .singleColumn{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:repeat(4,auto) 1fr;gap:16px 20px;align-items:start}html body #elo#elo #content[data-page=\"3\"] .singleColumn>*{grid-column:2;margin:0}html body #elo#elo #content[data-page=\"3\"] .singleColumn>:first-child{grid-column:1;grid-row:1 / -1}html body #elo#elo #content[data-page=\"4\"] .places{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:8px 12px}html body #elo#elo #content .houses{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:16px}html body #elo#elo #content[data-page=\"0\"]:has(#eloInmetBox){display:grid;grid-template-columns:minmax(0,1.5fr) minmax(320px,1fr);gap:0 20px;align-items:start}html body #elo#elo #content[data-page=\"0\"]:has(#eloInmetBox)>*{grid-column:1/-1}html body #elo#elo #content[data-page=\"0\"]:has(#eloInmetBox)>#board{grid-column:1;grid-row:2}html body #elo#elo #content[data-page=\"0\"]:has(#eloInmetBox)>#eloInmetBox{grid-column:2;grid-row:2}html body #elo#elo #content[data-page=\"1\"]>#board{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:12px 16px;align-items:start}html body #elo#elo #content[data-page=\"1\"]>#board>.line{grid-column:1/-1}html body #elo#elo #content[data-page=\"2\"]:has(#eloApoioTit){display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 20px;align-items:start}html body #elo#elo #content[data-page=\"2\"]:has(#eloApoioTit)>.title,html body #elo#elo #content[data-page=\"2\"]:has(#eloApoioTit)>.dashboard{grid-column:1/-1}}</style></head>",'layout de computador');
  s=once(s,"</head>","<style id=\"eloLocaisCss\">html body #elo .placeSub{display:block;margin:2px 0 0;color:var(--ink)}"+
    "html body #elo#elo button.alertaNivel{width:100%;justify-content:flex-start;text-align:left}"+
    "html body #elo .eloGuardado,html body #elo .rk-baixo{margin:6px 0 0}html body #elo .eloGuardado{color:var(--muted);font-size:.92em}"+
    "html body #elo .semSinal ul{margin:0;padding-left:1.2em;display:grid;gap:4px}html body #elo .inmetFonte{margin:2px 0 0;font-weight:600}html body #elo .alertaTexto{display:grid;gap:2px}html body #elo .inmetDepois{margin:2px 0 0;color:var(--muted)}html body #elo .alertaTexto p{margin:0}"+
    "html body #elo#elo button.alertaNivel.band3{background:#b81240!important;border-color:#b81240!important;color:#fff!important}"+
    "html body #elo#elo button.alertaNivel.band2{background:#a84108!important;border-color:#a84108!important;color:#fff!important}"+
    "html body #elo#elo button.alertaNivel:is(.band0,.band1){background:#f8c4be!important;border-color:#d9738b!important;color:#5c1430!important}</style></head>",'css locais e alertas');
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
// Camada "Histórico de alagamento" (geo.flood) vazia de propósito: os dados serão definidos depois.
// Para preencher, troque [] pela lista de caminhos SVG na projeção do mapa (x=(lon+52.477)*4340, y=(-31.635-lat)*5100).
{
  const i=idx.indexOf('"flood":['); if(i<0||idx.indexOf('"flood":[',i+1)>=0) throw new Error('geo.flood: esperava 1 ocorrência');
  let k=i+8,d=0; for(;k<idx.length;k++){const c=idx[k]; if(c==='"'){k++; while(idx[k]!=='"'){if(idx[k]==='\\')k++; k++} continue} if(c==='[')d++; else if(c===']'){d--; if(!d)break}}
  idx=idx.slice(0,i)+'"flood":[]'+idx.slice(k+1);
}
// Postos, igrejas e mercados (OpenStreetMap, dados/locais_osm.json) entram na lista de locais de referência.
{
  const f=new URL('./dados/locais_osm.json',import.meta.url);
  if(fs.existsSync(f)){
    const osm=JSON.parse(fs.readFileSync(f,'utf8')).locais;
    idx=once(idx,'points=[[','points=['+osm.map(l=>JSON.stringify(l)).join(',')+',[','locais osm');
  } else console.warn('aviso: dados/locais_osm.json não encontrado; sem postos, igrejas e mercados');
}
// Rua de cada local (endereço do IBGE mais próximo; dados/ruas_locais.json, gerado por dados/gerar_ruas_locais.py): 7º campo do ponto.
{
  const f=new URL('./dados/ruas_locais.json',import.meta.url);
  if(fs.existsSync(f)){
    const ruas=JSON.parse(fs.readFileSync(f,'utf8')).ruas||{};
    const i=idx.indexOf('points=[[')+7;
    let d=0,j=i,str=false,esc=false;
    for(;j<idx.length;j++){const c=idx[j];if(str){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')str=false;continue}if(c==='"')str=true;else if(c==='[')d++;else if(c===']'){d--;if(!d)break}}
    const pts=JSON.parse(idx.slice(i,j+1));
    let n=0;for(const p of pts){const r=ruas[Number(p[3]).toFixed(2)+','+Number(p[4]).toFixed(2)];if(r){p[6]=r;n++}}
    idx=idx.slice(0,i)+JSON.stringify(pts)+idx.slice(j+1);
    if(n<pts.length)console.warn('aviso: '+(pts.length-n)+' locais sem rua');
  } else console.warn('aviso: dados/ruas_locais.json não encontrado; locais sem rua');
}
// sem tema escuro: tira o botão e a troca de tema do lançador (preferência antiga de tema escuro é ignorada)
idx=once(idx,"<button type=\"button\" id=\"theme\" aria-pressed=\"false\" aria-label=\"Tema escuro\" title=\"Ativar tema escuro\"><svg class=\"sun\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><path d=\"M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5\"/></svg><svg class=\"moon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z\"/></svg></button>",'','sem botao tema (lancador)');
idx=once(idx," const size=doc.getElementById('readSize'),theme=doc.getElementById('theme')\n if(!size||!theme)return\n const dark=!!pref.dark,large=!!pref.large"," const size=doc.getElementById('readSize')\n if(!size)return\n const dark=false,large=!!pref.large",'tema sempre claro');
idx=once(idx," theme.setAttribute('aria-pressed',String(dark))\n theme.title=dark?'Ativar tema claro':'Ativar tema escuro'\n theme.setAttribute('aria-description',dark?'Tema escuro em uso. Toque para clarear.':'Tema claro em uso. Toque para escurecer.')\n",'','sem rotulos do tema');
idx=once(idx," doc.getElementById('theme').onclick=()=>flip('dark')\n",'','sem clique do tema');
idx=once(idx,'Registro local neste navegador','Alertas e locais publicados pela Defesa Civil','rodape');
idx=once(idx,"const label=['Aviso','Alerta moderado','Alerta severo','Alerta extremo'][q.severity]||'Aviso'","const label=['Gravidade não informada','Gravidade moderada','Gravidade severa','Gravidade extrema'][q.severity]||'Gravidade não informada'",'gravidade lancador');
// ---- PWA e APK (da branch do Diogo): instalar na tela inicial e abrir como app ----
// Manifesto, ícones e convite para instalar (js/instalar.js). js/config.js também no lançador: no APK ele traz
// window.ELO_APK. Sem tela de escolha de perfil (nem no site): abre direto no cidadão, em formato "app" no app
// instalado e em tela estreita, e "pc" no computador. O gestor entra pelo endereço: ?p=gestor (ou gestor-pc / gestor-app).
idx=once(idx,'<title>Elo Pelotas · Segurança e localização</title>',
  '<title>Elo Pelotas · Segurança e localização</title>'+
  '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icones/icone.svg" type="image/svg+xml">'+
  '<link rel="apple-touch-icon" href="icones/icone-180.png"><meta name="theme-color" content="#102b45">'+
  '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">'+
  '<meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="apple-mobile-web-app-title" content="SOS Pelotas">'+
  '<script src="js/config.js"></script><script src="js/instalar.js" defer></script><script src="js/seletor.js" defer></script>','pwa');
idx=once(idx,"navigator.serviceWorker.register('sw.js').catch(()=>{})\n</script></body></html>","navigator.serviceWorker.register('sw.js').catch(()=>{})\n// app instalado: pede ao navegador para não apagar os dados guardados quando faltar espaço\nif(navigator.storage&&navigator.storage.persist&&(window.ELO_APK===true||matchMedia('(display-mode: standalone)').matches))navigator.storage.persist().catch(()=>{})\n</script></body></html>",'armazenamento permanente');
// perfil: gestor só se o endereço pedir; qualquer outro valor (ou nenhum) abre o cidadão
// formato: o do endereço (-app / -pc); senão "app" no app instalado e em tela estreita, "pc" no computador
idx=once(idx,"get('p')||defaultStart\nif(inicio)openProfile(inicio)\n","get('p')||defaultStart||''\n"+
  "const papel=/^gestor/.test(inicio)?'gestor':'cidadao'\n"+
  "const formato=/-app$/.test(inicio)?'app':/-pc$/.test(inicio)?'pc':(window.ELO_APK===true||matchMedia('(display-mode: standalone)').matches||matchMedia('(max-width: 700px)').matches?'app':'pc')\n"+
  "openProfile(papel+'-'+formato)\n",'abre direto no cidadao');
idx=once(idx,'<div id="launch">','<div id="launch" hidden>','sem tela de escolha');
// App instalado (Android 15+ desenha por baixo das barras do sistema): o contêiner ganha margem do tamanho das
// barras. Dentro do iframe essas medidas chegam zeradas, por isso é aqui. Fora do app instalado, env() dá 0.
idx=once(idx,'</style></head><body>','#launch[hidden]{display:none!important}#view{box-sizing:border-box;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}</style></head><body>','margem das barras do sistema');
// Tema SOS Pelotas (branch "interface", Jonas Roy): só cores, logo e nome; o layout não muda.
// As cores vêm de tema-sos.json; as regras de cor e de logo ficam em public/sos.css.
{
  const t=JSON.parse(fs.readFileSync(new URL('./tema-sos.json',import.meta.url),'utf8'));
  const cores={...t.da_branch_interface,...t.complemento};
  const recolor=x=>x.replace(/#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b/g,c=>cores[c.toLowerCase()]||c);
  const nomes=[['Elo Pelotas · Cidadão','SOS Pelotas · Cidadão'],['Elo Segurança · Gestor','SOS Pelotas · Gestor'],['Elo Segurança','SOS Pelotas'],['ELO SEGURANÇA','SOS PELOTAS'],['Elo Pelotas','SOS Pelotas'],
    ['dentro do Elo','dentro do SOS Pelotas'],['Mantenha o Elo aberto','Mantenha o SOS Pelotas aberto'],["child.title='Elo '+label","child.title='SOS Pelotas '+label"],
    ["new Notification('Elo · '","new Notification('SOS Pelotas · '"],["document.title='Segurança e localização · Acesso'","document.title='SOS Pelotas · Acesso'"],
    ["document.title='Segurança e localização · '+label","document.title='SOS Pelotas · '+label"]];
  const logo='<img class="sos-logo" src="sos.svg" alt="SOS Pelotas" width="89" height="40">';
  const marca=(x,lanc)=>{
    for(const [a,b] of nomes)x=x.split(a).join(b);
    x=lanc?once(x,'<strong>EL<i aria-hidden="true"></i></strong> Pelotas',logo,'logo do lancador'):once(x,'<b>EL<i aria-hidden="true"></i></b><span class="brandName">Segurança</span>',logo,'logo');
    return once(x,'</head>','<link rel="stylesheet" href="sos.css"></head>','sos.css');
  };
  gestor=marca(recolor(gestor),false); morador=marca(recolor(morador),false); idx=marca(recolor(idx),true);
}
fs.mkdirSync(OUT+'/js',{recursive:true});
// Acessibilidade (WCAG 2.5.3): o nome do botão "A+" começa pelo texto visível, para quem usa comando de voz.
{const nomeA=t=>t.split('aria-label="Letras maiores"').join('aria-label="A+ letras maiores"').split('aria-label=\\"Letras maiores\\"').join('aria-label=\\"A+ letras maiores\\"'); idx=nomeA(idx); gestor=nomeA(gestor); morador=nomeA(morador);}
{const loc=t=>t.split('Localidade de Pelotas').join('Localização em Pelotas').replace(/Localidade/g,'Localização').replace(/localidade/g,'localização'); idx=loc(idx); gestor=loc(gestor); morador=loc(morador);}
fs.writeFileSync(OUT+'/index.html',idx); fs.writeFileSync(OUT+'/gestor.html',gestor); fs.writeFileSync(OUT+'/morador.html',morador);
for(const m of ['sync.js','situacao.js','minha-rua.js','chat.js','chamados.js','historico.js','impacto.js']){const p=OUT+'/js/'+m; if(!fs.existsSync(p)) fs.writeFileSync(p,`// ${m}: módulo do SOS Pelotas (a preencher). Registra funções em window.eloExt.afterRender.\n`)}
console.log('ok', {index:idx.length, gestor:gestor.length, morador:morador.length});

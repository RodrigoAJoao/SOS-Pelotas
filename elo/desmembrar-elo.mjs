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
           "const titles= isManager?['Situação','Mapa','Info','Apoio','Chatbot']:['Alertas','Mapa','Situação','Contatos','Abrigo'],navLabels=titles,hiddenTabs=isManager?[]:[2]",'titles');
  s=once(s,"const navIcons=isManager?['map','warn','home']","const navIcons=isManager?['warn','map','info','home','chat']",'navIcons');
  s=once(s,"$('nav').innerHTML=titles.map((t,i)=>btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')).join('')",
           "$('nav').innerHTML=titles.map((t,i)=>hiddenTabs.includes(i)?'':btn(navItem(i,t),'page:'+i,'',page===i?'aria-current=\"page\"':'')).join('')",'nav');
  // 2) conteúdo: página 0 do gestor vira o painel de situação; morador ganha o espaço "Sua rua" na página 0
  s=once(s,"$('content').innerHTML=(isManager?'':locationBar())+(isManager?[monitor,bulletinPage,managerHouses]:[home,mapScreen,report,contacts,shelterPage])[page]()",
           "$('content').innerHTML=(isManager?'':locationBar())+(isManager?[bulletinPage,chamadosPage,situacaoPage,managerHouses,chatPage]:[home,mapScreen,report,contacts,shelterPage])[page]()",'content');
  // 3) gancho depois de cada render + API mínima para os módulos
  s=once(s," if(scroll)window.scrollTo(0,0)\n}\nfunction go(n){",
           " if(scroll)window.scrollTo(0,0)\n eloHooks()\n}\nfunction situacaoPage(){return heading('Info','do painel','Chamados por ano e leituras ao vivo')+'<div id=\"eloSituacao\" class=\"stack\"></div>'}\nfunction chamadosPage(){return heading('Mapa','dos chamados','Pedidos de ajuda abertos, por bairro e prioridade')+'<div id=\"eloChamados\"></div>'}\nfunction chatPage(){return heading('Chatbot','do painel','Assistente em preparação')+'<div id=\"eloChat\"></div>'}\nfunction eloHooks(){const st={page,isManager,area,pointer,focus};for(const f of (window.eloExt&&window.eloExt.afterRender)||[]){try{f(st)}catch(e){console.error('elo módulo:',e)}}}\nfunction go(n){",'hook');
  s=once(s,"frameZone();render();before=signature()\n",
           "window.eloApp={isManager,geo,keys:{pubKey,houseKey},state:()=>({page,area,pointer,focus}),refresh:()=>{before='';refresh()},go,ic,setLoc:(c,p)=>setLoc(c,p)}\nframeZone();render();before=signature()\n",'api');
  // 4) módulos carregados antes do script principal
  const mods=['sync.js',...(role==='gestor'?['chamados.js','situacao.js','chat.js']:['historico.js'])].map(m=>`<script src="js/${m}"></script>`).join('');
  const css='<style>#elo .serviceChoice .tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:8px}'+
    'html body #elo#elo .serviceChoice .tools>button{width:100%;min-width:0;margin:0;height:auto;padding-inline:8px;line-height:1.25;font-size:min(var(--labelSize),4.2vw)}'+
    'html body #elo#elo section[aria-label="Telefones de emergência"] .numbers{margin-top:0}'+
    'html body #elo#elo section[aria-label="Telefones de emergência"] .numbers>a:first-child{padding-top:0}'+
    'html body #elo#elo .legend :is(.kindKey,.poiKey)::before{background:var(--k)!important;border-color:var(--k)!important}'+
    'html body #elo#elo .legend .kindKey::before{border-radius:50%}'+
    'html body #elo#elo .poiGroup{border-top:1px solid var(--line)}'+
    'html body #elo#elo .poiGroup>summary{display:flex;align-items:center;gap:8px;min-height:48px;cursor:pointer;font-weight:600}'+
    'html body #elo#elo .poiGroup>summary small{margin-left:auto;color:var(--muted);font-weight:400}'+
    'html body #elo#elo .poiDot{width:12px;height:12px;border-radius:3px;display:inline-block}'+
    'html body #elo#elo .waBtn{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 14px;margin-bottom:6px;border-radius:10px;background:#16723f;color:#fff;text-decoration:none;font-weight:600}'+
    'html body #elo#elo .waBtn small{display:block;font-weight:400;color:#fff!important;font-size:1em;margin-top:2px}'+
    'html body #elo#elo .waBtn b{background:#fff;color:#16723f;border-radius:999px;padding:6px 12px;white-space:nowrap}'+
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
  // gestor: a aba Situação é a de alertas; 4 abas; ícone do chat
  s=once(s,"heading('Alertas','da área','Horário de Pelotas · Boletins deste navegador')","heading('Situação','e alertas','Horário de Pelotas · Alertas publicados para a população')",'titulo alertas');
  s=once(s," water:'M2 7q3-3 6 0t6 0t7 0M2 12q3-3 6 0t6 0t7 0M2 17q3-3 6 0t6 0t7 0'\n}"," water:'M2 7q3-3 6 0t6 0t7 0M2 12q3-3 6 0t6 0t7 0M2 17q3-3 6 0t6 0t7 0',chat:'M4 5h16v11H9l-5 4z M8 9h8 M8 12h5'\n}",'icone chat');
  if(role==='gestor') s=once(s,"#elo{--tabs:3}","#elo{--tabs:5}",'tabs gestor');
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
  s=once(s,"zoom=1,center=[600,420],hist=false","zoom=1,center=[600,420],hist=true",'camada ligada');
  s=once(s,"${!mini&&hist?geo.flood.map(p=>`<path class=\"flood\" d=\"${p}\"/>`).join(''):''}","${!mini&&hist?'<g id=\"eloHistLayer\"></g>':''}",'camada do mapa');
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
  s=once(s,"Acesso adaptado</label> ${serviceFields(r)}","Acesso adaptado</label>","form sem servicos");
  s=once(s,"beds:+$('beds').value,used:+$('used').value,food:+$('food').value,water:+$('water').value,","beds:0,used:0,food:0,water:0,","salvar sem vagas");
  s=once(s," r.services=[...root.querySelectorAll('[name=services]:checked')].map(t=>services[+t.value])\n if(r.support){r.beds=0;r.used=0;if(r.type==='point'&&!r.services.length&&!r.food&&!r.water)return message('Indique ao menos um serviço, água ou refeições para este ponto.')}\n"," r.services=[]\n","salvar sem servicos");
  s=once(s,"\n const n=$('beds').valueAsNumber-$('used').valueAsNumber\n $('balance').textContent=Number.isNaN(n)?'Informe a capacidade e a ocupação.':n<0?'Ocupação acima do total de camas.':n+' camas livres'\n","\n","sem saldo de camas");
  s=once(s," for(const name of ['beds','used']){\n  $(name).closest('label').hidden=point;$(name).disabled=point\n }\n $('balance').hidden=point\n","","tipo sem camas");
  s=once(s,"function placesSection(){\n const z=zone(area),list=points.filter(p=>!z||p.code===area).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))\n return `<section class=\"panel box\"><div class=\"line\"><h2>Escolas e pontos de saúde</h2><small>${list.length} ${list.length===1?'local':'locais'}</small></div><p class=\"muted tight\">Locais de referência, sem confirmação de atendimento ou acolhimento. Toque para ver no mapa.</p>\n <div class=\"places\">${list.map(p=>`<button class=\"building\" data-do=\"site:${p.id}\"><span><strong>${e(p.name)}</strong><small>${p.kind}${z?'':' · '+e(locName(zone(p.code)))}</small></span>${ic('right',16)}</button>`).join('')||'<p>Nenhum local cadastrado na seleção.</p>'}</div></section>`\n}","const poiGroups=[['Postos de combustível',k=>k==='Posto de combustível'],['Igrejas',k=>k==='Igreja'],['Mercados',k=>k==='Mercado'],['Escolas',k=>k.startsWith('Escola')],['Saúde',k=>!k.startsWith('Escola')&&!['Posto de combustível','Igreja','Mercado'].includes(k)]]\nconst poiLook=k=>k==='Posto de combustível'?['#b4470b','P']:k==='Igreja'?['#2f5f9e','I']:k==='Mercado'?['#0b6f7d','M']:k.startsWith('Escola')?['#694879','']:['#087365','+']\nfunction placesSection(){\n const z=zone(area),list=points.filter(p=>!z||p.code===area).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))\n return `<section class=\"panel box stack\"><div class=\"line\"><h2>Outros locais de referência</h2><small>${list.length} ${list.length===1?'local':'locais'}</small></div><p class=\"muted tight\">Postos, igrejas, mercados, escolas e saúde${z?' nesta área':''}. Sem confirmação de atendimento ou acolhimento. Toque para ver no mapa.</p>\n ${poiGroups.map(([t,f])=>{const g=list.filter(p=>f(p.kind));return g.length?`<details class=\"poiGroup\"${z?' open':''}><summary><span class=\"poiDot\" style=\"background:${poiLook(g[0].kind)[0]}\"></span>${t}<small>${g.length}</small></summary><div class=\"places\">${g.map(p=>`<button class=\"building\" data-do=\"site:${p.id}\"><span><strong>${e(p.name)}</strong><small>${p.kind}${z?'':' · '+e(locName(zone(p.code)))}</small></span>${ic('right',16)}</button>`).join('')}</div></details>`:''}).join('')||'<p>Nenhum local cadastrado na seleção.</p>'}\n <small class=\"muted\">Postos, igrejas e mercados: © colaboradores do OpenStreetMap (ODbL).</small></section>`\n}","locais agrupados");
  s=once(s,"fill=\"${p.kind.startsWith('Escola')?'#694879':'#087365'}\"/>${p.kind.startsWith('Escola')?'':'<path stroke=\"white\" stroke-width=\"1.5\" d=\"M-3 0H3M0 -3V3\"/>'}","fill=\"${poiLook(p.kind)[0]}\"/>${poiLook(p.kind)[1]==='+'?'<path stroke=\"white\" stroke-width=\"1.5\" d=\"M-3 0H3M0 -3V3\"/>':poiLook(p.kind)[1]?`<text x=\"0\" y=\"0.4\" fill=\"#fff\" font-size=\"7.5\" font-weight=\"700\" text-anchor=\"middle\" dominant-baseline=\"middle\" style=\"pointer-events:none\">${poiLook(p.kind)[1]}</text>`:''}","marcador por tipo");
  s=once(s,">Escolas e pontos de saúde</label>",">Escolas, saúde e outros locais</label>","rotulo poi 2");
  s=once(s,"${hist?'<span class=\"historicKey\">Histórico de alagamento</span>':''}</div><p class=\"tight muted\">Lilás · área selecionada. Rosa · aviso. Laranja · alerta severo. Vermelho · alerta extremo.${hist?' Azul · histórico de alagamento.':''} Verde · abrigo com vagas. Roxo · ponto de apoio.${poi?' Quadrado roxo · escola. Quadrado verde · saúde.':''}</p></div>","${[...new Set(ranked('all').filter(r=>!z||z.code===r.code).map(kindOf))].map(k=>`<span class=\"kindKey\" style=\"--k:${placeColor[k]}\">${placeKinds[k].split(' · ')[0]}</span>`).join('')}${poi?poiGroups.filter(([t,f])=>points.some(p=>f(p.kind)&&(!z||p.code===z.code))).map(([t,f])=>`<span class=\"poiKey\" style=\"--k:${poiLook(points.find(p=>f(p.kind)).kind)[0]}\">${t}</span>`).join(''):''}</div>${hist?'<div id=\"eloHist\"></div>':''}</div>","legenda sem descricao");
  s=once(s,"const emergency=()=>`<section class=\"panel box\" aria-label=\"Telefones de emergência\">${hotline()}<a class=\"dc\" href=\"tel:+5553997007575\">Defesa Civil de Pelotas <strong>(53) 99700-7575</strong></a></section>`","const emergency=()=>`<section class=\"panel box\" aria-label=\"Telefones de emergência\"><a class=\"waBtn\" href=\"https://wa.me/5553997007575\" target=\"_blank\" rel=\"noopener noreferrer\"><span>WhatsApp da Defesa Civil de Pelotas<small>(53) 99700-7575</small></span><b>Preciso de atendimento</b></a>${hotline()}</section>`","whatsapp topo");
  s=once(s,"scale(${(p.id===picked?1.45:1)/s})","scale(${1/s})","poi escolhido igual");
  // sem tema escuro: tira o botão do sol/lua
  s=once(s,"<button type=\"button\" id=\"theme\" aria-pressed=\"false\" aria-label=\"Tema escuro\" title=\"Ativar tema escuro\"><svg class=\"sun\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><path d=\"M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5\"/></svg><svg class=\"moon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z\"/></svg></button>","","sem botao tema");
  // sem a descrição dos avisos do navegador (o status só aparece depois de ligar ou desligar)
  s=once(s,"<small id=\"notifyStatus\" role=\"status\">${bridge.wantsNotify()?'Avisos do navegador ativos com a página em segundo plano.':'Em navegadores compatíveis, mantenha a página aberta para receber avisos em segundo plano.'} O HTML não recebe alertas oficiais automaticamente.</small>","<small id=\"notifyStatus\" role=\"status\"></small>","sem descricao avisos");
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
// sem tema escuro: tira o botão e a troca de tema do lançador (preferência antiga de tema escuro é ignorada)
idx=once(idx,"<button type=\"button\" id=\"theme\" aria-pressed=\"false\" aria-label=\"Tema escuro\" title=\"Ativar tema escuro\"><svg class=\"sun\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><path d=\"M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5\"/></svg><svg class=\"moon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z\"/></svg></button>",'','sem botao tema (lancador)');
idx=once(idx," const size=doc.getElementById('readSize'),theme=doc.getElementById('theme')\n if(!size||!theme)return\n const dark=!!pref.dark,large=!!pref.large"," const size=doc.getElementById('readSize')\n if(!size)return\n const dark=false,large=!!pref.large",'tema sempre claro');
idx=once(idx," theme.setAttribute('aria-pressed',String(dark))\n theme.title=dark?'Ativar tema claro':'Ativar tema escuro'\n theme.setAttribute('aria-description',dark?'Tema escuro em uso. Toque para clarear.':'Tema claro em uso. Toque para escurecer.')\n",'','sem rotulos do tema');
idx=once(idx," doc.getElementById('theme').onclick=()=>flip('dark')\n",'','sem clique do tema');
fs.mkdirSync(OUT+'/js',{recursive:true});
fs.writeFileSync(OUT+'/index.html',idx); fs.writeFileSync(OUT+'/gestor.html',gestor); fs.writeFileSync(OUT+'/morador.html',morador);
for(const m of ['sync.js','situacao.js','minha-rua.js','chat.js','chamados.js','historico.js']){const p=OUT+'/js/'+m; if(!fs.existsSync(p)) fs.writeFileSync(p,`// ${m}: módulo do Elo (a preencher). Registra funções em window.eloExt.afterRender.\n`)}
console.log('ok', {index:idx.length, gestor:gestor.length, morador:morador.length});

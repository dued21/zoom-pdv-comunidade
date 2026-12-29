'use strict';
(() => {
  const t = (pt,en) => idiomaPdv === 'en' ? en : pt;
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\+/g,'plus').replace(/[^a-z0-9]/g,'');
  function chave(s) {
    return norm(s).replace(/^appleiphone/,'iphone').replace(/^ip(?=\d|xr|xs)/,'iphone')
      .replace(/^(iphone\d+)pm$/,'$1promax').replace(/^(rn|rmnote)(?=\d)/,'redminote')
      .replace(/^pc(?=[a-z]\d)/,'poco').replace(/^xiaomi(?=redmi|poco)/,'')
      .replace(/^motorola(moto)?(?=[ge]\d)/,'').replace(/^moto(?=[ge]\d)/,'')
      .replace(/^(samsung)?galaxy/,'').replace(/^samsung(?=[ams]\d)/,'');
  }
  const ordem = ['A','B','T','N'];
  const nivel = n => [
    t('Fabricante','Manufacturer'),t('Catálogo','Catalog'),t('Testar encaixe','Check fit'),t('Sem equivalência localizada','No match listed')
  ][ordem.indexOf(n)];
  const selo = n => `<span class="cp-tag cp-${n}">${n} · ${nivel(n)}</span>`;
  function indexar({models,groups}) {
    const mapa = new Map();
    for (const g of groups) {
      if(!/^C\d{3,5}$/.test(g.id) || mapa.has(g.id) || !['A','B','T'].includes(g.grade) ||
          !Array.isArray(g.evidence) || !g.models.every(x=>typeof x==='string')) throw Error();
      mapa.set(g.id,g);
    }
    const lista = models.map((m,i)=>{
      if(typeof m.model!=='string' || typeof m.brand!=='string' || !ordem.includes(m.status) ||
        !m.groups.every(id=>mapa.get(id)?.models.some(s=>norm(s)===norm(m.model)))) throw Error();
      return {...m,i,k:chave(m.model),completo:norm(m.model)};
    });
    return {lista,mapa,marcas:[...new Set(lista.map(m=>m.brand))].sort()};
  }
  let base=null, q='', marca='', filtro='', sel=-1, limite=36;
  if (typeof CAPINHAS_LOJA !== 'undefined') base=indexar(CAPINHAS_LOJA);
  else { try { base=indexar(JSON.parse(localStorage.getItem('pdv-capinhas-v1'))); } catch {} }
  function procurar(){
    const k=chave(q), inteiro=norm(q), codigo=/^c\d{3,5}$/i.test(q.trim());
    const itens=[];
    for(const m of base.lista) {
      if(marca && m.brand!==marca || filtro && !m.groups.some(id=>base.mapa.get(id).grade===filtro) && !(filtro==='N'&&!m.groups.length)) continue;
      let peso=0;
      if(codigo) {
        const grupo=base.mapa.get(q.trim().toUpperCase());
        if(!grupo||!m.groups.includes(grupo.id)||(filtro&&grupo.grade!==filtro)) continue;
      } else if(inteiro) {
        if(m.completo===inteiro) peso=0;
        else if(k && m.k===k) peso=1;
        else if(k && m.k.startsWith(k)) peso=2;
        else if(m.completo.includes(inteiro)||k && m.k.includes(k)) peso=3;
        else if(norm(m.brand).includes(inteiro)) peso=4;
        else continue;
      }
      itens.push({m,peso});
    }
    return itens.sort((a,b)=>a.peso-b.peso || ordem.indexOf(a.m.status)-ordem.indexOf(b.m.status)).map(x=>x.m);
  }
  function fonte(e){
    const url=String(e.source||'');
    const link=/^https?:\/\//i.test(url)?`<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${t('Ver fonte','View source')} ↗</a>`:'';
    return `<div class="cp-fonte"><b>${esc(e.type)}</b> ${link}<div class="muted">${esc(e.notes)}</div></div>`;
  }
  function detalhe(m) {
    if(!m) return '';
    const grupos=m.groups.map(id=>base.mapa.get(id)).filter(g=>
      (!filtro||g.grade===filtro) && (!/^c\d{3,5}$/i.test(q.trim())||g.id===q.trim().toUpperCase()));
    return `<div class="card cp-info"><small class="muted">${esc(m.brand)}</small><h2>${esc(m.model)}</h2>
      ${!grupos.length?selo('N')+`<p>${t('O guia não indica outro molde. Isso não comprova incompatibilidade. Confira a capa específica para este aparelho.','No alternative is listed. This does not rule out a fit. Check the exact case.')}</p>`:
        `<p class="muted">${t('As indicações valem para o molde citado. Confira câmera, botões e conectores antes de vender.','Matches apply to the listed mold. Check cameras, buttons and ports before selling.')}</p>`}
      ${grupos.map(g=>`<section><b>${g.id}</b> ${selo(g.grade)}
        <div class="cp-pares">${g.models.filter(n=>norm(n)!==norm(m.model)).map(n=>{
          const par=base.lista.find(x=>x.groups.includes(g.id)&&norm(x.model)===norm(n));
          return par?`<button class="btn sm" data-par="${par.i}">${esc(par.model)} ↗</button>`:esc(n);
        }).join('')}</div>
        ${g.evidence.slice(0,1).map(fonte).join('')}
        ${g.evidence.length>1?`<details><summary>${t('Mais fontes','More sources')} (${g.evidence.length-1})</summary>${g.evidence.slice(1).map(fonte).join('')}</details>`:''}</section>`).join('')}</div>`;
  }
  function resultados(){
    const lista=procurar();
    if(!lista.some(m=>m.i===sel)) sel=lista[0]?.i??-1;
    return `<div id="cp-detalhe">${detalhe(base.lista[sel])}</div>
      <div class="card cp-lista"><b>${lista.length} ${lista.length===1?t('modelo','model'):t('modelos','models')}</b>
      ${!lista.length?`<p>${t('Nenhum modelo encontrado. Confira a versão ou limpe os filtros.','No results. Check the version or clear filters.')}</p>`:''}
      ${lista.slice(0,limite).map(m=>`<button class="cp-op" data-cp="${m.i}" aria-pressed="${m.i===sel}"><strong>${esc(m.model)}</strong><small>${esc(m.groups.join(' · '))}</small>${selo(m.status)}</button>`).join('')}
      ${lista.length>limite?`<button class="btn" id="cp-mais">${t('Mostrar mais','Show more')}</button>`:''}</div>`;
  }
  VIEWS.capinhas={
    title:'Capinhas Compatíveis',
    render(){
      const importar=typeof CAPINHAS_LOJA==='undefined'?`<label class="btn sm">${t('Importar base JSON','Import JSON file')}<input type="file" hidden id="cp-arquivo" accept=".json"></label>`:'';
      if(!base) return `<div class="card"><h3>${t('Guia de capinhas','Case guide')}</h3><p>${t('Selecione o JSON de modelos e grupos. A base fica neste navegador.','Choose a models and groups JSON file. Data stays in this browser.')}</p>${importar}</div>`;
      return `<div class="cp-guia"><div class="card"><div class="cp-top"><b>${base.lista.length} ${t('modelos','models')} · ${base.mapa.size} ${t('grupos','groups')}</b>${importar}</div>
      <div class="cp-bar"><input class="input" id="cp-q" type="search" aria-label="${t('Buscar modelo','Search model')}" placeholder="Ex. IP 13 PM, G22, RN13, C001" value="${esc(q)}">
      <select class="input" id="cp-marca" aria-label="${t('Marca','Brand')}"><option value="">${t('Todas as marcas','All brands')}</option>${base.marcas.map(b=>`<option ${marca===b?'selected':''}>${esc(b)}</option>`).join('')}</select>
      <select class="input" id="cp-filtro" aria-label="${t('Indicação','Evidence')}"><option value="">${t('Todas as indicações','All levels')}</option>${ordem.map(n=>`<option value="${n}" ${filtro===n?'selected':''}>${nivel(n)}</option>`).join('')}</select>
      <button id="cp-limpar" class="btn">${t('Limpar','Clear')}</button></div></div>
      <div id="cp-grid">${resultados()}</div></div>`;
    },
    mount(){
      const arquivo=$('#cp-arquivo');
      if(arquivo) arquivo.onchange=async()=>{
        try {
          const f=arquivo.files[0]; if(!f)return;
          if(f.size>4000000) throw Error();
          const txt=await f.text(), nova=indexar(JSON.parse(txt));
          localStorage.setItem('pdv-capinhas-v1',txt);
          base=nova; q=marca=filtro='';sel=-1;limite=36;render();
        }catch {toast(t('Confira o arquivo JSON e o espaço disponível.','Check JSON file and available storage.'),'bad');}
      };
      if(!base) return;
      const grid=$('#cp-grid'), busca=$('#cp-q');
      const atualizar=()=>{sel=-1;limite=36;grid.innerHTML=resultados();};
      busca.oninput=()=>{q=busca.value;atualizar();};
      $('#cp-marca').onchange=e=>{marca=e.target.value;atualizar();};
      $('#cp-filtro').onchange=e=>{filtro=e.target.value;atualizar();};
      $('#cp-limpar').onclick=()=>{q=marca=filtro='';sel=-1;limite=36;render();$('#cp-q').focus();};
      grid.onclick=e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.id==='cp-mais'){limite+=36;grid.innerHTML=resultados();return;}
        if(b.dataset.par!==undefined){
          sel=+b.dataset.par; q=base.lista[sel].model;marca=filtro='';limite=36;render();
        }else if(b.dataset.cp!==undefined){
          sel=+b.dataset.cp;
          grid.querySelectorAll('[data-cp]').forEach(x=>x.setAttribute('aria-pressed',String(+x.dataset.cp===sel)));
          $('#cp-detalhe').innerHTML=detalhe(base.lista[sel]);
        }else return;
        $('#cp-detalhe').scrollIntoView({block:'nearest'});
      };
    }
  };
})();

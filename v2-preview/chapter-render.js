'use strict';
// Render an allow-listed text format, never execute stored HTML.
window.YDChapter=(()=>{
  const fonts=new Set(['serif','sans','book','mono']);
  const sizes=new Set(['16','18','20','22','24','26','28','30']);
  const tags={b:'strong',i:'em',u:'u',s:'s',h2:'h2',h3:'h3',center:'div',right:'div',quote:'blockquote'};
  const pathOK=p=>typeof p==='string'&&/^media\/[a-zA-Z0-9_-]+-[a-f0-9]{24}\.(jpg|png|webp|mp4|webm)$/.test(p);
  function render(root,chapter,options={}){
    root.replaceChildren();
    root.classList.add('yd-chapter');
    for(const n of [...root.classList])if(n.startsWith('yd-font-')||n.startsWith('yd-size-'))root.classList.remove(n);
    const font=fonts.has(chapter.font)?chapter.font:'serif',size=sizes.has(String(chapter.size))?String(chapter.size):'20';
    root.classList.add('yd-font-'+font,'yd-size-'+size);
    const raw=String(chapter.content??'');
    if(chapter.format!=='rich-v1'){root.textContent=raw;return}
    const media=new Map((Array.isArray(chapter.media)?chapter.media:[]).filter(x=>x&&typeof x==='object').map(x=>[x.id,x]));
    const token=/\[\[media:([a-zA-Z0-9_-]{1,100})\]\]|\[(\/?)(b|i|u|s|h2|h3|center|right|quote|font=(?:serif|sans|book|mono)|size=(?:16|18|20|22|24|26|28|30)|font|size)\]/g;
    const stack=[{name:'root',node:root}];let pos=0,m,count=0;
    const current=()=>stack.at(-1).node;
    function appendText(t){if(t)current().append(document.createTextNode(t))}
    while((m=token.exec(raw))){
      if(++count>20000){appendText(raw.slice(pos));return}
      appendText(raw.slice(pos,m.index));pos=token.lastIndex;
      if(m[1]){
        const item=media.get(m[1]);let url='';
        if(item&&options.local&&typeof item.pending==='string'&&/^data:(image\/(?:png|jpeg|webp)|video\/(?:mp4|webm));base64,[A-Za-z0-9+/=]+$/.test(item.pending))url=item.pending;
        else if(item&&typeof item.signed==='string'){try{const u=new URL(item.signed),base=new URL(window.YD_CONFIG.url);if(u.origin===base.origin&&u.pathname.startsWith('/storage/v1/object/sign/yd-private/'))url=u.href}catch{}}
        else if(item&&options.local&&pathOK(item.src))url=(options.base||'')+item.src;
        if(!url||!['image','video'].includes(item?.kind)){appendText('[Tệp chưa có]');continue}
        const figure=document.createElement('figure');figure.className='yd-media';
        const el=document.createElement(item.kind==='video'?'video':'img');
        if(item.kind==='video'){el.controls=true;el.preload='metadata';el.playsInline=true;el.setAttribute('aria-label',item.alt||'Video minh họa')}
        else{el.alt=item.alt||'Ảnh minh họa';el.loading='lazy'}
        el.src=url;figure.append(el);
        if(item.alt){const cap=document.createElement('figcaption');cap.textContent=item.alt;figure.append(cap)}
        current().append(figure);continue
      }
      const rawTag=m[3],name=rawTag.split('=')[0];
      if(m[2]){if(stack.length>1&&stack.at(-1).name===name&&rawTag===name)stack.pop();else appendText(m[0]);continue}
      if(stack.length>=32){appendText(m[0]);continue}
      let el;
      if(rawTag.startsWith('font=')||rawTag.startsWith('size=')){el=document.createElement('span');el.className='yd-'+rawTag.replace('=','-')}
      else if(Object.hasOwn(tags,rawTag)){el=document.createElement(tags[rawTag]);if(['center','right'].includes(rawTag))el.className='yd-align-'+rawTag}
      else{appendText(m[0]);continue}
      current().append(el);stack.push({name,node:el});
    }
    appendText(raw.slice(pos));
  }
  return {render};
})();

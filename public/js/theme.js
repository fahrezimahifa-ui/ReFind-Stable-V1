(function () {
  'use strict';
  const root=document.documentElement,themeKey='refind-theme',motionKey='refind-motion';
  const system=matchMedia('(prefers-color-scheme: dark)'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const transparency=matchMedia('(prefers-reduced-transparency: reduce)'),forced=matchMedia('(forced-colors: active)');
  const pageEntryKey='refind-page-entry',loggedOutKey='refind-logged-out',countsKey='refind-counts',refsKey='refind-refs-v1';
  const destinations=new Set(['/', '/index.html', '/browse.html', '/item.html', '/report.html',
    '/claim.html', '/my-reports.html', '/admin.html', '/history.html', '/notifications.html',
    '/profile.html', '/settings.html']);
  const entryLifetime=2000,hasViewTransitions='CSSViewTransitionRule' in window;
  // Opt into cross-document View Transitions in <head> before late stylesheets arrive on single-threaded php -S.
  if(hasViewTransitions&&'adoptedStyleSheets' in document){
    try{const vtSheet=new CSSStyleSheet();vtSheet.replaceSync('@media(prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}');document.adoptedStyleSheets=[...document.adoptedStyleSheets,vtSheet];}catch(_){}
  }
  if(hasViewTransitions){
    window.addEventListener('pagereveal',event=>{if(event.viewTransition){root.dataset.vtActive='';event.viewTransition.finished.finally(()=>{delete root.dataset.vtActive;});}});
  }
  let pageEntryIntent=null,logoutIntentAt=0;

  function pageLocation(url){return url.pathname+url.search;}
  function rememberPageEntry(href){
    pageEntryIntent=null;
    if(hasViewTransitions||devicePaused()||document.body?.dataset.requiresAuth!=='true')return;
    const from=new URL(location.href),to=new URL(href,from);
    if(to.origin!==from.origin||to.hash||!destinations.has(to.pathname.toLowerCase())||
       pageLocation(from)===pageLocation(to))return;
    pageEntryIntent={from:pageLocation(from),to:pageLocation(to),expires:Date.now()+entryLifetime};
  }
  function consumePageEntry(){
    try{
      const raw=sessionStorage.getItem(pageEntryKey);
      sessionStorage.removeItem(pageEntryKey);
      if(hasViewTransitions||!raw||devicePaused()||document.hidden)return;
      const navigation=performance.getEntriesByType('navigation')[0];
      if(navigation?.type!=='navigate'||navigation.redirectCount||!document.referrer)return;
      const intent=JSON.parse(raw);
      const from=new URL(document.referrer),to=new URL(location.href);
      if(Number.isFinite(intent?.expires)&&intent.expires>=Date.now()&&from.origin===to.origin&&
         !to.hash&&intent.from===pageLocation(from)&&intent.to===pageLocation(to)){
        root.dataset.pageEntry='';
      }
    }catch(_){}
  }
  function finishPageEntry(){delete root.dataset.pageEntry;}
  consumePageEntry();
  window.addEventListener('click',event=>{
    pageEntryIntent=null;
    if(event.target instanceof Element&&event.target.closest('[data-logout]')){logoutIntentAt=Date.now();return;}
    logoutIntentAt=0;
    if(!event.isTrusted||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||
       event.shiftKey||event.altKey||!(event.target instanceof Element))return;
    const link=event.target.closest('a[href]');
    if(!link||link.matches('[download],.navigation-action--back')||
       (link.target&&link.target.toLowerCase()!=='_self'))return;
    rememberPageEntry(link.href);
  });
  // A canceled native navigation has no pagehide, so it never hands over its intent.
  window.addEventListener('pagehide',()=>{
    try{
      if(logoutIntentAt&&Date.now()-logoutIntentAt<15000){
        sessionStorage.setItem(loggedOutKey,'1');
        sessionStorage.removeItem(countsKey);
        sessionStorage.removeItem(refsKey);
      }
      if(pageEntryIntent&&pageEntryIntent.expires>=Date.now()){
        sessionStorage.setItem(pageEntryKey,JSON.stringify(pageEntryIntent));
      }
    }catch(_){}
    logoutIntentAt=0;
    pageEntryIntent=null;
    finishPageEntry();
  });
  if(root.hasAttribute('data-page-entry')){
    document.addEventListener('animationend',event=>{
      if(event.animationName.startsWith('refind-page-enter-'))finishPageEntry();
    });
    document.addEventListener('DOMContentLoaded',()=>{
      // Home reveals its signed-in panel after auth readiness.
      const wait=document.body?.dataset.page==='home'?entryLifetime:350;
      setTimeout(finishPageEntry,wait);
    },{once:true});
  }

  function stored(key){try{return localStorage.getItem(key);}catch(_){return null;}}
  function validTheme(value){return value==='light'||value==='dark'?value:null;}
  let preference=validTheme(stored(themeKey)),motion=stored(motionKey)==='on';
  function effective(){return preference||(system.matches?'dark':'light');}
  function devicePaused(){return reduced.matches||transparency.matches||forced.matches;}
  function motionEffective(){return motion&&!devicePaused()&&!document.hidden;}
  function motionDescription(){
    if(reduced.matches)return 'Paused to follow your device’s reduced-motion setting.';
    if(transparency.matches||forced.matches)return 'Paused to follow your device’s display settings.';
    if(!motion)return 'Background motion is paused.';
    if(document.hidden)return 'Paused while this tab is inactive.';
    return 'Slow background flow is on.';
  }
  function render(){
    const theme=effective();root.dataset.theme=theme;root.dataset.bsTheme=theme;root.style.colorScheme=theme;
    root.dataset.motion=motionEffective()?'running':'paused';
    document.querySelectorAll('[name="appearance-theme"]').forEach(input=>input.checked=input.value===(preference||'system'));
    const select=document.getElementById('theme-preference');if(select)select.value=preference||'system';
    document.querySelectorAll('[data-motion-choice]').forEach(input=>{input.checked=devicePaused()?false:motion;input.disabled=devicePaused();});
    document.querySelectorAll('[data-motion-status]').forEach(element=>element.textContent=motionDescription());
    const description=document.getElementById('appearance-current');
    if(description)description.textContent=(preference?'Using ':'Following your device: ')+theme+' mode.';
  }
  function announce(message){const status=document.getElementById('theme-status');if(status)status.textContent=message;}
  function setPreference(value){
    const prevTheme=effective();
    preference=validTheme(value);
    try{if(preference)localStorage.setItem(themeKey,preference);else localStorage.removeItem(themeKey);}catch(_){}
    const nextTheme=effective(),message=(preference?'':'Following your device. ')+(nextTheme==='dark'?'Dark mode enabled.':'Light mode enabled.');
    if(nextTheme!==prevTheme&&!reduced.matches&&typeof document.startViewTransition==='function'){
      root.dataset.themeTransition='';
      try{
        const vt=document.startViewTransition(()=>{render();announce(message);});
        vt.finished.finally(()=>{delete root.dataset.themeTransition;});
        return;
      }catch(_){delete root.dataset.themeTransition;}
    }
    render();announce(message);
  }
  function setMotion(value){motion=value===true;try{localStorage.setItem(motionKey,motion?'on':'off');}catch(_){}render();announce(motionDescription());}
  render();
  system.addEventListener('change',render);
  [reduced,transparency,forced].forEach(query=>query.addEventListener('change',render));
  document.addEventListener('visibilitychange',render);
  window.addEventListener('storage',event=>{
    if(event.key===themeKey||event.key===null)preference=event.key===null?null:validTheme(event.newValue);
    if(event.key===motionKey||event.key===null)motion=event.key===null?false:event.newValue==='on';
    if(event.key===themeKey||event.key===motionKey||event.key===null)render();
  });
  function positionHeaderPopup(panel,toggle){
    const viewport=window.visualViewport,offsetX=viewport?.offsetLeft||0,offsetY=viewport?.offsetTop||0;
    const availableWidth=viewport?.width||innerWidth,availableHeight=viewport?.height||innerHeight;
    const box=toggle.getBoundingClientRect(),header=document.querySelector('.app-header')?.getBoundingClientRect();
    const width=panel.offsetWidth||panel.getBoundingClientRect().width;
    const top=Math.max(offsetY,box.bottom,header?.bottom||0)+12;
    panel.style.left=Math.max(offsetX+18,Math.min(offsetX+availableWidth-width-18,box.right-width))+'px';
    panel.style.top=top+'px';
    panel.style.maxHeight=Math.max(44,offsetY+availableHeight-top-16)+'px';
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const toggle=document.getElementById('appearance-toggle'),panel=document.getElementById('appearance-panel');
    function position(){
      if(!panel?.open||!toggle)return;
      positionHeaderPopup(panel,toggle);
    }
    function close(focus=false){if(!panel?.open)return;panel.close();toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus({preventScroll:true});}
    function open(){
      if(!panel||!toggle)return;
      window.ReFindShell?.setNavigation(false);
      panel.show();toggle.setAttribute('aria-expanded','true');position();
      panel.querySelector('input[name="appearance-theme"]:checked')?.focus({preventScroll:true});
    }
    toggle?.addEventListener('click',()=>panel.open?close(true):open());
    toggle?.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();open();}});
    panel?.addEventListener('close',()=>toggle.setAttribute('aria-expanded','false'));
    panel?.querySelector('[data-close-appearance]')?.addEventListener('click',()=>close(true));
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&panel?.open){event.preventDefault();event.stopPropagation();close(true);}},true);
    document.addEventListener('pointerdown',event=>{if(panel?.open&&!panel.contains(event.target)&&!toggle.contains(event.target))close();});
    document.addEventListener('focusin',event=>{if(panel?.open&&!panel.contains(event.target)&&!toggle.contains(event.target))close();});
    window.addEventListener('resize',position);window.addEventListener('scroll',position,{passive:true});window.visualViewport?.addEventListener('resize',position);
    document.querySelectorAll('[name="appearance-theme"]').forEach(input=>input.addEventListener('change',()=>{if(input.checked)setPreference(input.value);}));
    document.getElementById('theme-preference')?.addEventListener('change',event=>setPreference(event.target.value));
    document.querySelectorAll('[data-motion-choice]').forEach(input=>input.addEventListener('change',()=>setMotion(input.checked)));
    render();
    initTabPills();
    initToast();
    initCountPulse();
  });
  function initCountPulse(){
    const page=document.body?.dataset.page||'';
    if(page==='login'||page==='register'){try{sessionStorage.removeItem(countsKey);sessionStorage.removeItem(refsKey);}catch(_){}return;}
    function pulseEl(el){
      if(reduced.matches||!el||el.hidden)return;
      el.classList.remove('is-count-pulse');void el.offsetWidth;
      el.classList.add('is-count-pulse');
      el.addEventListener('animationend',()=>el.classList.remove('is-count-pulse'),{once:true});
    }
    function checkCount(key,value,els){
      if(value===null||value===undefined||value==='')return;
      const str=String(value);let map={};
      try{map=JSON.parse(sessionStorage.getItem(countsKey)||'{}')||{};}catch(_){}
      const hasPrev=Object.prototype.hasOwnProperty.call(map,key),prev=map[key];
      map[key]=str;
      try{sessionStorage.setItem(countsKey,JSON.stringify(map));}catch(_){}
      if(hasPrev&&prev!==str)els.forEach(pulseEl);
    }
    const navUnread=document.getElementById('nav-unread'),menuUnread=document.getElementById('menu-unread');
    const shellBadges=[navUnread,menuUnread].filter(Boolean);
    if(shellBadges.length){
      const readShell=()=>checkCount('shell-unread',(navUnread||menuUnread).getAttribute('data-count'),shellBadges);
      const signedIn=!(document.getElementById('account-disclosure')?.hidden);
      if(signedIn)readShell();
      new MutationObserver(readShell).observe(navUnread||menuUnread,{attributes:true,attributeFilter:['data-count']});
    }
    document.querySelectorAll('.tab-count,.bm-tab-badge').forEach((el,idx)=>{
      const isBm=el.classList.contains('bm-tab-badge');
      const key=(isBm?'bm:':'tab:')+(el.dataset.tabCount||el.id||idx);
      const read=()=>{
        if(isBm&&el.hidden)return;
        const m=(el.textContent||'').trim().match(/^\d+/);
        if(m)checkCount(key,m[0],[el]);
      };
      new MutationObserver(read).observe(el,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
      read();
    });
  }
  function initToast(){
    const el=document.getElementById('shell-feedback');
    if(!el)return;
    const DURATION=4000;
    let hideTimer=0,fadeTimer=0,remaining=DURATION,startedAt=0,hovered=false,focused=false;
    function clearTimers(){clearTimeout(hideTimer);clearTimeout(fadeTimer);hideTimer=fadeTimer=0;}
    function mutateOwn(fn){fn();mo.takeRecords();}
    function hideNow(){
      clearTimers();
      if(el.hidden)return;
      if(reduced.matches){mutateOwn(()=>{el.classList.remove('is-hiding');el.hidden=true;});return;}
      mutateOwn(()=>el.classList.add('is-hiding'));
      fadeTimer=setTimeout(()=>{fadeTimer=0;if(!el.classList.contains('is-hiding'))return;mutateOwn(()=>{el.hidden=true;el.classList.remove('is-hiding');});},180);
    }
    function arm(ms){
      clearTimers();
      if(el.hidden||!el.classList.contains('success')||hovered||focused)return;
      remaining=Math.max(0,ms);startedAt=Date.now();
      hideTimer=setTimeout(hideNow,remaining);
    }
    function pause(){
      if(!hideTimer)return;
      remaining=Math.max(300,remaining-(Date.now()-startedAt));
      clearTimers();
    }
    function sync(){
      clearTimers();
      if(el.classList.contains('is-hiding'))mutateOwn(()=>el.classList.remove('is-hiding'));
      if(el.hidden){remaining=DURATION;return;}
      if(el.classList.contains('success')){remaining=DURATION;arm(remaining);}
    }
    el.addEventListener('pointerenter',()=>{hovered=true;pause();});
    el.addEventListener('pointerleave',()=>{hovered=false;if(!focused)arm(remaining);});
    el.addEventListener('focusin',()=>{focused=true;pause();});
    el.addEventListener('focusout',()=>{focused=false;if(!hovered)arm(remaining);});
    const mo=new MutationObserver(sync);
    mo.observe(el,{attributes:true,attributeFilter:['hidden','class'],childList:true,characterData:true,subtree:true});
    sync();
  }
  function initTabPills(){
    const sel='.type-tabs,#bm-report-type,.photo-search-toggle',bound=new WeakSet();
    let lastPhotoToggle=null;
    function attach(group){
      if(!(group instanceof Element)||bound.has(group))return;
      bound.add(group);
      const pill=document.createElement('span');
      pill.className='tab-pill';pill.setAttribute('aria-hidden','true');pill.hidden=true;
      group.classList.add('has-tab-pill');group.append(pill);
      let placed=false,lastBox='',raf=0;
      const isPhotoToggle=group.classList.contains('photo-search-toggle');
      function apply(x,y,w,h){
        const key=x.toFixed(2)+','+y.toFixed(2)+','+w.toFixed(2)+','+h.toFixed(2);
        if(key===lastBox&&!pill.hidden)return;
        lastBox=key;
        pill.style.transform='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0)';
        pill.style.width=w.toFixed(2)+'px';pill.style.height=h.toFixed(2)+'px';pill.hidden=false;
      }
      function place(animate){
        const active=group.querySelector('button.active,button[aria-pressed="true"]');
        if(!active||!group.offsetWidth||!group.offsetHeight){
          pill.hidden=true;placed=false;lastBox='';group.classList.remove('is-tab-pill-ready');return;
        }
        const cr=group.getBoundingClientRect(),br=active.getBoundingClientRect();
        const x=br.left-cr.left-group.clientLeft,y=br.top-cr.top-group.clientTop,w=br.width,h=br.height;
        const label=active.textContent.trim();
        if(!placed&&isPhotoToggle&&lastPhotoToggle&&Date.now()-lastPhotoToggle.at<500&&lastPhotoToggle.label!==label&&!reduced.matches){
          group.classList.remove('is-tab-pill-ready');
          apply(lastPhotoToggle.x,lastPhotoToggle.y,lastPhotoToggle.w,lastPhotoToggle.h);
          void pill.offsetWidth;
          group.classList.add('is-tab-pill-ready');
          apply(x,y,w,h);placed=true;
        }else if(!animate||!placed||reduced.matches){
          group.classList.remove('is-tab-pill-ready');
          apply(x,y,w,h);placed=true;
          if(!reduced.matches){cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{if(placed&&!reduced.matches)group.classList.add('is-tab-pill-ready');});}
        }else{
          group.classList.add('is-tab-pill-ready');apply(x,y,w,h);
        }
        if(isPhotoToggle)lastPhotoToggle={x,y,w,h,label,at:Date.now()};
      }
      new MutationObserver(records=>{
        const btnChanged=records.some(r=>r.target.tagName==='BUTTON');
        const visChanged=records.some(r=>r.target===group&&r.attributeName==='hidden');
        if(btnChanged)place(true);else if(visChanged)place(false);
      }).observe(group,{attributes:true,subtree:true,attributeFilter:['class','aria-pressed','hidden']});
      if(window.ResizeObserver){
        const ro=new ResizeObserver(()=>place(false));
        ro.observe(group);group.querySelectorAll('button').forEach(b=>ro.observe(b));
      }
      group.addEventListener('refind:reposition',()=>place(false));
      place(false);
    }
    document.querySelectorAll(sel).forEach(attach);
    document.fonts?.ready.then(()=>document.querySelectorAll('.has-tab-pill').forEach(g=>g.dispatchEvent(new Event('refind:reposition'))));
    new MutationObserver(records=>{
      records.forEach(r=>r.addedNodes.forEach(node=>{
        if(!(node instanceof Element))return;
        if(node.matches(sel))attach(node);
        node.querySelectorAll?.(sel).forEach(attach);
      }));
    }).observe(document.body,{childList:true,subtree:true});
    reduced.addEventListener('change',()=>{if(reduced.matches)document.querySelectorAll('.has-tab-pill').forEach(g=>g.classList.remove('is-tab-pill-ready'));});
  }
  window.ReFindTheme=Object.freeze({positionHeaderPopup,rememberPageEntry,getPreference:()=>preference||'system',effective,setPreference,getMotion:()=>motion,motionEffective,setMotion});
})();

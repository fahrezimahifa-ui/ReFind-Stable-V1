$(async function(){
  const app=window.ReFind,U=window.StudentUI,shell=window.ReFindShell,page=document.body.dataset.page;
  const params=U.urlParams();let refs,visualEnabled=false;
  const get=(endpoint,query={})=>app.request(endpoint+'?'+new URLSearchParams(Object.entries(query).filter(([,v])=>v!==''&&v!==null&&v!==undefined)).toString());
  const query=values=>new URLSearchParams(Object.entries(values).filter(([,v])=>v!==''&&v!==null&&v!==undefined)).toString();
  const validId=value=>/^[1-9][0-9]{0,9}$/.test(value||'');
  const validPage=value=>{const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=100000?n:1;};
  const fromNotifications=page==='item'&&params.get('origin')==='notifications';
  const notificationPage=validPage(params.get('notification_page'));
  const notificationId=validId(params.get('notification'))?params.get('notification'):null;
  const notificationFilter=params.get('notification_filter')==='unread'?'unread':'';
  // Without a Notifications origin, Back returns to a parent item in this tab if stacked, else the list this tab came from, else Explore.
  const listReturn=page==='item'&&!fromNotifications?U.returnTarget():null;
  const itemReturn=page==='item'&&!fromNotifications?U.peekItemReturn():null;
  const itemOriginKey=fromNotifications?'notifications':itemReturn?.originKey||listReturn?.key||'browse';
  const backHref=fromNotifications?app.base+'notifications.html?'+new URLSearchParams({...(notificationFilter?{filter:notificationFilter}:{}),page:notificationPage,...(notificationId?{notification:notificationId}:{})}):itemReturn?itemReturn.url:listReturn?listReturn.url:app.base+'browse.html';
  const backLabel=fromNotifications?'Back to Notifications':itemReturn?itemReturn.label:listReturn?listReturn.label:'Back to Explore';
  if(page==='item')$('#item-back').attr('href',backHref).on('click',()=>{if(itemReturn)U.popItemReturn();else if(listReturn)U.markReturn();}).find('span').text(backLabel);
  // First load delays skeleton cards by 150 ms so fast loads fade straight into real content without a flash;
  // later loads keep the current cards (dimmed, aria-busy) until the new ones arrive.
  let skeletonTimer=0;
  function loading(value){clearTimeout(skeletonTimer);skeletonTimer=0;const note=$('#page-loading').prop('hidden',!value),grid=note.nextAll('.discovery-grid').first(),feed=$('#notification-results');$('.skeleton-card').remove();note.removeClass('has-skeleton');grid.removeAttr('aria-busy');feed.removeAttr('aria-busy');if(value&&grid.length){note.addClass('has-skeleton');if(!grid.children().length){skeletonTimer=setTimeout(()=>{skeletonTimer=0;if(!$('#page-loading').prop('hidden')&&!grid.children().length)grid.append(U.skeleton(innerWidth>=1280?8:innerWidth>=680?6:2));},150);}else grid.attr('aria-busy','true');}else if(value&&feed.length&&feed.children().length){feed.attr('aria-busy','true');note.addClass('has-skeleton');}}
  // Overlap initial read-only page fetches with shell.ready so data arrives in the same wave instead of sequentially.
  const initialFetches={};
  function startInitialFetches(){
    if(page==='home'){
      initialFetches.homeItems=get('items.php',{limit:4,active:'1'}).catch(()=>null);
    }else if(page==='browse'&&!params.get('category_id')&&!params.get('location_id')&&!params.get('status')){
      let hasHandoff=false;try{hasHandoff=Boolean(sessionStorage.getItem('refind_photo_handoff'));}catch{}
      if(!hasHandoff){
        const t=(params.get('type')||'').toUpperCase(),d=params.get('date')||'';
        initialFetches.browse=get('items.php',{q:(params.get('q')||'').trim(),type:['LOST','FOUND'].includes(t)?t:'',date:/^\d{4}-\d{2}-\d{2}$/.test(d)?d:'',page:validPage(params.get('page')),active:'1'}).catch(()=>null);
      }
    }else if(page==='history'){
      const views=['all','returned','unclaimed','lost','found'],t=views.includes(params.get('view'))?params.get('view'):'all';
      initialFetches.history=get('items.php',{q:(params.get('q')||'').trim(),page:validPage(params.get('page')),closed:'1',...(['lost','found'].includes(t)?{type:t.toUpperCase()}:{}),...(t==='returned'?{status:'RESOLVED'}:{}),...(t==='unclaimed'?{status:'UNCLAIMED_CLOSED'}:{})}).catch(()=>null);
    }else if(page==='notifications'){
      const f=params.get('filter')==='unread'?'unread':'';
      initialFetches.notifications=get('notifications.php',{page:validPage(params.get('page')),limit:24,...(f?{unread:'1'}:{})}).catch(()=>null);
    }else if(page==='item'&&validId(params.get('id'))){
      initialFetches.item=get('items.php',{id:params.get('id')}).catch(()=>null);
    }else if(page==='my-reports'&&!(params.get('claim')!==null&&!params.has('tab'))){
      const t=['reports','claims','closed'].includes(params.get('tab'))?params.get('tab'):'reports';
      if(t!=='claims')initialFetches.activityItems=get('items.php',{mine:1,page:validPage(params.get('page')),limit:24,...(t==='closed'?{closed:1}:{active:1})}).catch(()=>null);
    }
  }
  function takePrefetch(key){const p=initialFetches[key]||null;delete initialFetches[key];return p;}
  startInitialFetches();
  function bindRetry(load){$('#retry-page').off('click.student').on('click.student',()=>load());}
  // A missing or deleted record cannot be fixed by retrying, so offer a single clear way out instead.
  function showMissing(title='Report not found',detail='It may have been deleted, or the link is incomplete.'){
    loading(false);$('#retry-page,#page-feedback,#item-back,#back-to-item,#claim-back').prop('hidden',true);$('#page-missing').remove();
    const missingEdit=page==='report'&&params.get('edit')!==null,missingHref=missingEdit?app.base+'my-reports.html':backHref,missingLabel=missingEdit?'Back to My Activity':(fromNotifications||itemReturn||listReturn?backLabel:'Go to Explore');
    $('<div>').attr('id','page-missing').append(U.empty(title,detail,missingHref,missingLabel)).insertAfter('#page-feedback');document.body.dataset.ready='true';
  }
  function failed(e){if(e.status===404||e.code==='invalid_id'){showMissing();return;}U.showError(e);$('#retry-page').prop('hidden',false);loading(false);}
  function clearPage(){ $('#page-feedback,#retry-page').prop('hidden',true); }
  function showList(selector,items,emptyTitle,emptyDetail){const box=$(selector).empty();if(!items.length)box.append(U.empty(emptyTitle,emptyDetail));else items.forEach(item=>box.append(U.card(item)));}
  function tabState(selector,attr,value){$(selector).each(function(){const active=$(this).attr(attr)===value;$(this).toggleClass('active',active).attr('aria-pressed',String(active));});}
  let deleteId=null,deleteLoad=null,dialogTrigger=null;
  $('[data-close-dialog]').on('click',function(){this.closest('dialog').close();});
  $('dialog').on('close',()=>{if(dialogTrigger&&document.contains(dialogTrigger))dialogTrigger.focus();});
  function requestDelete(id,load,trigger){deleteId=id;deleteLoad=load;dialogTrigger=trigger;document.querySelector('#confirm-dialog').showModal();}
  $('#confirm-delete').on('click',async function(){if(!deleteId)return;const button=$(this).prop('disabled',true).attr('aria-busy','true').text('Deleting…');try{await app.request('items.php',{action:'delete',id:deleteId});document.querySelector('#confirm-dialog').close();if(page==='item'){U.flash('Report deleted.');location.replace(app.base+'my-reports.html');}else{await deleteLoad();U.notify('Report deleted.');}await shell.refreshUnread();}catch(e){U.showError(e);document.querySelector('#confirm-dialog').close();}finally{button.prop('disabled',false).removeAttr('aria-busy').text('Delete report');}});
  let withdrawTarget=null;
  function requestWithdraw(itemId,after,trigger){withdrawTarget={itemId,after};dialogTrigger=trigger;document.querySelector('#withdraw-dialog').showModal();}
  $('#confirm-withdraw').on('click',async function(){if(!withdrawTarget)return;const button=$(this).prop('disabled',true).attr('aria-busy','true').text('Withdrawing…');try{await app.request('claims.php',{action:'withdraw',itemId:withdrawTarget.itemId});document.querySelector('#withdraw-dialog').close();await withdrawTarget.after();U.notify('Claim withdrawn. You can claim this item again later while it is still available.');await shell.refreshUnread();}catch(e){document.querySelector('#withdraw-dialog').close();U.showError(e);}finally{button.prop('disabled',false).removeAttr('aria-busy').text('Withdraw claim');}});

  async function discovery(){
    const exploreStatuses=[{code:'AVAILABLE',name:'Available to claim'},...refs.statuses.filter(s=>!['RESOLVED','UNCLAIMED_CLOSED'].includes(s.code))];
    const statusCodes=exploreStatuses.map(s=>s.code),categoryIds=refs.filter_categories.map(c=>String(c.id)),locationIds=refs.filter_locations.map(l=>String(l.id));
    let type=(params.get('type')||'').toUpperCase(),currentPage=validPage(params.get('page')),request=0,timer;
    if(!['LOST','FOUND'].includes(type))type='';
    U.fillSelect('#filter-category',refs.filter_categories,'All categories');U.fillSelect('#filter-location',refs.filter_locations,'All areas');U.fillSelect('#filter-status',exploreStatuses,'Active reports','code','name');
    // Unknown URL values are dropped instead of being written back as "null".
    const status=(params.get('status')||'').toUpperCase(),date=params.get('date')||'';
    $('#filter-q').val(params.get('q')||'');$('#filter-category').val(categoryIds.includes(params.get('category_id'))?params.get('category_id'):'');$('#filter-location').val(locationIds.includes(params.get('location_id'))?params.get('location_id'):'');$('#filter-status').val(statusCodes.includes(status)?status:'');$('#filter-date').val(/^\d{4}-\d{2}-\d{2}$/.test(date)?date:'');
    const structured=()=>({type,category_id:$('#filter-category').val()||'',location_id:$('#filter-location').val()||'',status:$('#filter-status').val()||'',date:$('#filter-date').val()||''});
    // Photo search (Laravel round 5): camera in the search field, chip under the row, ranked matches in this grid.
    // Filters narrow the matches already on screen (no new AI call); only a Status change searches again, because
    // closed reports are not searched by default. Typed words are set aside and come back with × Clear.
    let photo=null,photoItems=null,photoMode=false,savedWords='',photoStatus='';
    const wordsPlaceholder=$('#filter-q').attr('placeholder');
    const notice=$('<p>').addClass('photo-search-notice').attr('role','status').prop('hidden',true).insertBefore('#page-feedback');
    const photoNotice=text=>notice.text(text||'').prop('hidden',!text);
    function showPhoto(){
      const f=structured(),me=String(app.state.user?.id||'');
      const items=photoItems.filter(i=>(!type||i.item_type===type)&&(!f.category_id||String(i.category_id)===f.category_id)&&(!f.location_id||String(i.location_id)===f.location_id)&&(!f.date||i.event_date===f.date));
      tabState('[data-filter-type]','data-filter-type',type);syncFilterButton();$('#pager').empty();$('.filter-panel').addClass('is-photo-results');
      $('#result-count').text(items.length?items.length+' photo match'+(items.length===1?'':'es')+' · best first. Building Management verifies ownership.':'No photo matches with these filters');
      const box=$('#browse-results').empty();
      if(items.length)items.forEach(i=>box.append(U.card(i,{own:me!==''&&String(i.reporter_user_id)===me})));
      else box.append(U.empty('No photo matches with these filters','Clear the filters, or try another photo or angle.'));
      loading(false);document.body.dataset.ready='true';
    }
    if(visualEnabled)photo=new PhotoSearch({field:$('#filter-q').closest('.search-field'),after:'.search-row',endpoint:'visual-search.php',
      fields:()=>({status:$('#filter-status').val()||''}),
      onStart:()=>{if(!photoMode)savedWords=$('#filter-q').val();photoMode=true;photoStatus=$('#filter-status').val()||'';$('#filter-q').val('').attr('placeholder','Searching by photo');photoNotice('');clearPage();loading(true);},
      onResults:r=>{if(r.state==='matches'){photoItems=r.items;showPhoto();return;}photoItems=null;photoNotice(r.state==='no_match'?'No close photo matches. Try cropping closer to the item or adding another angle.':'Photo search is not ready yet: report photos are still being prepared.');load(1);},
      onError:e=>{photoItems=null;photoNotice(e.message||'Photo search is unavailable. You can still search by keyword.');load(1);},
      onClear:restore=>{photoMode=false;photoItems=null;photoNotice('');$('#filter-q').attr('placeholder',wordsPlaceholder);if(restore)$('#filter-q').val(savedWords);savedWords='';load(1);}});
    const refresh=()=>{if(photoItems&&photo?.active()){if(($('#filter-status').val()||'')!==photoStatus)photo.search();else showPhoto();}else load(1);};
    function filterCount(){return ['#filter-category','#filter-location','#filter-status','#filter-date'].filter(s=>$(s).val()).length;}
    function syncFilterButton(){const n=filterCount();$('#filter-toggle').text(n?'Filters · '+n:'Filters');$('#clear-filters').prop({hidden:n===0,disabled:n===0});$('#clear-filters-panel').prop('disabled',n===0);}
    if(filterCount()){$('#advanced-filters').prop('hidden',false);$('#filter-toggle').attr('aria-expanded','true');}
    // An unsuccessful search should lead somewhere: Students can report the item, keeping their words, so ReFind can notify them about later matches.
    function noResults(values){
      const filtered=values.category_id||values.location_id||values.status||values.date;
      const hint=(values.q?'Check the spelling or try fewer words':'Try another search')+(filtered?', or clear filters.':'.');
      const historyLink=$('<p>').append($('<a>').addClass('text-link').attr('href',app.base+'history.html'+(values.q?'?'+query({q:values.q}):'')).text('Search returned and closed reports in History'));
      if(app.state.user?.role!=='STUDENT')return U.empty('No matching reports',hint).append(historyLink);
      const found=values.type==='LOST',qParam=values.q.slice(0,120);
      const actions=$('<div>').addClass('empty-state-actions').append(
        $('<a>').addClass('btn btn-primary').attr('href',app.base+'report.html?'+query({type:found?'found':'lost',q:qParam})).text(found?'Report it as found':'Report it as lost'),
        $('<a>').addClass('btn btn-outline').attr('href',app.base+'report.html?'+query({type:found?'lost':'found',q:qParam})).text(found?'Report a lost item':'Report a found item')
      );
      return U.empty('No matching reports',hint+(found?' If you found this item, report it so its owner can find it.':' Lost it or found something? Report it so ReFind can match it.')).append(actions,historyLink);
    }
    async function load(next=currentPage){currentPage=next;const seq=++request;$('.filter-panel').removeClass('is-photo-results');clearPage();loading(true);tabState('[data-filter-type]','data-filter-type',type);syncFilterButton();const values={q:$('#filter-q').val().trim(),...structured(),page:currentPage};
      try{const pre=takePrefetch('browse');const data=(pre&&await pre)||await get('items.php',{...values,active:values.status?'':'1'});if(seq!==request)return;
        if(data.total&&currentPage>data.pages)return load(data.pages);
        $('#result-count').text(U.plural(data.total,{LOST:'lost report',FOUND:'found report'}[type]||'report')+' · '+(values.status==='AVAILABLE'?'available · ':(values.status?'':'active · '))+'newest first');if(data.items.length)showList('#browse-results',data.items);else $('#browse-results').empty().append(noResults(values));U.pager(data,next=>load(next),'#result-count');history.replaceState(null,'',app.base+'browse.html?'+query(values));loading(false);document.body.dataset.ready='true';}catch(e){if(seq===request)failed(e);}}
    $('#filter-toggle').on('click',()=>{const open=$('#advanced-filters').prop('hidden');$('#advanced-filters').prop('hidden',!open);$('#filter-toggle').attr('aria-expanded',String(open));});
    $('#filter-q').on('input',()=>{clearTimeout(timer);if(photo?.active()){photo.clear(false);return;}timer=setTimeout(()=>load(1),200);});$('#filter-category,#filter-location,#filter-status,#filter-date').on('change',refresh);
    $('[data-filter-type]').on('click',function(){type=$(this).attr('data-filter-type');refresh();});$('#clear-filters,#clear-filters-panel').on('click',()=>{$('#filter-category,#filter-location,#filter-status,#filter-date').val('');refresh();});bindRetry(load);U.trackReturn('browse','Back to Explore');const handoff=photo?PhotoSearch.takeStash():null;if(handoff){tabState('[data-filter-type]','data-filter-type',type);syncFilterButton();await photo.addPrepared(handoff);}else await load();U.restoreReturn('browse');
  }
  // Report journey: five steps derived from the status contract, plus a newest-first history log.
  // Each step carries one short line saying what it means (the status labels themselves never change).
  const journeySteps=[{label:'Reported',help:'Saved and visible to students',codes:['OPEN']},{label:'Possible match',help:'A similar report was found',codes:['POTENTIAL_MATCH']},{label:'Claim review',help:'Building Management checks a claim',codes:['VERIFICATION']},{label:'Ready for pickup',help:'Owner verified; pickup being arranged',codes:['HANDOVER']},{label:'Returned',help:'Back with its owner',codes:['RESOLVED','UNCLAIMED_CLOSED']}];
  const actorNames={you:'You',building_management:'Building Management',reporter:'Reporter',student:'A student',system:'ReFind'};
  const stepOf=code=>journeySteps.findIndex(step=>step.codes.includes(code));
  function relativeTime(value){const seconds=(new Date(value)-Date.now())/1000,format=new Intl.RelativeTimeFormat('en',{numeric:'auto'});if(Math.abs(seconds)<45)return 'Just now';for(const [limit,unit,size] of [[3600,'minute',60],[86400,'hour',3600],[604800,'day',86400],[2629800,'week',604800],[31557600,'month',2629800]])if(Math.abs(seconds)<limit)return format.format(Math.round(seconds/size),unit).replace(/^./,c=>c.toUpperCase());return format.format(Math.round(seconds/31557600),'year').replace(/^./,c=>c.toUpperCase());}
  function animateProgressFill(list,animate){
    list.toggleClass('is-progress-fill',Boolean(animate));
    if(!animate)return;
    const filled=list.children('.journey-step').filter((i,el)=>i>0&&(el.classList.contains('is-done')||el.classList.contains('is-current')));
    if(!filled.length){list.removeClass('is-progress-fill');return;}
    const dur=Math.max(60,Math.round(300/filled.length));
    filled.each((k,el)=>{el.style.setProperty('--step-dur',dur+'ms');el.style.setProperty('--step-delay',(k*dur)+'ms');});
  }
  function renderJourney(item,linkedClaim=null,ownSuggestedFound=null,animate=false){
    const underReview=item.status_code==='UNDER_REVIEW';
    const stepsData=underReview?journeySteps.map((step,index)=>index===1?{label:'Under review',help:'Building Management is checking this report',codes:['UNDER_REVIEW']}:step):journeySteps;
    const current=underReview?1:Math.max(0,stepOf(item.status_code)),closed=item.status_code==='UNCLAIMED_CLOSED',visited=new Set([0,...item.history.map(event=>stepOf(event.status_code)).filter(idx=>idx>=0)]);
    const steps=$('#item-journey').empty();
    stepsData.forEach((step,index)=>{
      const state=index===current?'current':index<current?(visited.has(index)?'done':'skipped'):'upcoming';
      const label=index===4&&closed?'Never retrieved':step.label;
      const entry=$('<li>').addClass('journey-step is-'+state).toggleClass('is-closed',closed&&index===4).append($('<span>').addClass('journey-dot').attr('aria-hidden','true'),$('<span>').addClass('journey-label').text(label),$('<span>').addClass('journey-help').text(index===4&&closed?'Not collected; closed':step.help),$('<span>').addClass('visually-hidden').text(' · '+{current:'current step',done:'completed',skipped:'skipped',upcoming:'not reached yet'}[state]));
      if(state==='current')entry.attr('aria-current','step').append($('<span>').addClass('journey-now').attr('aria-hidden','true').text('Now'));
      steps.append(entry);
    });
    animateProgressFill(steps,animate);
    const step=journeyNext(item,linkedClaim,ownSuggestedFound);
    $('#journey-note').text(step?.text||'').prop('hidden',!step);
    if(step?.href)$('#journey-note').append(' ',$('<a>').addClass('text-link').attr('href',step.href).text(step.label));
    const log=$('#item-history').empty();
    [...item.history].reverse().forEach(event=>{const exact=U.date(event.at,true),time=$('<time>').attr({datetime:event.at,title:exact}).text(relativeTime(event.at)).append($('<span>').addClass('visually-hidden').text(' · '+exact));
      const rawNote=String(event.note||'');
      const isRuleNote=/^Rule-based possible matches are available\./i.test(rawNote);
      const isAutoMatch=isRuleNote||rawNote==='Possible matches were suggested automatically. Ownership is not verified.'||rawNote==='No current matching suggestions.';
      const noteText=isRuleNote?'Possible matches were suggested automatically. Ownership is not verified.':rawNote;
      const actorKey=isAutoMatch?'system':event.actor;
      const meta=$('<span>').addClass('history-meta').append(time,actorKey?' · '+(actorNames[actorKey]||'ReFind'):'');
      log.append($('<li>').addClass('history-entry').append($('<div>').addClass('history-head').append(U.stateChip(event.status_code,event.status_name),meta),noteText?$('<p>').addClass('history-note').text(noteText):null));});
    if(!item.history.length)log.append($('<li>').addClass('history-entry').text('No history events recorded.'));
  }
  // One plain next step for the current status, written for whoever is viewing (reporter, claimant or other student).
  function journeyNext(item,linkedClaim=null,ownSuggestedFound=null){
    const own=String(item.reporter_user_id)===String(app.state.user?.id),lost=item.item_type==='LOST',claim=item.own_claim?.claim_status,readOnly=document.body.dataset.claimsReadOnly==='true';
    if(own&&lost&&linkedClaim&&!['RESOLVED','UNCLAIMED_CLOSED'].includes(item.status_code)){
      const needsInfo=linkedClaim.claim_status==='NEED_MORE_INFO',approved=linkedClaim.claim_status==='APPROVED';
      return {
        text:needsInfo?'Building Management asked for more details on your linked claim.':approved?'Your linked claim was approved. Follow your pickup details in My Activity.':'Your linked claim is being reviewed. You do not need to submit another claim.',
        href:U.claimDetailUrl(linkedClaim.claim_id),
        label:needsInfo&&!readOnly?'Answer Building Management’s question':'Follow my claim'
      };
    }
    const invite=item.can_claim&&!readOnly?'If this is yours, choose “I think this is mine” to send private ownership details.':item.can_report_found&&!ownSuggestedFound?'If you found this item, choose “I found this item” to report it.':'';
    switch(item.status_code){
      case 'OPEN':return own?{text:lost?'No possible matches yet. ReFind notifies you when a similar Found report is added.':'ReFind suggests this report to students with similar Lost reports. Building Management verifies any claim before the item is returned.'}:invite?{text:invite}:null;
      case 'UNDER_REVIEW':return {text:'Building Management is reviewing this report.'};
      case 'POTENTIAL_MATCH':if(own&&lost){
          const allRejected=item.matches.length>0&&item.matches.every(m=>m.own_claim?.claim_status==='REJECTED');
          if(allRejected)return {text:item.matches.length===1?'Your claim on the suggested report was rejected. ReFind will notify you if another similar Found report is added.':'Your claims on the suggested reports were rejected. ReFind will notify you if another similar Found report is added.'};
          return item.matches.length?{text:readOnly?'Compare the related reports.':'Compare the related reports. If one is yours, open it and choose “I think this is mine”.',href:'#match-section',label:'Compare matches'}:{text:'A possible match was suggested. Open the related report to compare the details.'};
        }
        return own?{text:'Similar Lost reports exist. Building Management verifies any claim before the item is returned.'}:invite?{text:invite}:null;
      case 'VERIFICATION':return claim==='NEED_MORE_INFO'?{text:readOnly?'Building Management asked for more details.':'Building Management asked for more details. Choose “Update my claim” to reply.'}:claim==='PENDING'?{text:'Your claim is being reviewed. You will get a notification with the decision.'}:(!own&&app.state.user?.role==='STUDENT'&&!claim&&!lost)?null:{text:'Building Management is reviewing a claim. Ownership has not been decided yet.'};
      case 'HANDOVER':return claim==='APPROVED'?{text:'Your claim was approved. Building Management arranges the pickup time and place with you; see “Follow my claim”.'}:(!own&&app.state.user?.role==='STUDENT'&&!lost)?null:{text:'Ownership is verified. Building Management arranges pickup with the verified owner.'};
      case 'RESOLVED':return {text:'This report is closed as returned.'};
      case 'UNCLAIMED_CLOSED':return {text:'Building Management archived this report as never retrieved.'};
      default:return null;
    }
  }
  async function itemDetail(){
    const id=params.get('id');let item,photoIndex=0,journeyAnimated=false;
    if(!validId(id)){showMissing();return;}
    const isBm=app.state.user?.role==='BUILDING_MANAGEMENT';
    if(isBm&&!fromNotifications&&!itemReturn&&!listReturn)$('#item-back').attr('href',app.base+'admin.html?tab=reports').find('span').text('Back to Reports');
    const bmTabTarget=()=>{try{const t=new URL(listReturn?.url||'',location.origin).searchParams.get('tab');return t==='claims'?'#nav-bm-claims':t==='handover'||t==='pickups'?'#nav-bm-handover':'#nav-bm-reports';}catch{return '#nav-bm-reports';}};
    const navOrigin=!fromNotifications&&!itemReturn&&!listReturn&&document.referrer&&(()=>{try{return new URL(document.referrer).pathname.endsWith('report.html');}catch{return false;}})()?'my-reports':itemOriginKey;
    const syncItemNav=origin=>{const target=isBm?({history:'[data-main-nav="history"]',notifications:'[data-main-nav="notifications"]'}[origin]||bmTabTarget()):({'my-reports':'[data-main-nav="my-reports"]','claim-detail':'[data-main-nav="my-reports"]',history:'[data-main-nav="history"]',notifications:'[data-main-nav="notifications"]',home:'#nav-home',admin:'#nav-home'}[origin]||'[data-main-nav="browse"]');$('#nav-home,[data-main-nav],[data-bm-tab]').removeAttr('aria-current');$(target).attr('aria-current','page');};
    syncItemNav(navOrigin);
    const shortBackTitle=t=>{const chars=Array.from(String(t||'').trim());return chars.length>36?chars.slice(0,35).join('').trimEnd()+'…':chars.join('');};
    function showPhoto(){const photo=item.photos[photoIndex],image=$('#gallery-image');if(photo&&image.attr('src')!==photo)U.fadeImage(image.off('load error'));image.attr({src:photo||'',alt:item.title}).prop('hidden',!photo);$('#gallery-empty').prop('hidden',!!photo);$('#gallery-open').prop('disabled',!photo);$('#gallery-thumbs button').attr('aria-pressed','false').eq(photoIndex).attr('aria-pressed','true');}
    async function load(){clearPage();loading(true);try{const pre=takePrefetch('item');item=((pre&&await pre)||await get('items.php',{id})).item;document.title=U.titleParts(item.title).display+' · ReFind';$('#item-title').text(U.titleParts(item.title).display).attr('title',item.title);$('#item-description').text(item.description);$('#item-category').text(item.category_name);$('#item-location').text(U.locationText(item));$('#item-event').text(U.eventDate(item));$('#item-location-label').text(item.item_type==='FOUND'?'Found at':'Last seen at');{const stored=U.custodyText(item);$('#item-custody-row').prop('hidden',item.item_type!=='FOUND'||item.status_code==='RESOLVED'||!('custody_status' in item));$('#item-custody').empty().append(stored?document.createTextNode(stored):$('<span>').addClass('value-empty').text('Not recorded yet'));}$('#item-event-label').text(item.item_type==='FOUND'?'Date found':'Date lost');$('#item-reporter').empty().append(shell.identity(item.reporter_name,item.reporter_avatar_url));$('#item-chips').empty().append(U.chips(item).children(),$('<span>').addClass('item-type').text(item.item_type==='FOUND'?'Found item':'Lost item'));
      $('#gallery-thumbs').empty();item.photos.forEach((photo,index)=>$('#gallery-thumbs').append($('<button>').attr({type:'button','aria-label':'Public photo '+(index+1),'aria-pressed':String(index===0)}).append($('<img>').attr({src:U.thumbUrl(photo,160),alt:'',width:60,height:60})).on('click',()=>{photoIndex=index;showPhoto();})));photoIndex=0;showPhoto();
      const claimsReadOnly=document.body.dataset.claimsReadOnly==='true',handoversUnavailable=document.body.dataset.handoversUnavailable==='true',staffReportsUnavailable=document.body.dataset.staffReportsUnavailable==='true';
      const isReporter=String(item.reporter_user_id)===String(app.state.user?.id);
      const privSummary=$('#item-private-summary').empty().prop('hidden',true);
      if(isReporter&&item.item_type==='LOST'){
        const privCount=Number(item.ownership_photo_count||0);
        const lockSvg=$('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>');
        privSummary.append(lockSvg,$('<span>').text('Ownership details saved · '+(privCount?U.plural(privCount,'private photo'):'no private photos')+' · visible only to Building Management')).prop('hidden',false);
      }
      const ownSuggestedFound=!isReporter&&item.item_type==='LOST'&&app.state.user?.role==='STUDENT'
        ?(item.matches||[]).find(m=>m.item_type==='FOUND'&&String(m.reporter_user_id)===String(app.state.user.id))||null
        :null;
      let linkedClaim=null;
      if(app.state.user?.role==='STUDENT'&&isReporter&&item.item_type==='LOST'&&(!item.can_edit||item.status_code==='HANDOVER'||item.matched_item_id)){
        const ownClaims=await fetchOwnClaims().catch(()=>[]);
        const priority={NEED_MORE_INFO:0,APPROVED:1,PENDING:2};
        linkedClaim=ownClaims
          .filter(c=>String(c.related_lost_item_id)===String(item.item_id)&&Object.prototype.hasOwnProperty.call(priority,c.claim_status))
          .sort((a,b)=>priority[a.claim_status]-priority[b.claim_status])[0]||null;
      }
      const actions=$('#item-actions').empty(),notice=$('#item-notice').prop('hidden',true).empty(),note=text=>notice.append($('<p>').text(text)).prop('hidden',false);
      if(item.can_claim&&!claimsReadOnly)actions.append($('<a>').addClass('btn btn-primary').attr('href',U.claimUrl(id)).text(item.own_claim?'Update my claim':'I think this is mine'));
      if(item.can_report_found){
        if(ownSuggestedFound){
          notice.append($('<p>').append('Your Found report ',$('<strong>').text('“'+U.titleParts(ownSuggestedFound.title).display+'”'),' is already listed as a possible match — Building Management verifies claims.')).prop('hidden',false);
          actions.append(U.navAction('Report a different found item',app.base+'report.html?type=found&from='+encodeURIComponent(id)));
        }else{
          actions.append(U.navAction('I found this item',app.base+'report.html?type=found&from='+encodeURIComponent(id)));
        }
      }
      // The notice is built from parts so a linked pair never hides the claimant's own claim status.
      if(item.own_claim){const own=item.own_claim;notice.append($('<p>').append($('<span>').addClass('note-label').text('Your claim:'),' '+U.claimNames[own.claim_status]+(own.review_note?' · '+own.review_note:''))).prop('hidden',false);if(own.claim_status==='REJECTED')note('A rejected claim is final for this item.');if(own.claim_status==='APPROVED'&&!handoversUnavailable)note('Your pickup details are in My Activity.');actions.append($('<a>').addClass('btn btn-outline').attr('href',U.claimDetailUrl(own.claim_id)).text('Follow my claim'));}
      // A Found report does not prove where the item is now; only the verified owner receives pickup details.
      if(item.item_type==='FOUND'&&app.state.user?.role==='STUDENT'){
        if(isReporter&&['OPEN','UNDER_REVIEW','POTENTIAL_MATCH','VERIFICATION'].includes(item.status_code)){
          note('If you still have this item, contact Building Management to ask how to hand it in. They verify any claim before it is returned.');
          notice.append(U.deskCard(refs.pickup_desk));
        }else if(!isReporter){
          if(item.status_code==='VERIFICATION'&&!item.own_claim)note(claimsReadOnly?'Another claim is under review. Ownership has not been decided yet.':'Another claim is under review — you can still submit yours.');
          else if(item.status_code==='HANDOVER'&&item.own_claim?.claim_status!=='APPROVED')note('Ownership verified for another student — no longer claimable.');
          else if(['OPEN','UNDER_REVIEW','POTENTIAL_MATCH'].includes(item.status_code))note('Found items are returned only after Building Management verifies an ownership claim. The pickup time and place are shared with the verified owner.');
        }
      }
      if(item.can_edit)actions.append($('<a>').addClass('btn btn-outline').attr('href',app.base+'report.html?edit='+id).text('Edit report'),$('<button>').addClass('btn btn-danger-outline btn-report-delete').attr({type:'button',id:'delete-report'}).text('Delete report').on('click',function(){requestDelete(id,load,this);}));
      else if(item.edit_locked_reason){
        note(item.edit_locked_reason);
        if(linkedClaim){
          const needsInfo=linkedClaim.claim_status==='NEED_MORE_INFO';
          if(needsInfo)notice.append($('<p>').addClass('item-notice-detail').text('Building Management asked for more details on your linked claim.'));
          notice.append($('<div>').addClass('item-notice-action').append(
            $('<a>').addClass('btn btn-primary').attr('href',U.claimDetailUrl(linkedClaim.claim_id)).text(needsInfo&&!claimsReadOnly?'Answer Building Management’s question':'Follow my claim')
          ));
        }
      }else if(linkedClaim&&!item.own_claim){
        actions.append($('<a>').addClass('btn btn-outline').attr('href',U.claimDetailUrl(linkedClaim.claim_id)).text('Follow my claim'));
      }
      if(!staffReportsUnavailable&&app.state.user?.role==='BUILDING_MANAGEMENT')actions.append(U.navAction('Open in Review Queue',app.base+'admin.html?tab=reports&report='+encodeURIComponent(id)));
      if(item.matched_item_id){notice.append($('<p>').text('Linked to a verified matching report.'),U.navAction('Open linked report',U.itemUrl(item.matched_item_id))).prop('hidden',false);}
      if(['RESOLVED','UNCLAIMED_CLOSED'].includes(item.status_code))note('This report is read-only and no longer receives claims.');
      renderJourney(item,linkedClaim,ownSuggestedFound,!journeyAnimated);
      journeyAnimated=true;
      $('#match-section')[isReporter&&item.item_type==='LOST'&&item.matches.length?'insertBefore':'insertAfter']('.journey-section').prop('hidden',!item.matches.length);$('#item-matches').empty();
      const matches=[...(item.matches||[])].sort((a,b)=>(a.own_claim?.claim_status==='REJECTED'?1:0)-(b.own_claim?.claim_status==='REJECTED'?1:0));
      const sameScore=new Set(matches.map(match=>match.match_score)).size<=1;
      matches.forEach(match=>{
        const matchCard=U.card(match,{showScore:!sameScore});
        // One chip per card: for a report you were rejected for, the claim outcome replaces its status chip.
        if(match.own_claim?.claim_status==='REJECTED'){
          matchCard.addClass('is-claim-rejected');
          matchCard.find('.chips [data-state]').first().replaceWith(U.stateChip('REJECTED','Claim rejected'));
        }
        $('#item-matches').append(matchCard);
      });
      $('#item-content').prop('hidden',false);loading(false);document.body.dataset.ready='true';}catch(e){failed(e);}}
    $('#item-matches,#item-notice').off('click.itemreturn').on('click.itemreturn','a[href*="item.html"]',()=>{if(item)U.pushItemReturn('Back to '+shortBackTitle(U.titleParts(item.title).display),itemOriginKey);});
    $('#gallery-open').on('click',function(){if(!item?.photos.length)return;dialogTrigger=this;const image=document.querySelector('#gallery-image'),width=image.naturalWidth||1200,height=image.naturalHeight||900;$('#enlarged-photo').css('aspect-ratio',width+'/'+height).attr({width,height,src:item.photos[photoIndex],alt:item.title});document.querySelector('#photo-dialog').showModal();});bindRetry(load);await load();
  }
  async function reportForm(){
    const edit=params.get('edit'),from=params.get('from');
    if(edit!==null&&!validId(edit)){showMissing();return;}
    let existing=null;
    if(edit){try{existing=(await get('items.php',{id:edit,editable:'1'})).item;}catch(e){if(e.status===409||e.status===403){loading(false);$('#page-feedback').prop('hidden',true);$('<div>').attr('id','page-missing').append(U.empty('This report cannot be edited',e.status===409?'A claim or review is in progress, so the report is locked.':e.message,U.itemUrl(edit),'Back to report')).insertAfter('#page-feedback');document.body.dataset.ready='true';return;}throw e;}}
    let type=existing?.item_type||((params.get('type')||'').toUpperCase()==='FOUND'||validId(from)?'FOUND':'LOST'),sending=false;
    U.fillSelect('#r-category',refs.categories,'Select category');U.fillSelect('#r-location',refs.locations,'Select campus area');
    $('#r-date').attr('max',refs.campus_today);$('#found-next').append(U.deskCard(refs.pickup_desk));
    $('#photo-search-report-hint').prop('hidden',!visualEnabled);
    let keepPublic=existing?(existing.photo_ids||[]).map(String):[],savedProof=existing?(existing.ownership_photo_ids||[]).map(String):[],keepProof=[...savedProof];
    const busy=()=>$('#report-submit').prop('disabled',sending||publicUpload.busy||proofUpload.busy);
    // UX-12: improve upload-cap copy without touching pinned uploads.js, naming skipped files and reserving "additional" for when photos already exist.
    function enhanceUploadCap(uploader,totalLimit,savedCount){
      const orig=uploader.read.bind(uploader);
      uploader.read=async function(selected){
        const list=Array.from(selected||[]);
        const prevNew=this.files.length,available=this.maximum()-prevNew;
        const overflow=available>0&&list.length>available;
        const skipped=overflow?list.slice(available).map(f=>f.name).filter(Boolean):[];
        const oldMsg=overflow?'Only '+available+' additional photo(s) can fit.':'';
        await orig(selected);
        if(overflow&&this.root.find('.upload-status').text()===oldMsg){
          const hasExisting=savedCount()>0||prevNew>0;
          const tail='kept the first '+available+(skipped.length?' and skipped '+skipped.join(', '):'')+'.';
          const next=hasExisting?'Only '+available+' additional '+(available===1?'photo':'photos')+' can fit — '+tail:'Up to '+totalLimit+' photos allowed — '+tail;
          this.status(next,true);
        }
      };
      return uploader;
    }
    const publicUpload=enhanceUploadCap(new PhotoUpload('#public-upload',()=>4-keepPublic.length,busy),4,()=>keepPublic.length);
    const proofUpload=enhanceUploadCap(new PhotoUpload('#proof-upload',()=>2-keepProof.length,busy),2,()=>keepProof.length);
    // SD-01 'Stored at': Found reports say where the item is now; once BM has received it, BM keeps it up to date.
    const custodyOn=document.body.dataset.custody==='true',custodyLocked=Boolean(existing?.custody_received_at);
    const custodyChoice=()=>$('input[name="r-custody"]:checked').val()||'';
    function updateCustodyPlace(){$('#r-custody-place-wrap').prop('hidden',custodyChoice()!=='AT_OTHER_DESK');}
    function updateReportMode(){const lost=type==='LOST';tabState('[data-report-type]','data-report-type',type);$('#found-no-clue-wrap').prop('hidden',lost);$('#custody-field').prop('hidden',lost||!custodyOn);$('#r-clue').prop('required',lost);$('#report-heading').text((existing?'Edit ':'Report a ')+(lost?'Lost':'Found')+' item');
      $('#report-intro').text(lost?'Describe the item and where you last saw it. Photos help others recognize it; ownership details stay private.':'Describe the item and where you found it. Photos help the owner recognize it; your private clue stays with Building Management.');$('#found-next').prop('hidden',lost||!!existing);$('#lost-next').prop('hidden',!lost||!!existing);if(existing)$('#report-type-note').removeClass('report-type-callout').text('The report type can’t be changed after a report is submitted.').prop('hidden',false);
      $('#r-location-label').text(lost?'Last seen campus area *':'Found campus area *');$('#r-date-label').text(lost?'Date lost *':'Date found *');
      $('#private-heading').text(lost?'4 · Ownership details for Building Management':'4 · Private clue for Building Management');
      $('#private-intro').text(lost?'This helps Building Management verify that you are the owner and never appears on the public report. Private photos are visible to Building Management only.':'Add a detail only the real owner would know, attach up to 2 private photos, or confirm there is no hidden mark. Building Management uses this to verify claims; it never appears publicly.');
      $('#r-clue-label').text(lost?'A detail only the owner would know *':'A detail the owner should be able to describe');
      $('#r-clue-hint').text(lost?'At least 8 characters. Only Building Management sees it.':'At least 8 characters, or attach a private photo or check "No hidden mark visible" below. Only Building Management sees it.');
      $('#report-visibility-private').text(lost?'Ownership details and private photos are seen only by Building Management.':'Your private clue and any private photos are seen only by Building Management.');
      if(!existing)history.replaceState(null,'',app.base+'report.html?'+query({type:type.toLowerCase(),from:validId(from)?from:''}));}
    if(existing){$('#r-title').val(existing.title);$('#r-description').val(existing.description);$('#r-category').val(existing.category_id);$('#r-location').val(existing.location_id);$('#r-detail').val(existing.location_detail||'');$('#r-date').val(existing.event_date);$('#r-time').val(existing.event_time?existing.event_time.slice(0,5):'');$('#r-clue').val(existing.private_clue||'');$('#r-no-clue').prop('checked',type==='FOUND'&&!existing.private_clue&&!savedProof.length);$('#report-submit').text('Save report changes');$('[data-report-type]').prop('disabled',true);$('#report-cancel').attr('href',U.itemUrl(edit));
      if(!$('#r-category').val())$('[data-error="category_id"]').text('The previous category is no longer offered. Choose a current one.').prop('hidden',false);
      if(existing.custody_status){$('input[name="r-custody"]').filter(function(){return this.value===existing.custody_status;}).prop('checked',true);$('#r-custody-place').val(existing.custody_status==='AT_OTHER_DESK'?existing.custody_location||'':'');}
      if(custodyLocked){$('#custody-field input').prop('disabled',true);$('#r-custody-locked').prop('hidden',false);$('#r-custody-hint').prop('hidden',true);$('#r-custody-legend').text('Where is it now?');}
      existing.photos.forEach((photo,index)=>$('#saved-public').append($('<div>').addClass('upload-preview').append($('<img>').attr({src:U.thumbUrl(photo),alt:'Saved public photo '+(index+1)}),$('<button>').attr({type:'button','aria-label':'Remove saved public photo '+(index+1)}).text('Remove saved').on('click',function(){keepPublic=keepPublic.filter(id=>id!==String(existing.photo_ids[index]));$(this).parent().remove();}))));
      function renderSavedProof(){
        const list=$('#saved-proof-list').empty();
        $('#keep-proof').prop('checked',keepProof.length>0);
        if(!savedProof.length){$('#saved-proof-count').prop('hidden',true);list.prop('hidden',true);return;}
        const countMsg=keepProof.length===0?'Saved private photos will be removed when you save changes.':keepProof.length===1?'1 private photo is saved for Building Management review.':keepProof.length+' private photos are saved for Building Management review.';
        $('#saved-proof-count').text(countMsg).prop('hidden',false);
        savedProof.forEach((photoId,index)=>{
          const kept=keepProof.includes(photoId);
          const item=$('<li>').addClass('saved-proof-item').toggleClass('is-removed',!kept);
          const thumb=$('<img>').addClass('saved-proof-thumb').attr({src:U.thumbUrl(app.base+'api/photos.php?kind=item&id='+encodeURIComponent(photoId),160),alt:'Saved private photo '+(index+1),width:52,height:52,loading:'lazy'});
          const label=$('<span>').addClass('saved-proof-label').text('Saved private photo '+(index+1)+(kept?'':' · will be removed'));
          const main=$('<span>').addClass('saved-proof-main').append(thumb,label);
          const action=$('<button>').attr({type:'button','aria-label':(kept?'Remove':'Keep')+' saved private photo '+(index+1)}).addClass(kept?'text-button danger-text':'text-button').text(kept?'Remove':'Keep').on('click',()=>{
            if(kept){keepProof=keepProof.filter(id=>id!==photoId);}
            else{
              if(keepProof.length+proofUpload.files.length>=2){proofUpload.status('Remove a new photo before keeping this saved private photo.',true);return;}
              keepProof.push(photoId);
            }
            renderSavedProof();
          });
          list.append(item.append(main,action));
        });
        list.prop('hidden',false);
      }
      renderSavedProof();
      $('#saved-proof-choice').prop('hidden',true);
      if(savedProof.length)$('#proof-summary-hint').text('Optional · up to 2 photos including saved ones (JPEG, PNG or WebP, up to 10 MB each)');
      if(existing.photos.length)$('#public-upload').closest('details').prop('open',true);
      if(savedProof.length)$('#private-photo-section').prop('open',true);
    }else{$('#r-date').val(refs.campus_today);
      // Words from an unsuccessful Explore search become the starting item name; a linked Lost report below takes precedence.
      const searched=(params.get('q')||'').trim().slice(0,120);if(searched)$('#r-title').val(searched);
      // Prefill identifying context; the Found report keeps today's event date.
      if(validId(from)){try{const source=(await get('items.php',{id:from})).item;if(source.item_type==='LOST'&&source.can_report_found){$('#r-category').val(refs.categories.some(c=>String(c.id)===String(source.category_id))?source.category_id:'');$('#r-location').val(refs.locations.some(l=>String(l.id)===String(source.location_id))?source.location_id:'');$('#r-title').val(U.titleParts(source.title).display);$('#report-context').text('You are reporting that you found: '+U.titleParts(source.title).display+'. Describe what you actually found; the owner will be told about a possible match.').prop('hidden',false);}}catch{}}
    }
    $('#keep-proof').on('change',function(){if(this.checked&&savedProof.length+proofUpload.files.length>2){this.checked=false;proofUpload.status('Remove new images before restoring saved proof.',true);return;}keepProof=this.checked?[...savedProof]:[];});
    $('[data-report-type]').on('click',function(){
      if(existing)return;
      type=$(this).attr('data-report-type');
      if(type==='LOST')$('#r-no-clue').prop('checked',false);
      $('#report-type-note').removeClass('report-type-callout').prop('hidden',true);
      updateReportMode();
      autosave.syncKey(reportDraftKey());
    });
    $('input[name="r-custody"]').on('change',updateCustodyPlace);updateCustodyPlace();
    $('#r-clue').on('input',()=>{if($('#r-clue').val().trim())$('#r-no-clue').prop('checked',false);});
    $('#r-no-clue').on('change',()=>{if($('#r-no-clue').prop('checked')&&!$('#r-clue').val().trim()){$('[data-error="clue"]').prop('hidden',true);$('#r-clue').removeAttr('aria-invalid');}});
    updateReportMode();
    // Unsaved changes ask before leaving; text typed before a reload or ended session is kept in this tab.
    const reportDraftKey=()=>existing?'report:edit:'+edit:'report:'+type.toLowerCase();
    const guard=U.guardUnsaved('#report-form',()=>[publicUpload.files.length,proofUpload.files.length,keepPublic.join(','),keepProof.join(','),$('#r-no-clue').prop('checked')?'1':'0'].join('|'));
    const draft=U.takeDraft('report');if(draft){U.applyDraft(draft);U.notify('Your session ended, so we kept what you typed. Photos can’t be kept, so add any photos again.');}
    const autosave=U.autosaveForm('#report-form',reportDraftKey,{skipRestore:!!draft,onClear:()=>guard.reset()});
    U.onSessionExpired(()=>{autosave.clear();U.saveDraft('report','#report-form');});
    const fields={title:'#r-title',description:'#r-description',category_id:'#r-category',location_id:'#r-location',date:'#r-date',clue:'#r-clue',time:'#r-time',location_detail:'#r-detail',photos:'#r-photos',ownershipPhotos:'#r-proof',custody:'#r-custody-finder',custody_location:'#r-custody-place'};
    function fieldError(key,message){$('[data-error="'+key+'"]').text(message).prop('hidden',false);$(fields[key]).attr('aria-invalid','true');U.linkError(fields[key],key);}
    function validateReport(){
      U.clearErrors();
      const missingMessages={
        title:'Enter an item name.',
        category_id:'Choose a category.',
        description:'Enter a public description.',
        location_id:type==='FOUND'?'Choose the campus area where you found it.':'Choose the campus area where you last saw it.',
        date:type==='FOUND'?'Choose the date found.':'Choose the date lost.',
        clue:type==='FOUND'?'Enter a private clue for Building Management.':'Enter ownership details for Building Management.'
      };
      let firstInvalidField=null,errorCount=0,nonRequired=false;
      const fail=(key,message,isMissing=false)=>{
        fieldError(key,message);
        firstInvalidField||=key;
        errorCount++;
        if(!isMissing)nonRequired=true;
      };
      // Check required and format/length rules in visual order so every invalid field links via aria-describedby and counts in #form-feedback.
      const titleVal=$('#r-title').val().trim(),descVal=$('#r-description').val().trim(),catVal=$('#r-category').val(),locVal=$('#r-location').val(),dateVal=$('#r-date').val(),clueVal=$('#r-clue').val().trim();
      if(!titleVal)fail('title',missingMessages.title,true);
      else if(Array.from(titleVal).length<3)fail('title','Use at least 3 characters for the item name.');
      if(!catVal)fail('category_id',missingMessages.category_id,true);
      if(!descVal)fail('description',missingMessages.description,true);
      if(!locVal)fail('location_id',missingMessages.location_id,true);
      if(!dateVal)fail('date',missingMessages.date,true);
      else if(dateVal>refs.campus_today)fail('date',type==='FOUND'?'Date found cannot be in the future.':'Date lost cannot be in the future.');
      if(type==='FOUND'&&custodyOn&&!custodyLocked){
        if(!custodyChoice())fail('custody','Choose where the item is now.',true);
        else if(custodyChoice()==='AT_OTHER_DESK'&&Array.from($('#r-custody-place').val().trim()).length<3)fail('custody_location','Name the desk or post, for example Pos Security Lobi C.',true);
      }
      if(type==='LOST'){
        if(!clueVal)fail('clue',missingMessages.clue,true);
        else if(Array.from(clueVal).length<8)fail('clue','Give at least 8 characters so Building Management can verify the owner.');
      }else{
        const hasProof=keepProof.length+proofUpload.files.length>0,noMark=$('#r-no-clue').prop('checked');
        if(clueVal&&Array.from(clueVal).length<8)fail('clue','Give at least 8 characters for the private clue, or clear it and attach a private photo or check "No hidden mark visible".');
        else if(!clueVal&&!hasProof&&!noMark)fail('clue','Enter a private clue, attach a private photo, or check "No hidden mark visible".',true);
      }
      if(errorCount){
        const summary=nonRequired?'Please fix '+U.plural(errorCount,'field')+' highlighted below.':'Please fix '+U.plural(errorCount,'required field')+' highlighted below.';
        $('#form-feedback').removeClass('success').attr('role','alert').text(summary).prop('hidden',false);
        U.revealField(fields[firstInvalidField]);
        return false;
      }
      return true;
    }
    function buildReportForm(){
      const form=new FormData();
      const values={
        action:existing?'update':'create',
        ...(existing?{id:edit}:{}),
        type,
        title:$('#r-title').val().trim(),
        description:$('#r-description').val().trim(),
        category_id:$('#r-category').val(),
        location_id:$('#r-location').val(),
        location_detail:$('#r-detail').val().trim(),
        date:$('#r-date').val(),
        time:$('#r-time').val(),
        clue:$('#r-clue').val().trim(),
        keep_photo_ids:JSON.stringify(keepPublic),
        keep_ownership_ids:JSON.stringify(keepProof)
      };
      Object.entries(values).forEach(([key,value])=>form.append(key,value));
      if(type==='FOUND'&&$('#r-no-clue').prop('checked')&&!$('#r-clue').val().trim())form.append('no_hidden_mark','1');
      if(type==='FOUND'&&custodyOn&&!custodyLocked&&custodyChoice()){form.append('custody',custodyChoice());form.append('custody_location',custodyChoice()==='AT_OTHER_DESK'?$('#r-custody-place').val().trim():'');}
      publicUpload.append(form,'photos');
      proofUpload.append(form,'ownershipPhotos');
      return form;
    }
    $('#report-form').on('submit',async function(event){
      event.preventDefault();
      if(sending||publicUpload.busy||proofUpload.busy)return;
      if(!validateReport())return;
      const form=buildReportForm();
      sending=true;
      $('#report-fields').prop('disabled',true);
      busy();
      $('#report-submit').attr('aria-busy','true').text('Saving…');
      try{
        const result=await app.request('items.php',form);
        U.flash(existing?'Report changes saved.':type==='FOUND'?'Report submitted. ReFind suggests it to students with similar Lost reports.':'Report submitted. We will notify you about possible matches.');
        // Replace the spent form in history, so Back returns to where the student started.
        const destination=U.itemUrl(result.id);
        autosave.clear();
        guard.release();
        window.ReFindTheme?.rememberPageEntry?.(destination);
        location.replace(destination);
      }catch(e){
        $('#report-fields').prop('disabled',false);
        await U.formError(e,fields);
      }finally{
        sending=false;
        $('#report-fields').prop('disabled',false);
        busy();
        $('#report-submit').removeAttr('aria-busy').text(existing?'Save report changes':'Submit report');
      }
    });
    $('#report-form').prop('hidden',false);
    loading(false);
    document.body.dataset.ready='true';
  }
  async function loadLinkableLostReports(itemId){
    const busyLost=new Set(),lostReports=[];
    let batchPage=1,data;
    // Keep the two paginated reads sequential: eligibility depends on all active claims.
    do{
      data=await get('claims.php',{page:batchPage,limit:48});
      data.claims
        .filter(claim=>['PENDING','NEED_MORE_INFO'].includes(claim.claim_status)&&claim.item_id!==String(itemId)&&claim.related_lost_item_id)
        .forEach(claim=>busyLost.add(claim.related_lost_item_id));
      batchPage++;
    }while(batchPage<=data.pages);
    batchPage=1;
    do{
      data=await get('items.php',{mine:'1',type:'LOST',limit:'48',page:batchPage});
      lostReports.push(...data.items.filter(report=>
        !['RESOLVED','UNCLAIMED_CLOSED','HANDOVER'].includes(report.status_code)&&
        !report.matched_item_id&&!busyLost.has(report.item_id)
      ));
      batchPage++;
    }while(batchPage<=data.pages);
    return lostReports;
  }
  async function claimForm(){
    const id=params.get('id');
    if(!validId(id)){showMissing();return;}
    let item;try{item=(await get('items.php',{id})).item;}catch(e){failed(e);return;}
    const claimReturn=U.returnTarget();
    const refIsClaim=!document.referrer||new URL(document.referrer).pathname.endsWith('my-reports.html');
    const returnClaimId=claimReturn?.key==='claim-detail'&&refIsClaim?new URL(claimReturn.url,location.origin).searchParams.get('claim'):null;
    const fromClaimDetail=Boolean(returnClaimId&&item.own_claim&&String(item.own_claim.claim_id)===returnClaimId);
    const claimBackHref=fromClaimDetail?claimReturn.url:U.itemUrl(id),claimBackLabel=fromClaimDetail?claimReturn.label:'Back to item';
    $('#back-to-item').attr('href',claimBackHref).on('click',()=>{if(fromClaimDetail)U.markReturn();}).find('span').text(claimBackLabel);
    if(fromClaimDetail){$('[data-main-nav="browse"]').removeAttr('aria-current');$('[data-main-nav="my-reports"]').attr('aria-current','page');}
    const unavailable=(detail,extra)=>{$('#claim-unavailable').empty().append(U.empty('Claim unavailable',detail,claimBackHref,claimBackLabel));if(extra)$('#claim-unavailable').append(extra);$('#claim-unavailable').prop('hidden',false);loading(false);document.body.dataset.ready='true';};
    if(!item.can_claim){
      const own=item.own_claim,mine=String(item.reporter_user_id)===String(app.state.user?.id);
      let detail;
      if(own){
        detail={
          PENDING:'Your claim is waiting for review by Building Management.',
          APPROVED:'Your claim was approved. Pickup details are in My Activity.',
          REJECTED:'Your claim was rejected. A rejection is final for this item.'
        }[own.claim_status]||U.claimNames[own.claim_status];
      }else if(mine){
        detail='This is your own report, so you cannot claim it.';
      }else if(item.item_type!=='FOUND'){
        detail='Only Found reports can be claimed.';
      }else{
        detail='This item is already assigned or closed, so it cannot be claimed.';
      }
      const extra=own&&own.claim_status==='PENDING'?$('<button>').addClass('btn btn-danger-outline').attr('type','button').text('Withdraw claim').on('click',function(){requestWithdraw(id,async()=>{U.flash('Claim withdrawn. You can claim this item again later while it is still available.');location.reload();},this);}):null;
      unavailable(detail,extra);return;}
    const own=(await get('claims.php',{itemId:id})).claims[0]||null;
    const lost=await loadLinkableLostReports(id);
    U.fillSelect('#c-lost',lost.map(r=>({id:r.item_id,name:U.titleParts(r.title).display+' · '+r.location_name})),'No linked Lost report');
    const targetThumb=$('<div>').addClass('claim-target-thumb').attr('aria-hidden','true');
    if(item.photos?.length){const img=$('<img>').attr({alt:'',width:56,height:56,decoding:'async'});U.fadeImage(img,()=>img.replaceWith(U.noPhoto())).attr('src',U.thumbUrl(item.photos[0],160));targetThumb.append(img);}
    else targetThumb.append(U.noPhoto());
    $('#claim-target').empty().append(targetThumb,$('<div>').addClass('claim-target-info').append($('<h2>').attr('title',item.title).text(U.titleParts(item.title).display),U.demoChip(item.title),$('<p>').text(U.locationText(item))));
    let kept=(own?.ownership_photo_ids||[]).map(String),sending=false;
    const submitLabel=own?'Resubmit for review':'Submit claim';
    const upload=new PhotoUpload('#claim-upload',()=>2-($('#keep-claim-proof').prop('checked')?kept.length:0),()=>$('#claim-submit').prop('disabled',sending||upload.busy));
    (() => {
      const orig=upload.read.bind(upload);
      upload.read=async function(selected){
        const list=Array.from(selected||[]),prevNew=this.files.length,available=this.maximum()-prevNew;
        const overflow=available>0&&list.length>available;
        const skipped=overflow?list.slice(available).map(f=>f.name).filter(Boolean):[];
        const oldMsg=overflow?'Only '+available+' additional photo(s) can fit.':'';
        await orig(selected);
        if(overflow&&this.root.find('.upload-status').text()===oldMsg){
          const hasExisting=($('#keep-claim-proof').prop('checked')?kept.length:0)>0||prevNew>0;
          const tail='kept the first '+available+(skipped.length?' and skipped '+skipped.join(', '):'')+'.';
          this.status(hasExisting?'Only '+available+' additional '+(available===1?'photo':'photos')+' can fit — '+tail:'Up to 2 photos allowed — '+tail,true);
        }
      };
    })();
    if(own){$('#claim-heading').text('Update your claim');{const parts=U.claimAnswer(own.ownership_answer);$('#c-when').val(parts?parts.when:'');$('#c-where').val(parts?parts.where:'');$('#c-answer').val(parts?parts.marks:own.ownership_answer);}$('#c-lost').val(lost.some(r=>r.item_id===own.related_lost_item_id)?own.related_lost_item_id:'');
      const asked=own.claim_status==='WITHDRAWN'?'You withdrew this claim earlier. Check the details and send it again.':own.review_note||'Add more identifying detail before submitting again.';
      $('#claim-review-note').empty().append($('<strong>').text(own.claim_status==='WITHDRAWN'?'Withdrawn claim':'Building Management asked:'),$('<p>').text(asked)).prop('hidden',false);
      $('#saved-claim-count').text(U.plural(kept.length,'private photo')+' already saved.').prop('hidden',!kept.length);$('#saved-claim-choice').prop('hidden',!kept.length);if(kept.length)$('#claim-upload').closest('details').prop('open',true);
      if(own.can_withdraw)$('#claim-withdraw').prop('hidden',false).on('click',function(){requestWithdraw(id,async()=>{U.flash('Claim withdrawn. You can claim this item again later while it is still available.');autosave.clear();guard.release();location.replace(app.base+'my-reports.html?tab=claims');},this);});}
    else{const best=item.matches.find(m=>lost.some(r=>r.item_id===m.item_id));if(best){$('#c-lost').val(best.item_id);$('#linked-suggestion').text('Suggested because your Lost report "'+U.titleParts(best.title).display+'" looks similar. Change it if needed.').prop('hidden',false);}}
    $('#claim-submit').text(submitLabel);
    $('#keep-claim-proof').on('change',function(){if(this.checked&&kept.length+upload.files.length>2){this.checked=false;upload.status('Remove new images before restoring saved evidence.',true);}});
    $('#c-lost').on('change',()=>{const linked=lost.find(r=>r.item_id===$('#c-lost').val());$('#linked-evidence-note').text(linked?.ownership_photo_count?U.plural(linked.ownership_photo_count,'private Lost photo')+' available to Building Management through this link.':'');}).trigger('change');
    $('#claim-form').on('submit',async function(event){
      event.preventDefault();
      if(sending||upload.busy)return;
      U.clearErrors();
      // Building Management's three desk questions, in visual order; every invalid field is linked and counted.
      const when=$('#c-when').val().trim(),where=$('#c-where').val().trim(),marks=$('#c-answer').val().trim();
      const problems=[];
      if(!when)problems.push(['when','#c-when','Say when you lost it, or write "Not sure".',true]);
      if(!where)problems.push(['where','#c-where','Say where you lost it, or write "Not sure".',true]);
      if(!marks)problems.push(['answer','#c-answer','Describe a mark or detail only the owner would know.',true]);
      else if(Array.from(marks).length<8)problems.push(['answer','#c-answer','Provide at least 8 characters of identifying detail.',false]);
      if(problems.length){
        problems.forEach(([key,selector,message])=>{$('[data-error="'+key+'"]').text(message).prop('hidden',false);$(selector).attr('aria-invalid','true');U.linkError(selector,key);});
        const allMissing=problems.every(p=>p[3]);
        $('#form-feedback').removeClass('success').attr('role','alert').text('Please fix '+U.plural(problems.length,allMissing?'required field':'field')+' highlighted below.').prop('hidden',false);
        U.revealField(problems[0][1]);
        return;
      }
      const answer=U.composeClaimAnswer(when,where,marks);
      const form=new FormData();
      const values={
        action:own?'resubmit':'submit',
        itemId:id,
        lostItemId:$('#c-lost').val(),
        answer,
        keep_photo_ids:JSON.stringify($('#keep-claim-proof').prop('checked')?kept:[])
      };
      Object.entries(values).forEach(([key,value])=>form.append(key,value));
      upload.append(form,'ownershipPhotos');
      sending=true;
      $('#claim-fields').prop('disabled',true);
      $('#claim-submit').prop('disabled',true).attr('aria-busy','true').text('Submitting…');
      try{
        const result=await app.request('claims.php',form);
        U.flash(own?'Claim resubmitted for review. You will get a notification when Building Management decides.':'Claim submitted. You will get a notification when Building Management decides.');
        const destination=app.base+'my-reports.html?tab=claims&claim='+encodeURIComponent(result.id);  // Usability test (8 Dec): land on Claims with the new claim highlighted; its own page is one tap away
        autosave.clear();
        guard.release();
        window.ReFindTheme?.rememberPageEntry?.(destination);
        location.replace(destination);
      }catch(e){
        $('#claim-fields').prop('disabled',false);
        await U.formError(e,{answer:'#c-answer',when:'#c-when',where:'#c-where',lostItemId:'#c-lost',ownershipPhotos:'#c-proof'});
      }finally{
        sending=false;
        $('#claim-fields').prop('disabled',false);
        $('#claim-submit').prop('disabled',false).removeAttr('aria-busy').text(submitLabel);
      }
    });
    const guard=U.guardUnsaved('#claim-form',()=>upload.files.length);
    const draft=U.takeDraft('claim');if(draft){U.applyDraft(draft);U.notify('Your session ended, so we kept what you typed. Photos can’t be kept, so add any photos again.');}
    const autosave=U.autosaveForm('#claim-form',()=>'claim:'+id,{skipRestore:!!draft,onClear:()=>guard.reset()});
    U.onSessionExpired(()=>{autosave.clear();U.saveDraft('claim','#claim-form');});
    $('#claim-form').prop('hidden',false);
    loading(false);
    document.body.dataset.ready='true';
  }
  async function activity(){
    let tab=['reports','claims','closed'].includes(params.get('tab'))?params.get('tab'):'reports',currentPage=validPage(params.get('page'));
    const claimsReadOnly=document.body.dataset.claimsReadOnly==='true',handoversUnavailable=document.body.dataset.handoversUnavailable==='true';
    // An older ?tab=claims&claim= link still highlights that card once; later tab or page changes do not bring it back.
    let highlight=tab==='claims'&&validId(params.get('claim'))?params.get('claim'):null;
    const tabCounts={reports:null,claims:null,closed:null,attention:false};
    function renderTabCounts(){
      [['reports',tabCounts.reports],['claims',tabCounts.claims],['closed',tabCounts.closed]].forEach(([key,n])=>{
        $('[data-tab-count="'+key+'"]').text(typeof n==='number'?String(n):'');
      });
      $('#claims-attention-dot,#claims-attention-sr').prop('hidden',!tabCounts.attention);
    }
    function claimPriority(claim,pickup){
      const returned=pickup?.handover_status==='COMPLETED',scheduled=pickup?.handover_status==='SCHEDULED';
      if(claim.claim_status==='NEED_MORE_INFO')return 0;
      if(claim.claim_status==='APPROVED'&&scheduled&&U.pickupPastDue(pickup))return 1;
      if(claim.claim_status==='APPROVED'&&scheduled)return 2;
      if(claim.claim_status==='APPROVED'&&!returned)return 3;
      if(claim.claim_status==='PENDING')return 4;
      if(returned)return 5;
      if(claim.claim_status==='WITHDRAWN')return 6;
      return 7;
    }
    const isActiveClaim=(claim,pickup)=>claimPriority(claim,pickup)<=4;
    const claimNeedsAction=(claim,pickup)=>claim.claim_status==='NEED_MORE_INFO'||(claim.claim_status==='APPROVED'&&pickup?.handover_status==='SCHEDULED');
    async function fetchAllClaimsAndPickups(){
      const allClaims=[],handover=[];
      let p=1,d;
      do{d=await get('claims.php',{page:p,limit:48});allClaims.push(...d.claims);p++;}while(p<=d.pages);
      if(!handoversUnavailable){
        let pickupPage=1,pickups;
        do{pickups=await get('handovers.php',{page:pickupPage,limit:48});handover.push(...pickups.handovers);pickupPage++;}
        while(pickupPage<=pickups.pages);
      }
      tabCounts.claims=allClaims.length;
      tabCounts.attention=allClaims.some(c=>claimNeedsAction(c,handover.find(h=>h.claim_id===c.claim_id)));
      return {allClaims,handover};
    }
    let summarySeq=0;
    async function syncMissingCounts(force=false){
      const seq=++summarySeq;
      try{
        const tasks=[];
        if(force||tabCounts.reports===null)tasks.push(get('items.php',{mine:1,active:1,limit:1}).then(d=>{if(seq===summarySeq)tabCounts.reports=d.total;}));
        if(force||tabCounts.closed===null)tasks.push(get('items.php',{mine:1,closed:1,limit:1}).then(d=>{if(seq===summarySeq)tabCounts.closed=d.total;}));
        if(force||tabCounts.claims===null)tasks.push(fetchAllClaimsAndPickups());
        if(tasks.length)await Promise.all(tasks);
        if(seq===summarySeq)renderTabCounts();
      }catch{}
    }
    // Approved, no time yet: the claim page says what happens next.
    const approvedNext='Approved. Building Management will set a pickup time and notify you.';
    const defaultPickupNotes=new Set(['Awaiting a pickup appointment.','Arrange pickup with Building Management.','Pickup scheduled by BM.','Physical return confirmed by BM.']);
    const customPickupNote=pickup=>{const text=String(pickup?.notes||'').trim();return text&&!defaultPickupNotes.has(text)?text:'';};
    const pickupCancelled=pickup=>pickup?.handover_status==='PENDING'&&Boolean(customPickupNote(pickup));
    // Round 4 (owner): a claim is a regular card - the item's photo, the claim status chip, the title, where it was found,
    // one status line - with a View details button. Everything else is on the claim's own page (my-reports.html?claim=).
    function claimView(claim,pickup){
      const returned=pickup?.handover_status==='COMPLETED',scheduled=pickup?.handover_status==='SCHEDULED',late=U.pickupPastDue(pickup),cancelled=pickupCancelled(pickup);
      let line;
      if(returned)line='Returned '+U.date(pickup.completed_at||claim.updated_at)+(pickup.pickup_location?' · '+pickup.pickup_location:'');
      else if(scheduled)line=late?'Pickup time passed · contact Building Management':'Pickup '+U.date(pickup.scheduled_at,true)+(pickup.pickup_location?' · '+pickup.pickup_location:'');
      else if(claim.claim_status==='APPROVED')line=cancelled?'Appointment cancelled · new pickup time being set':'Approved · pickup time being set';
      else line={PENDING:'Under review · sent '+U.date(claim.created_at),NEED_MORE_INFO:'Answer Building Management’s question',REJECTED:'Final for this item',WITHDRAWN:!claimsReadOnly&&claim.can_resubmit?'Withdrawn · you can claim again':'Withdrawn'}[claim.claim_status]||'';
      return {returned,scheduled,late,cancelled,line,code:returned?'COMPLETED':claim.claim_status,label:returned?'Returned':U.claimNames[claim.claim_status]};
    }
    function claimMedia(item,className){
      const media=$('<div>').addClass(className);
      if(item?.photos?.length){const img=$('<img>').attr({alt:'',loading:'lazy',decoding:'async',width:480,height:360});U.fadeImage(img,()=>img.replaceWith(U.noPhoto())).attr('src',U.thumbUrl(item.photos[0]));media.append(img);}
      else media.append(U.noPhoto());
      return media;
    }
    function claimActivityCard(claim,pickup,item){
      const view=claimView(claim,pickup),href=U.claimDetailUrl(claim.claim_id),display=U.titleParts(claim.title).display;
      const body=$('<div>').addClass('discovery-body').append(
        $('<div>').addClass('chips').append(U.stateChip(view.code,view.label),U.demoChip(claim.title)),
        $('<h2>').attr('title',claim.title).append($('<a>').addClass('card-details').attr('href',href).text(display)),
        item?$('<p>').addClass('card-meta card-where').text(U.locationText(item)):null,
        // Owner review: the status line and View details sit together at the bottom, so they line up across a row.
        $('<div>').addClass('claim-card-foot').append(
          view.line?$('<p>').addClass('card-meta claim-status-line').toggleClass('is-late',view.late).text(view.line):null,
          $('<a>').addClass('btn btn-outline claim-view').attr('href',href).append('View details',$('<span>').addClass('visually-hidden').text(' for '+display))));
      return $('<article>').addClass('discovery-card claim-card').attr('data-claim-id',claim.claim_id).append(claimMedia(item,'card-media'),body);
    }
    // Claim progress, drawn with the item page's journey styles: Submitted, Under review, Approved, Ready for pickup,
    // Returned. More info, Rejected and Withdrawn replace the step where the claim stopped.
    function claimSteps(claim,view,animate=false){
      const steps=[{label:'Submitted',help:'You sent ownership details'},{label:'Under review',help:'Building Management compares the details'},{label:'Approved',help:'Ownership verified'},{label:'Ready for pickup',help:'Collect it at the agreed time'},{label:'Returned',help:'Back with you'}];
      const status=claim.claim_status;let current=1,closedAt=-1;
      if(view.returned)current=4;else if(view.scheduled)current=3;else if(status==='APPROVED')current=2;
      else if(status==='REJECTED'){current=closedAt=2;steps[2]={label:'Rejected',help:'Final for this item'};steps.length=3;}
      else if(status==='WITHDRAWN'){current=closedAt=1;steps[1]={label:'Withdrawn',help:!claimsReadOnly&&claim.can_resubmit?'You can claim again':'No longer reviewed'};}
      else if(status==='NEED_MORE_INFO')steps[1]={label:'More info requested',help:'Answer Building Management’s question'};
      const list=$('<ol>').addClass('journey-steps claim-steps').attr({'aria-label':'Claim progress','data-steps':String(steps.length)});
      steps.forEach((step,index)=>{
        const state=index===current?'current':index<current?'done':'upcoming';
        const entry=$('<li>').addClass('journey-step is-'+state).toggleClass('is-closed',index===closedAt).append($('<span>').addClass('journey-dot').attr('aria-hidden','true'),$('<span>').addClass('journey-label').text(step.label),$('<span>').addClass('journey-help').text(step.help),$('<span>').addClass('visually-hidden').text(' · '+{current:'current step',done:'completed',upcoming:'not reached yet'}[state]));
        if(state==='current')entry.attr('aria-current','step').append($('<span>').addClass('journey-now').attr('aria-hidden','true').text('Now'));
        list.append(entry);
      });
      animateProgressFill(list,animate);
      return list;
    }
    function claimDetailParts(claim,pickup,item,reload,animateSteps=false){
      const view=claimView(claim,pickup),display=U.titleParts(claim.title).display,canResubmit=!claimsReadOnly&&claim.can_resubmit;
      const panel=(name,title)=>$('<section>').addClass('detail-card claim-panel '+name).append(title?$('<h2>').addClass('claim-panel-title').text(title):null);
      const lateJump=view.late?$('<p>').addClass('claim-status-line is-late').append('Pickup time passed · ',refs.pickup_desk?$('<a>').addClass('claim-desk-jump').attr('href','#claim-desk').text('contact Building Management'):'contact Building Management'):null;
      const status=panel('claim-status-panel').append(
        $('<div>').addClass('claim-status-head').append(U.stateChip(view.code,view.label),$('<p>').addClass('claim-dates').text('Submitted '+U.date(claim.created_at,true))),
        claimSteps(claim,view,animateSteps),
        // Non-overdue pickup details live once in the Pickup panel; keep only the overdue alert anchored to the desk card.
        lateJump);
      const itemPanel=panel('claim-item-panel').append(claimMedia(item,'claim-item-media'),$('<div>').addClass('claim-item-body').append(
        $('<span>').addClass('item-type').text(item?(item.item_type==='FOUND'?'Found item':'Lost item'):'Item'),
        $('<h2>').addClass('claim-item-title').attr('title',claim.title).text(display),U.demoChip(claim.title),
        item?$('<p>').addClass('card-meta card-where').text(U.locationText(item)):$('<p>').addClass('value-empty').text('This report is no longer available.'),
        item?$('<p>').addClass('card-meta').text(U.eventDate(item)):null,
        item?U.navAction(view.returned?'View returned item':'View item',U.itemUrl(claim.item_id)):null));
      const photos=Number(claim.ownership_photo_count);
      const answer=panel('claim-answer-panel','Your answer').append(
        claim.ownership_answer?(U.claimAnswerList(claim.ownership_answer)||$('<p>').addClass('claim-answer').text(claim.ownership_answer)):$('<p>').addClass('value-empty').text('No answer recorded.'),
        $('<p>').addClass('claim-photo-count').toggleClass('value-empty',!photos).text(photos?U.plural(photos,'private photo')+' shared with Building Management.':'No private photos shared.'));
      const approvedClaim=claim.claim_status==='APPROVED';
      let reviewNote=String(claim.review_note||'').trim();
      if(approvedClaim&&(view.scheduled||view.returned)&&reviewNote){
        reviewNote=reviewNote.replace(/\s*Building Management will set a pickup time and notify you\.?/i,'').trim()||'Ownership verified.';
      }
      const note=panel('claim-note-panel',approvedClaim?'Approval note':'Building Management’s note').append(
        reviewNote?$('<p>').addClass('claim-note').text(reviewNote):$('<p>').addClass('value-empty').text('No note yet.'),
        claim.claim_status==='REJECTED'?(()=>{
          // The recovery links flow inside the sentence, so the note stays one compact paragraph on every width.
          const line=$('<p>').text('A rejected claim is final for this item. ').append($('<a>').addClass('text-link').attr('href',app.base+'browse.html?type=FOUND').text('Browse other found items'));
          if(claim.related_lost_item_id)line.append(' · ',$('<a>').addClass('text-link').attr('href',U.itemUrl(claim.related_lost_item_id)).text('View my Lost report'));
          return $('<div>').addClass('context-note claim-rejected-note').append(line);
        })():null);
      let pick=null;
      if(view.returned||pickup||approvedClaim){
        // One authoritative Pickup panel: summary, BM's pickup note or cancellation reason, overdue note, and desk card.
        pick=panel('claim-pickup-panel','Pickup');
        const pickupNote=customPickupNote(pickup);
        if(view.returned){
          pick.append($('<p>').addClass('context-note pickup-summary').append($('<span>').addClass('note-label').text('Returned'),' · '+U.date(pickup.completed_at||claim.updated_at,true)+(pickup.pickup_location?' · '+pickup.pickup_location:'')));
          if(pickupNote)pick.append($('<div>').addClass('claim-pickup-note').append($('<p>').addClass('claim-pickup-note-label').text('Pickup note'),$('<p>').addClass('claim-note').text(pickupNote)));
        }else if(view.scheduled){
          pick.append($('<p>').addClass('context-note pickup-summary').append($('<span>').addClass('note-label').text('Your pickup'),' · '+U.date(pickup.scheduled_at,true)+(pickup.pickup_location?' · '+pickup.pickup_location:'')));
          if(pickupNote)pick.append($('<div>').addClass('claim-pickup-note').append($('<p>').addClass('claim-pickup-note-label').text('Pickup note'),$('<p>').addClass('claim-note').text(pickupNote)));
          if(view.late)pick.append($('<p>').addClass('past-due-note').text('This pickup time has passed. If you have not collected the item yet, contact Building Management to arrange a new time.'));
        }else if(view.cancelled){
          pick.append($('<p>').addClass('context-note pickup-summary').append($('<span>').addClass('note-label').text('Appointment cancelled'),' · Ownership stays approved. Building Management will set a new pickup time and notify you.'));
          pick.append($('<div>').addClass('claim-pickup-note').append($('<p>').addClass('claim-pickup-note-label').text('Cancellation reason'),$('<p>').addClass('claim-note').text(pickupNote)));
        }else pick.append($('<p>').addClass('context-note pickup-summary').text(approvedNext));
        if(!view.returned&&refs.pickup_desk)pick.append($('<p>').addClass('claim-desk-intro').text((view.scheduled?'Questions or need a different time?':'Questions about your pickup?')+' Contact Building Management:'),U.deskCard(refs.pickup_desk).attr('id','claim-desk'));
      }
      const actions=$('<div>').addClass('claim-detail-actions');
      if(canResubmit)actions.append($('<a>').addClass('btn btn-primary').attr('href',U.claimUrl(claim.item_id)).text(claim.claim_status==='WITHDRAWN'?'Claim again':'Update claim'));
      if(!claimsReadOnly&&claim.can_withdraw)actions.append($('<button>').addClass('text-button danger-text').attr('type','button').text('Withdraw claim').on('click',function(){requestWithdraw(claim.item_id,reload,this);}));
      // Desktop: the claim on the left, the item in a side column. Phones: one column, the item right after the status.
      return [$('<div>').addClass('claim-detail-main').append(status,answer,note,pick,actions.children().length?actions:null),$('<aside>').addClass('claim-detail-side').attr('aria-label','Claimed item').append(itemPanel)];
    }
    async function claimDetail(id){
      const box=$('#claim-detail'),listReturn=U.returnTarget();
      let stepsAnimated=false;
      // Back returns to the exact place in My Activity when the claim was opened from it in this tab.
      if(listReturn?.key==='my-reports')$('#claim-back').attr('href',listReturn.url).on('click',()=>U.markReturn());
      // Item and claim-edit pages opened from here say "Back to claim"; the list's own return point survives browser Back.
      U.trackReturn('claim-detail','Back to claim',{selector:'#claim-detail a[href*="item.html"], #claim-detail a[href*="claim.html"]',onLeave:false});
      const render=async()=>{clearPage();loading(true);$('#claim-back').prop('hidden',false);box.attr('aria-busy','true');try{
        if(!validId(id))throw {status:404};
        const claim=(await get('claims.php',{id})).claims[0];
        let pickup=null;
        if(!handoversUnavailable){let pickupPage=1,pickups;do{pickups=await get('handovers.php',{page:pickupPage,limit:48});pickup=pickups.handovers.find(h=>h.claim_id===claim.claim_id)||null;pickupPage++;}while(!pickup&&pickupPage<=pickups.pages);}
        let item=null;try{item=(await get('items.php',{id:claim.item_id})).item;}catch(e){if(![403,404].includes(e.status))throw e;}
        box.empty().append(claimDetailParts(claim,pickup,item,render,!stepsAnimated)).prop('hidden',false).removeAttr('aria-busy');
        stepsAnimated=true;
        document.title=U.titleParts(claim.title).display+' · Your claim · ReFind';
        loading(false);document.body.dataset.ready='true';
      }catch(e){box.removeAttr('aria-busy');
        if(e.status===404||e.code==='invalid_id'){loading(false);$('#claim-back').prop('hidden',true);box.empty().prop('hidden',false).append(U.empty('Claim not found','It may belong to another account, or the link is incomplete.',app.base+'my-reports.html?tab=claims','Back to My Activity'));document.body.dataset.ready='true';return;}
        failed(e);}};
      bindRetry(render);await render();
    }
    // The next thing a reporter can do for an active report, using data already in the list.
    function activityNext(item){
      const lost=item.item_type==='LOST',claimsTab=app.base+'my-reports.html?tab=claims';
      if(item.status_code==='HANDOVER')return lost?{text:'Ownership verified.',href:claimsTab,label:handoversUnavailable?'View my claim':'See pickup details'}:{text:'Ownership verified. Building Management arranges the return with the owner.'};
      // An own Lost report that cannot be edited while Open/Possible match is linked to an active claim.
      if(lost&&!item.can_edit&&!item.matched_item_id&&['OPEN','POTENTIAL_MATCH'].includes(item.status_code))return {text:'',href:claimsTab,label:'Follow my claim'};
      if(item.status_code==='POTENTIAL_MATCH')return {text:lost?'A Found report may match yours.':'A Lost report may match. Building Management verifies any claim.',href:U.itemUrl(item.item_id)+'#match-section',label:lost?'Compare matches':'See similar reports'};
      if(item.status_code==='OPEN')return {text:lost?'No possible matches yet. You will get a notification when one is suggested.':'No possible matches yet.'};
      return null;
    }
    // The current cards stay (dimmed, aria-busy) until the new ones are built, so changing tab or page never collapses
    // the grid. New cards are built off-page in `box` and swapped in at once.
    async function load(next=currentPage,refreshSummary=false){currentPage=next;clearPage();loading(true);tabState('[data-activity]','data-activity',tab);const results=$('#activity-results').attr('aria-busy','true'),box=$('<div>');try{
      let focusTarget=null;const claimTarget=tab==='claims'?highlight:null;
      if(tab==='claims'){
        const {allClaims,handover}=await fetchAllClaimsAndPickups();
        const pickupOf=claim=>handover.find(h=>h.claim_id===claim.claim_id);
        const sorted=[...allClaims].sort((a,b)=>{
          const pa=claimPriority(a,pickupOf(a)),pb=claimPriority(b,pickupOf(b));
          if(pa!==pb)return pa-pb;
          const ta=new Date(a.updated_at||a.created_at||0).getTime(),tb=new Date(b.updated_at||b.created_at||0).getTime();
          if(tb!==ta)return tb-ta;
          return Number(b.claim_id)-Number(a.claim_id);
        });
        const activeCount=sorted.filter(c=>isActiveClaim(c,pickupOf(c))).length,pastCount=sorted.length-activeCount;
        let list=sorted;
        if(claimTarget&&!list.some(c=>c.claim_id===claimTarget)){
          try{const specific=await get('claims.php',{id:claimTarget});list=[...specific.claims,...list];}
          catch(e){
            if(e.status!==404)throw e;
            box.append($('<p>').attr('role','status').text('The linked claim is unavailable.'));
          }
        }
        const perPage=24,pages=Math.max(1,Math.ceil(list.length/perPage));
        if(list.length&&currentPage>pages)return load(pages,refreshSummary);
        if(claimTarget){const idx=list.findIndex(c=>c.claim_id===claimTarget);if(idx>=0)currentPage=Math.floor(idx/perPage)+1;}
        const pageClaims=list.slice((currentPage-1)*perPage,currentPage*perPage);
        // Each card shows its item's photo and place: one public item read per distinct item on this page, in parallel,
        // before the cards are built (the current cards stay meanwhile), so nothing pops in afterwards.
        const items={};
        await Promise.all([...new Set(pageClaims.map(claim=>claim.item_id))].map(async id=>{try{items[id]=(await get('items.php',{id})).item;}catch(e){if(![403,404].includes(e.status))throw e;}}));
        pageClaims.forEach(claim=>{
          box.append(claimActivityCard(claim,pickupOf(claim),items[claim.item_id]));
        });
        if(!pageClaims.length)box.append(U.empty('No claims yet',claimsReadOnly?'Your submitted claims appear here.':'Open an eligible Found report to submit ownership details.',app.base+'browse.html?type=FOUND','Explore Found reports'));
        $('#activity-count').text(U.plural(list.length,'claim')+(activeCount&&pastCount?' · active first':''));
        U.pager({page:currentPage,pages},next=>{highlight=null;return load(next);},'#activity-count');
      }else{const pre=takePrefetch('activityItems');const data=(pre&&await pre)||await get('items.php',{mine:1,page:currentPage,limit:24,...(tab==='closed'?{closed:1}:{active:1})});
        if(data.total&&currentPage>data.pages)return load(data.pages,refreshSummary);
        if(tab==='closed')tabCounts.closed=data.total;
        else tabCounts.reports=data.total;
        data.items.forEach(item=>{const card=U.card(item),step=tab==='reports'?activityNext(item):null;
          const index=item.visual_index;if(index&&(index.ready||index.pending||index.failed))card.find('.discovery-body').append($('<p>').addClass('card-meta visual-index-status').text('Photo indexing · '+index.ready+' searchable · '+index.pending+' pending · '+index.failed+' failed'));
          if(step){const line=$('<p>').addClass('card-next').text(step.text);if(step.href)line.append(step.text?' ':'',$('<a>').addClass('text-link').attr('href',step.href).text(step.label));card.find('.discovery-body').append(line);}
          // Delete stays available (with its confirmation) but no longer competes visually with Edit.
          if(item.can_edit)card.append($('<div>').addClass('own-report-actions').append(U.navAction('Edit report',app.base+'report.html?edit='+item.item_id),$('<button>').addClass('text-button danger-text btn-report-delete record-delete').attr('type','button').text('Delete').on('click',function(){requestDelete(item.item_id,()=>load(currentPage,true),this);})));else if(item.edit_locked_reason)card.find('.discovery-body').append($('<p>').addClass('small muted').text(item.edit_locked_reason));box.append(card);});
        if(!data.items.length){
          if(tab==='closed')box.append(U.empty('No closed reports','Your reports that were returned or never retrieved appear here.').append($('<p>').append($('<a>').addClass('text-link').attr('href',app.base+'history.html').text('Browse campus history'))));
          else box.append(U.empty('No active reports','Your own reports appear here.'));
        }
        const reportLabel=tab==='closed'?'closed report':'active report';
        $('#activity-count').text(U.plural(data.total,reportLabel));U.pager(data,next=>load(next),'#activity-count');}
      results.empty().append(box.children()).toggleClass('activity-claims',tab==='claims').removeAttr('aria-busy');
      const urlQ=query({tab,page:currentPage>1?currentPage:'',claim:claimTarget||''});
      history.replaceState(null,'',app.base+'my-reports.html?'+urlQ);
      if(claimTarget){const target=results.find('[data-claim-id]').filter(function(){return $(this).attr('data-claim-id')===claimTarget;});target.addClass('selected-claim').attr('tabindex','-1');focusTarget=target[0];}
      renderTabCounts();
      loading(false);
      await syncMissingCounts(refreshSummary);
      document.body.dataset.ready='true';if(focusTarget)U.focusRecord(focusTarget);}catch(e){results.removeAttr('aria-busy');failed(e);}}
    // my-reports.html?claim=<id> without a tab is that claim's own page (the view renders its shell on the server).
    if(params.get('claim')!==null&&!params.has('tab')){await claimDetail(params.get('claim'));return;}
    $('[data-activity]').on('click',function(){tab=$(this).attr('data-activity');highlight=null;load(1);});
    bindRetry(load);U.trackReturn('my-reports','Back to My Activity');await load();U.restoreReturn('my-reports');
  }
  async function notifications(){
    U.clearItemStack();
    let currentPage=validPage(params.get('page')),restore=validId(params.get('notification'))?params.get('notification'):null,filter=params.get('filter')==='unread'?'unread':'';
    const readOnly=document.body.dataset.notificationsReadOnly==='true'; // Phase 7: read-marking is a separate, unapproved write
    async function load(next=currentPage){currentPage=next;clearPage();loading(true);tabState('[data-note-filter]','data-note-filter',filter);
      try{const pre=takePrefetch('notifications');const data=(pre&&await pre)||await get('notifications.php',{page:currentPage,limit:24,...(filter?{unread:'1'}:{})}),box=$('#notification-results').empty();let lastGroup='';
        if(data.total&&currentPage>data.pages)return load(data.pages);
        $('#mark-all-read').prop('hidden',readOnly||!data.unread_count);
        let groupSection=null,groupIndex=0;
        for(const note of data.notifications){
          const group=U.campusDay(note.created_at)===U.campusDay()?'Today':'Earlier';
          if(group!==lastGroup){
            const groupId='notification-group-'+(++groupIndex);
            groupSection=$('<section>').addClass('notification-group').attr('aria-labelledby',groupId).append($('<h2>').addClass('notification-group-title').attr('id',groupId).text(group));
            box.append(groupSection);lastGroup=group;
          }
          const heading=$('<h3>').addClass('notification-title').attr({id:'notification-title-'+note.notification_id,tabindex:'-1'}).text(note.title);
          const titleLine=$('<div>').addClass('notification-title-line').append(heading);
          if(!Number(note.is_read))titleLine.append($('<span>').addClass('notification-unread').text('Unread'));
          const content=$('<div>').addClass('notification-content').append(titleLine);
          if(note.item_title){
            const context=$('<div>').addClass('notification-context').append($('<p>').addClass('notification-item').text(U.titleParts(note.item_title).display));
            const demo=U.titleParts(note.item_title).demo;if(demo)context.append($('<span>').addClass('notification-demo').text(demo));
            content.append(context);
          }
          content.append($('<p>').addClass('notification-message').text(note.pickup_event?U.pickupMessage(note.pickup_event,note.created_at):note.message));
          const card=$('<article>').addClass('notification-card').toggleClass('unread',!Number(note.is_read)).attr({'data-notification-id':note.notification_id,'aria-labelledby':heading.attr('id')}).append(content,$('<time>').addClass('notification-time').text(U.date(note.created_at,true)));
          const actions=$('<div>').addClass('notification-actions');
          const mark=async()=>{const result=await app.request('notifications.php',{id:note.notification_id});shell.setUnread(result.unread_count);note.is_read=1;card.removeClass('unread');card.find('.mark-read,.notification-unread').remove();$('#mark-all-read').prop('hidden',!result.unread_count);};
          if(!readOnly&&!Number(note.is_read))actions.append($('<button>').addClass('text-button mark-read').attr('type','button').text('Mark as read').on('click',async function(){const button=$(this).prop('disabled',true);try{await mark();const destination=card.find('a.notification-destination').first();(destination.length?destination:heading).trigger('focus');}catch(e){U.showError(e);button.prop('disabled',false);}}));
          let target=null,label='View item';
          if(note.claim_id){if(app.state.user.role==='STUDENT'){target=U.claimDetailUrl(note.claim_id);label=(note.notification_type==='HANDOVER_COMPLETE'||note.pickup_event?.operation==='complete')?'View claim summary':(note.notification_type==='HANDOVER_RELEASE'||note.pickup_event?.operation==='release')?'View my claim':note.pickup_event?'View my pickup':'View my claim';}else if(note.notification_type?.startsWith('HANDOVER_')&&note.handover_id){target=app.base+'admin.html?tab=handover&handover='+note.handover_id;label='View pickup';}else{target=app.base+'admin.html?tab=claims&claim='+note.claim_id;label='Review claim';}}
          else if(note.item_id)target=U.itemUrl(note.item_id)+'&'+new URLSearchParams({origin:'notifications',notification_page:currentPage,notification:note.notification_id,...(filter?{notification_filter:filter}:{})});
          // Following an unread link marks it read first; modified clicks (new tab) stay native.
          if(target)actions.prepend($('<a>').addClass('text-link notification-destination').attr('href',target).text(label).on('click',async function(e){if(readOnly||Number(note.is_read))return;if(e.ctrlKey||e.metaKey||e.shiftKey||e.button===1){mark().catch(()=>{});return;}e.preventDefault();try{await mark();}catch{}if(e.originalEvent?.isTrusted&&!e.altKey)window.ReFindTheme?.rememberPageEntry?.(target);location.assign(target);}).on('auxclick',function(e){if(!readOnly&&e.button===1&&!Number(note.is_read))mark().catch(()=>{});}));
          if(actions.children().length)card.append(actions);
          groupSection.append(card);
        }
        if(!data.notifications.length)box.append(filter?U.empty('No unread updates','You have read everything. Choose All to see earlier updates.'):U.empty('You are all caught up','Report and claim updates will appear here.'));
        const locationQuery=new URLSearchParams({...(filter?{filter}:{}),...((currentPage>1||restore)?{page:currentPage}:{}),...(restore?{notification:restore}:{})});
        history.replaceState(history.state,'',app.base+'notifications.html'+(locationQuery.size?'?'+locationQuery:''));
        U.pager(data,next=>load(next),'#notification-results');loading(false);document.body.dataset.ready='true';
        if(restore){U.focusRecord(box.find('[data-notification-id="'+restore+'"] .notification-title')[0]||box[0]);restore=null;}
      }catch(e){failed(e);}
    }
    $('#mark-all-read').on('click',async function(){const button=$(this).prop('disabled',true).attr('aria-busy','true').text('Marking…');try{const result=await app.request('notifications.php',{action:'read_all'});shell.setUnread(result.unread_count);await load(currentPage);U.notify('All notifications are marked as read.');$('#shell-feedback').trigger('focus');}catch(e){U.showError(e);}finally{button.prop('disabled',false).removeAttr('aria-busy').text('Mark all as read');}});
    $('[data-note-filter]').on('click',function(){filter=$(this).attr('data-note-filter');restore=null;load(1);});
    bindRetry(load);await load();
  }
  async function historyPage(){
    // History is the archive of closed reports; active reports live in Explore.
    const views=['all','returned','unclaimed','lost','found'];let tab=views.includes(params.get('view'))?params.get('view'):'all',currentPage=validPage(params.get('page')),timer;
    $('#history-q').val(params.get('q')||'');
    async function load(next=currentPage){currentPage=next;clearPage();loading(true);tabState('[data-history]','data-history',tab);const values={q:$('#history-q').val().trim(),view:tab==='all'?'':tab,page:currentPage};
      try{const pre=takePrefetch('history');const data=(pre&&await pre)||await get('items.php',{q:values.q,page:currentPage,closed:'1',...(['lost','found'].includes(tab)?{type:tab.toUpperCase()}:{}),...(tab==='returned'?{status:'RESOLVED'}:{}),...(tab==='unclaimed'?{status:'UNCLAIMED_CLOSED'}:{})});
        if(data.total&&currentPage>data.pages)return load(data.pages);
        $('#result-count').text(U.plural(data.total,'closed report'));
        const box=$('#history-results').empty();
        if(data.items.length){data.items.forEach(item=>box.append(U.card(item)));}
        else{
          const bmUser=app.state.user?.role==='BUILDING_MANAGEMENT';
          const activeHref=bmUser?app.base+'admin.html?tab=reports'+(values.q?'&'+query({q:values.q}):''):app.base+'browse.html'+(values.q?'?'+query({q:values.q}):'');
          const emptyBox=$('<div>').addClass('empty-state').append(
            $('<h2>').text('No history results'),
            $('<p>').append('Try another view or search. Active reports are in ',$('<a>').addClass('text-link').attr('href',activeHref).text(bmUser?'Reports':'Explore'),'.')
          );
          if(values.q||tab!=='all'){
            const actions=$('<div>').addClass('empty-state-actions');
            if(values.q)actions.append($('<button>').addClass('btn btn-outline').attr({type:'button',id:'history-clear-search'}).text('Clear search').on('click',()=>{$('#history-q').val('');load(1);}));
            if(tab!=='all')actions.append($('<button>').addClass('btn btn-outline').attr('type','button').text('Show all closed').on('click',()=>{tab='all';load(1);}));
            emptyBox.append(actions);
          }
          box.append(emptyBox);
        }
        U.pager(data,next=>load(next),'#result-count');history.replaceState(null,'',app.base+'history.html'+(query(values)?'?'+query(values):''));loading(false);document.body.dataset.ready='true';}catch(e){failed(e);}}
    $('[data-history]').on('click',function(){tab=$(this).attr('data-history');load(1);});$('#history-q').on('input',()=>{clearTimeout(timer);timer=setTimeout(()=>load(1),200);});bindRetry(load);U.trackReturn('history','Back to History');await load();U.restoreReturn('history');}
  async function fetchOwnClaims(){
    if(app.state.user?.role!=='STUDENT')return [];
    const all=[];let p=1,d;
    do{d=await get('claims.php',{page:p,limit:48});all.push(...d.claims);p++;}while(p<=d.pages);
    return all;
  }
  async function homeDiscovery(){
    if(app.state.user?.role!=='STUDENT')return;
    if(visualEnabled&&window.PhotoSearch)new PhotoSearch({field:$('#member-home .search-row .search-field'),after:'#member-home .search-row',onPrepare:async blob=>{await PhotoSearch.stash(blob);location.assign(app.base+'browse.html?type=found');}});
    U.trackReturn('home','Back to Home');
    const homeGrid=$('#home-reports');
    const homeSkel=setTimeout(()=>{if(!homeGrid.children().length)homeGrid.append(U.skeleton(innerWidth>=680?4:2));},150);
    $('#home-discovery').prop('hidden',false);
    try{
      const pre=takePrefetch('homeItems');
      const [data,claims,matches]=await Promise.all([
        (pre&&pre.then(d=>d||get('items.php',{limit:4,active:'1'})))||get('items.php',{limit:4,active:'1'}),
        fetchOwnClaims().catch(()=>[]),
        get('items.php',{mine:'1',status:'POTENTIAL_MATCH',limit:1}).catch(()=>null)
      ]);
      clearTimeout(homeSkel);
      showList('#home-reports',data.items,'No reports yet','Create a Lost or Found report to get started.');
      const replyCount=claims.filter(c=>c.claim_status==='NEED_MORE_INFO').length;
      const pickupCount=claims.filter(c=>c.claim_status==='APPROVED'&&c.item_status==='HANDOVER').length;
      const matchCount=Number(matches?.total||0);
      const parts=[];
      if(replyCount)parts.push(U.plural(replyCount,'claim')+(replyCount===1?' needs your reply':' need your reply'));
      if(pickupCount)parts.push(pickupCount===1?'1 pickup ready':pickupCount+' pickups ready');
      if(matchCount)parts.push(U.plural(matchCount,'possible match','possible matches'));
      if(parts.length){
        const urgent=replyCount>0||pickupCount>0;
        $('#home-urgent-cue')
          .text(parts.join(' · '))
          .toggleClass('is-urgent',urgent)
          .prop('hidden',false);
        $('#home-follow').attr({
          href:app.base+(urgent?'my-reports.html?tab=claims':'my-reports.html?tab=reports'),
          'aria-describedby':'home-urgent-cue'
        });
      }
    }catch(e){clearTimeout(homeSkel);$('#home-reports').empty().append(U.empty('Recent reports could not load','Refresh the page to try again.'));}
    $('#home-discovery').prop('hidden',false);document.body.dataset.studentReady='true';U.restoreReturn('home');
  }
  const refsJob=page==='home'?null:U.getReferences().catch(()=>null);
  try{const state=await shell.ready;U.showFlash();$('[data-student-only]').prop('hidden',state.user?.role!=='STUDENT');visualEnabled=state.visual_search_enabled===true;if(page==='home'){await homeDiscovery();return;}if(!state.authenticated)return;refs=(await refsJob)||await U.getReferences();const controllers={browse:discovery,item:itemDetail,report:reportForm,claim:claimForm,'my-reports':activity,notifications,history:historyPage};if(controllers[page])await controllers[page]();}catch(e){failed(e);$('#retry-page').off('click.student').on('click.student',()=>location.reload());}
});

// Phones: a group of four or more view tabs becomes one labelled select. It drives the same buttons, so every page
// keeps its own handlers, URL and state; the CSS shows it only on narrow screens.
$(function(){
  document.querySelectorAll('.type-tabs').forEach(group=>{
    const tabs=[...group.querySelectorAll('button.type-tab')];
    if(tabs.length<4)return;
    const select=$('<select>').addClass('form-select compact-tabs').attr('aria-label',group.getAttribute('aria-label')||'View');
    tabs.forEach((tab,index)=>select.append($('<option>').val(String(index)).text(tab.textContent.trim())));
    const sync=()=>select.val(String(Math.max(0,tabs.findIndex(tab=>tab.classList.contains('active')))));
    select.on('change',()=>tabs[Number(select.val())].click());
    tabs.forEach(tab=>new MutationObserver(sync).observe(tab,{attributes:true,attributeFilter:['class','aria-pressed']}));
    group.classList.add('has-compact-select');$(group).after(select);sync();
  });
});

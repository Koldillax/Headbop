(() => {
  const STORAGE_KEY = 'headbop_studio_pro_v3';
  const MAX_HISTORY = 50;

  // Default Factory State
  function createDefaultChar(index) {
    const spreadX = [-140, 0, 140, -210, 210, -70, 70, 0];
    return {
      tilt: 11,
      roll: 2,
      drop: 15,
      sway: 4,
      pivotX: 50,
      pivotY: 62,
      offsetX: spreadX[index] || 0,
      offsetY: 0,
      scale: 100,
      beatDelay: 0,
      motionSpeed: 1, bend: 0, bendSpeed: 1, bendDirection: 1, bendSegments: 32, bendFalloff: 1, bendPhase: 0, bendSecondary: 0
    };
  }

  function createDefaultState() {
    return {
      numCharacters: 3,
      selectedChar: 0,
      showPivots: true,
      redHighlight: true,
      physicsStyle: 'elastic',
      hitSpeed: 0.24,
      returnSpeed: 0.65,
      elasticity: 35,
      bodyBounce: 6,
      bodySway: 8,
      bodyRock: 1.5,
      bodySquash: 2.5,
      bodySwaySpeed: 1, bodySwayPhase: 0, bodySwaySecondary: 0, bodySwayVertical: 0,
      headLag: 0.08,
      bpm: 112,
      countdown: true,
      outerMargin: 16,
      camShake: 12,
      zoomPunch: 3,
      guides: false,
      layerOrder: ['base-body', ...Array.from({length:8},(_,i)=>`body-${i}`), ...Array.from({length:8},(_,i)=>`head-${i}`)],
      characters: Array.from({ length: 8 }, (_, i) => createDefaultChar(i)),
      bodySettings: Array.from({ length: 8 }, () => ({bodyBounce:6,bodySway:8,bodyRock:1.5,bodySquash:2.5,bodySwaySpeed:1,bodySwayPhase:0,bodySwaySecondary:0,bodySwayVertical:0,headLag:0.08})),
      extraHeadOffsets: Array.from({length:8},()=>[]),
      extraHeadSettings: Array.from({length:8},()=>[]),
      extraHeadNames: Array.from({length:8},()=>[]),
      mainPartNames: Array(8).fill('Main Part')
    };
  }

  // Persistence & Undo/Redo Stacks
  let state = loadState();
  let selectedPartIndex = -1; // -1 = main part, 0..4 = additional parts
  if (!Array.isArray(state.extraHeadOffsets)) state.extraHeadOffsets = Array.from({length:8},()=>[]);
  state.extraHeadOffsets = Array.from({length:8},(_,i)=>Array.isArray(state.extraHeadOffsets[i])?state.extraHeadOffsets[i]:[]);
  state.extraHeadSettings = Array.from({length:8},(_,i)=>Array.isArray(state.extraHeadSettings?.[i])?state.extraHeadSettings[i]:[]);
  state.extraHeadNames = Array.from({length:8},(_,i)=>Array.isArray(state.extraHeadNames?.[i])?state.extraHeadNames[i]:[]);
  state.mainPartNames = Array.from({length:8},(_,i)=>state.mainPartNames?.[i]||'Main Part');
  let undoStack = [];
  let redoStack = [];

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('headbop_studio_pro_v2');
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const base = createDefaultState();
      return {
        ...base,
        ...parsed,
        layerOrder: Array.isArray(parsed.layerOrder) ? parsed.layerOrder : base.layerOrder,
        characters: Array.from({ length: 8 }, (_, i) => ({
          ...createDefaultChar(i),
          ...(parsed.characters && parsed.characters[i] ? parsed.characters[i] : {})
        })),
        bodySettings: Array.from({length:8},(_,i)=>({bodyBounce:6,bodySway:8,bodyRock:1.5,bodySquash:2.5,bodySwaySpeed:1,bodySwayPhase:0,bodySwaySecondary:0,bodySwayVertical:0,headLag:0.08,...((parsed.bodySettings&&parsed.bodySettings[i])||{})})),
        extraHeadOffsets: Array.from({length:8},(_,i)=>Array.isArray(parsed.extraHeadOffsets?.[i]) ? parsed.extraHeadOffsets[i].slice(0,5).map(o=>({x:Number(o.x)||0,y:Number(o.y)||0})) : []),
        extraHeadSettings: Array.from({length:8},(_,i)=>Array.isArray(parsed.extraHeadSettings?.[i])?parsed.extraHeadSettings[i].slice(0,5):[]),
        extraHeadNames: Array.from({length:8},(_,i)=>Array.isArray(parsed.extraHeadNames?.[i])?parsed.extraHeadNames[i].slice(0,5):[]),
        mainPartNames: Array.from({length:8},(_,i)=>parsed.mainPartNames?.[i]||'Main Part')
      };
    } catch (e) {
      return createDefaultState();
    }
  }

  function saveCanvasSize() { try { localStorage.setItem('headbop_canvas_size_v1', JSON.stringify({width:canvas.width,height:canvas.height})); } catch(e) {} }
  function restoreCanvasSize() { try { const z=JSON.parse(localStorage.getItem('headbop_canvas_size_v1')||'null'); if(z&&z.width>0&&z.height>0){canvas.width=z.width;canvas.height=z.height;} } catch(e) {} }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      const badge = document.getElementById('saveStatus');
      badge.textContent = 'Saved to Browser';
      clearTimeout(badge._t);
      badge._t = setTimeout(() => { badge.textContent = 'Auto-Saved'; }, 1200);
    } catch (e) {
      console.warn('LocalStorage save failed:', e);
    }
  }

  let pendingBeforeDrag = null;

  function beginEdit() {
    if (!pendingBeforeDrag) {
      pendingBeforeDrag = clone(state);
    }
  }

  function commitEdit(previousSnapshot = null) {
    const prev = previousSnapshot || pendingBeforeDrag;
    pendingBeforeDrag = null;
    if (prev && JSON.stringify(prev) !== JSON.stringify(state)) {
      undoStack.push(prev);
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack = [];
    }
    saveState();
    updateHistoryUI();
  }

  function instantMutation(mutatorFn) {
    const prev = clone(state);
    mutatorFn(state);
    commitEdit(prev);
    syncAllUI();
  }

  function undo() {
    if (undoStack.length === 0) return;
    redoStack.push(clone(state));
    state = undoStack.pop();
    saveState();
    updateHistoryUI();
    syncAllUI();
  }

  function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(clone(state));
    state = redoStack.pop();
    saveState();
    updateHistoryUI();
    syncAllUI();
  }

  function resetAll() {
    if (!confirm('Reset all settings, sliders, and character positions back to default?')) return;
    const prev = clone(state);
    state = createDefaultState();
    undoStack.push(prev);
    redoStack = [];
    Object.keys(assets).forEach(k => {
      if (k === 'heads') assets.heads = Array(8).fill(null);
      else if (k === 'extraHeads') assets.extraHeads = Array.from({length:8},()=>[]);
      else if (k === 'bodyParts') assets.bodyParts = Array(8).fill(null);
      else assets[k] = null;
    });
    ['upload-bg','upload-bodies'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('status-bg').textContent = 'Default Studio';
    document.getElementById('status-bodies').textContent = 'No base body';
    rebuildBodyUploadRows();
    rebuildLayerOrderUI();
    document.getElementById('bodyUploadsContainer').innerHTML='';
    document.getElementById('layerOrderContainer').innerHTML='';
    canvas.width = 720; canvas.height = 720;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('headbop_studio_pro_v2');
    localStorage.removeItem('headbop_assets_v1');
    localStorage.removeItem('headbop_canvas_size_v1');
    try{indexedDB.deleteDatabase('HeadBopStudioAssets');assetDBPromise=null;}catch(e){}
    updateHistoryUI();
    syncAllUI();
  }

  function updateHistoryUI() {
    document.getElementById('btnUndo').disabled = undoStack.length === 0;
    document.getElementById('btnRedo').disabled = redoStack.length === 0;
  }

  // Image Assets (Runtime memory)
  const assets = {
    bg: null,
    bodies: null,
    bodyParts: Array(8).fill(null),
    heads: Array(8).fill(null),
    extraHeads: Array.from({length:8},()=>[])
  };

  function imageBounds(img) {
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
      const x = c.getContext('2d', {willReadFrequently:true});
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0,0,c.width,c.height).data;
      let minX=c.width,minY=c.height,maxX=-1,maxY=-1;
      for(let y=0;y<c.height;y+=2) for(let xx=0;xx<c.width;xx+=2) {
        if(d[(y*c.width+xx)*4+3] > 12) { minX=Math.min(minX,xx);minY=Math.min(minY,y);maxX=Math.max(maxX,xx);maxY=Math.max(maxY,y); }
      }
      return maxX < 0 ? {x:0,y:0,w:c.width,h:c.height} : {x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1};
    } catch(e) { return {x:0,y:0,w:img.width,h:img.height}; }
  }

  let assetDBPromise = null;
  function openAssetDB(){
    if(!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB unavailable'));
    if(!assetDBPromise) assetDBPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('HeadBopStudioAssets',1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('assets'))req.result.createObjectStore('assets');};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    return assetDBPromise;
  }
  async function persistAsset(key, dataUrl, name) {
    try { const db=await openAssetDB(); await new Promise((resolve,reject)=>{const tx=db.transaction('assets','readwrite');tx.objectStore('assets').put({dataUrl,name},key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);}); }
    catch(e){ try { const all=JSON.parse(localStorage.getItem('headbop_assets_v1')||'{}');all[key]={dataUrl,name};localStorage.setItem('headbop_assets_v1',JSON.stringify(all)); } catch(err){console.warn('Could not save image; browser storage is full.',err);} }
  }
  async function removePersistedAsset(key){
    try{const db=await openAssetDB();await new Promise((resolve,reject)=>{const tx=db.transaction('assets','readwrite');tx.objectStore('assets').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}catch(e){}
    try{const all=JSON.parse(localStorage.getItem('headbop_assets_v1')||'{}');delete all[key];localStorage.setItem('headbop_assets_v1',JSON.stringify(all));}catch(e){}
  }
  async function restoreAssets() {
    const entries=new Map();
    try { const db=await openAssetDB(); const rows=await new Promise((resolve,reject)=>{const tx=db.transaction('assets','readonly'),store=tx.objectStore('assets'),kr=store.getAllKeys(),vr=store.getAll();tx.oncomplete=()=>resolve(kr.result.map((k,i)=>[k,vr.result[i]]));tx.onerror=()=>reject(tx.error);}); rows.forEach(([k,v])=>entries.set(k,v)); } catch(e){}
    try { const legacy=JSON.parse(localStorage.getItem('headbop_assets_v1')||'{}');Object.entries(legacy).forEach(([k,v])=>{if(!entries.has(k))entries.set(k,v);}); } catch(e){}
    for(const [key,item] of entries){ if(!item?.dataUrl)continue; const img=new Image(); img.onload=()=>{
      img._fileName=item.name||'Restored image';img._bounds=imageBounds(img);
      if(key==='bg'){assets.bg=img;document.getElementById('status-bg').textContent=img._fileName;}
      else if(key==='bodies'){assets.bodies=img;document.getElementById('status-bodies').textContent=img._fileName;rebuildBodyUploadRows();rebuildLayerOrderUI();}
      else if(key.startsWith('body-')){const i=Number(key.slice(5));if(i>=0&&i<8){assets.bodyParts[i]=img;rebuildBodyUploadRows();rebuildLayerOrderUI();}}
      else if(key.startsWith('head-')){const i=Number(key.slice(5));if(i>=0&&i<8){assets.heads[i]=img;rebuildHeadUploadRows();rebuildPartSelector();}}
      else if(key.startsWith('extra-head-')){const a=key.split('-'),i=Number(a[2]),j=Number(a[3]);if(i>=0&&i<8&&j>=0&&j<5){assets.extraHeads[i][j]=img;rebuildHeadUploadRows();rebuildPartSelector();}}
      if((key==='bg'||key==='bodies')&&!localStorage.getItem('headbop_canvas_size_v1')){canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;saveCanvasSize();}
    };img.onerror=()=>console.warn('Could not restore image',key);img.src=item.dataUrl; }
  }
  function handleImageUpload(file, callback, key) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        img._fileName=file.name; img._bounds=imageBounds(img);
        persistAsset(key, e.target.result, file.name);
        callback(img, file.name);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // Slider Definitions
  const headSliderDefs = [
    { key: 'tilt', label: 'Downward Tilt Angle', min: -35, max: 35, step: 1, unit: '°' },
    { key: 'roll', label: 'Side-to-Side Head Roll', min: -25, max: 25, step: 1, unit: '°' },
    { key: 'drop', label: 'Head Bop Drop (Bounce)', min: -60, max: 60, step: 1, unit: ' px' },
    { key: 'sway', label: 'Side Sway Follow-Through', min: -40, max: 40, step: 1, unit: ' px' },
    { key: 'pivotX', label: 'Neck Pivot X', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'pivotY', label: 'Neck Pivot Y', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'offsetX', label: 'Offset X', min: -350, max: 350, step: 1, unit: ' px' },
    { key: 'offsetY', label: 'Offset Y', min: -350, max: 350, step: 1, unit: ' px' },
    { key: 'scale', label: 'Head Scale', min: 30, max: 200, step: 1, unit: '%' },
    { key: 'beatDelay', label: 'Beat Delay', min: -0.5, max: 0.5, step: 0.05, unit: '' },
    { key: 'motionSpeed', label: 'Part Motion Speed', min: 0.1, max: 3, step: 0.05, unit: 'x' },
    { key: 'bend', label: 'Rig Bend Amount', min: -100, max: 100, step: 1, unit: ' px' },
    { key: 'bendSpeed', label: 'Rig Bend Speed', min: 0.1, max: 4, step: 0.05, unit: 'x' },
    { key: 'bendDirection', label: 'Rig Bend Direction', min: -1, max: 1, step: 0.1, unit: '' },
    { key: 'bendSegments', label: 'Rig Joint / Segment Count', min: 4, max: 64, step: 1, unit: '' },
    { key: 'bendFalloff', label: 'Rig Bend Falloff', min: 0.2, max: 3, step: 0.05, unit: 'x' },
    { key: 'bendPhase', label: 'Rig Phase Offset', min: -180, max: 180, step: 1, unit: '°' },
    { key: 'bendSecondary', label: 'Secondary Joint Bend', min: -60, max: 60, step: 1, unit: '°' }
  ];

  function getSelectedPartTarget() {
    const i = state.selectedChar;
    if (selectedPartIndex < 0) return state.characters[i];
    const j = selectedPartIndex;
    if (!state.extraHeadSettings[i]) state.extraHeadSettings[i] = [];
    return state.extraHeadSettings[i][j] || (state.extraHeadSettings[i][j] = {tilt:11,roll:2,drop:15,sway:4,pivotX:50,pivotY:62,offsetX:0,offsetY:0,scale:100,beatDelay:0,motionSpeed:1,bend:0,bendSpeed:1,bendDirection:1,bendSegments:32,bendFalloff:1,bendPhase:0,bendSecondary:0});
  }
  function selectedPartName() {
    const i=state.selectedChar;
    return selectedPartIndex<0 ? (state.mainPartNames?.[i] || 'Main Part') : (state.extraHeadNames?.[i]?.[selectedPartIndex] || `Part ${selectedPartIndex+2}`);
  }
  function rebuildPartSelector() {
    const box=document.getElementById('partSelectContainer'); if(!box)return;
    box.innerHTML=''; const i=state.selectedChar;
    const parts=[{index:-1,name:state.mainPartNames?.[i]||'Main Part',exists:!!assets.heads[i]}];
    (assets.extraHeads[i]||[]).forEach((img,j)=>{if(img)parts.push({index:j,name:state.extraHeadNames[i]?.[j]||`Part ${j+2}`,exists:true});});
    parts.forEach(part=>{const b=document.createElement('button');b.type='button';b.className='num-btn'+(selectedPartIndex===part.index?' active':'');b.textContent=part.name;b.title='Select '+part.name;b.style.cssText='padding:8px 5px;white-space:normal;';b.addEventListener('click',()=>{selectedPartIndex=part.index;syncAllUI();});box.appendChild(b);});
    if(!parts.some(p=>p.index===selectedPartIndex))selectedPartIndex=-1;
    const hint=document.getElementById('selectedPartHint');if(hint)hint.textContent=`Editing: ${selectedPartName()}. Drag the highlighted part to move it, or drag its pink pivot to move only its anchor.`;
  }

  const physicsSliderDefs = [
    { key: 'hitSpeed', label: 'Hit Speed (Snap Down)', min: 0.05, max: 0.5, step: 0.01, unit: '' },
    { key: 'returnSpeed', label: 'Return to Rest Speed', min: 0.1, max: 1.0, step: 0.05, unit: '' },
    { key: 'elasticity', label: 'Elasticity / Secondary Rebound', min: 0, max: 100, step: 1, unit: '%' }
  ];

  const bodySliderDefs = [
    { key: 'bodyBounce', label: 'Body Vertical Bounce', min: -40, max: 40, step: 1, unit: ' px' },
    { key: 'bodySway', label: 'Body Side-to-Side Sway', min: -40, max: 40, step: 1, unit: ' px' },
    { key: 'bodyRock', label: 'Body Rock / Lean Tilt', min: -10, max: 10, step: 0.5, unit: '°' },
    { key: 'bodySquash', label: 'Body Squash & Stretch', min: 0, max: 15, step: 0.5, unit: '%' },
    { key: 'bodySwaySpeed', label: 'Body Sway Speed', min: 0.1, max: 4, step: 0.05, unit: 'x' },
    { key: 'bodySwayPhase', label: 'Body Sway Phase / Offset', min: -180, max: 180, step: 1, unit: '°' },
    { key: 'bodySwaySecondary', label: 'Secondary Sway Amount', min: 0, max: 30, step: 1, unit: ' px' },
    { key: 'bodySwayVertical', label: 'Vertical Sway Amount', min: -30, max: 30, step: 1, unit: ' px' },
    { key: 'headLag', label: 'Head Follow-Through Lag', min: 0, max: 0.3, step: 0.01, unit: '' }
  ];

  const beatSliderDefs = [
    { key: 'bpm', label: 'Phonk Tempo (BPM)', min: 60, max: 200, step: 1, unit: ' BPM' },
    { key: 'outerMargin', label: 'White Outer Margin', min: 0, max: 60, step: 2, unit: ' px' }
  ];

  const fxSliderDefs = [
    { key: 'camShake', label: 'Camera Shake Intensity', min: 0, max: 40, step: 1, unit: ' px' },
    { key: 'zoomPunch', label: 'Beat Zoom Punch', min: 0, max: 15, step: 0.5, unit: '%' }
  ];

  function attachFreeValueEdit(valueNode, getTarget, onSet) {
    valueNode.title = 'Double-click to type a custom value (beyond slider limits if needed)';
    valueNode.style.cursor = 'text';
    valueNode.addEventListener('dblclick', (event) => {
      event.preventDefault(); event.stopPropagation();
      if (valueNode.querySelector('input')) return;
      const current = valueNode.textContent.trim();
      const input = document.createElement('input'); input.type='number'; input.step='any';
      input.value = current.replace(/[^0-9+\-.]/g,'');
      input.style.cssText='width:90px;max-width:100%;padding:4px 6px;border:1px solid var(--accent);border-radius:6px;background:var(--panel);color:var(--text);font:inherit;';
      valueNode.textContent=''; valueNode.appendChild(input); input.focus(); input.select();
      const finish=(apply)=>{
        if(!input.isConnected)return;
        const n=Number(input.value);
        if(apply && input.value.trim()!=='' && Number.isFinite(n)){beginEdit();onSet(n);commitEdit();}
        else valueNode.textContent=current;
      };
      input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();finish(true);}if(e.key==='Escape'){e.preventDefault();finish(false);}});
      input.addEventListener('blur',()=>finish(true),{once:true});
    });
  }

  function buildSliderGroup(containerId, defs, getTargetObj) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';
    defs.forEach(def => {
      const group = document.createElement('div');
      group.className = 'control-group';

      const header = document.createElement('div');
      header.className = 'control-header';
      const lbl = document.createElement('span');
      lbl.textContent = def.label;
      const valSpan = document.createElement('span');
      valSpan.className = 'control-val';
      valSpan.id = `val-${containerId}-${def.key}`;
      header.append(lbl, valSpan);

      const input = document.createElement('input');
      input.type = 'range';
      input.id = `slider-${containerId}-${def.key}`;
      input.min = def.min;
      input.max = def.max;
      input.step = def.step;

      input.addEventListener('pointerdown', () => beginEdit());
      input.addEventListener('input', () => {
        beginEdit();
        const target = getTargetObj();
        target[def.key] = parseFloat(input.value);
        valSpan.textContent = formatVal(target[def.key], def.unit);
        updateTopBadges();
      });
      input.addEventListener('change', () => commitEdit());
      attachFreeValueEdit(valSpan, getTargetObj, (v)=>{const target=getTargetObj();target[def.key]=v;input.min=Math.min(def.min,v);input.max=Math.max(def.max,v);input.value=v;valSpan.textContent=formatVal(v,def.unit);updateTopBadges();});

      group.append(header, input);
      container.appendChild(group);
    });
  }

  function formatVal(v, unit) {
    return (Number.isInteger(v) ? v : v.toFixed(2).replace(/\.00$/, '')) + unit;
  }

  function buildNumberButtons(containerId, count, getActiveIdx, onSelect) {
    const grid = document.getElementById(containerId);
    grid.innerHTML = '';
    for (let i = 0; i < count; i++) {
      const btn = document.createElement('button');
      btn.className = 'num-btn' + (getActiveIdx() === i ? ' active' : '');
      btn.textContent = i + 1;
      btn.addEventListener('click', () => onSelect(i));
      grid.appendChild(btn);
    }
  }

  function rebuildHeadUploadRows() {
    const container = document.getElementById('headUploadsContainer');
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < state.numCharacters; i++) {
      const card = document.createElement('div'); card.className = 'section-card head-person-card';
      const heading = document.createElement('div'); heading.className = 'section-title'; heading.textContent = `Body ${i + 1} — Parts`;
      const primary = document.createElement('div'); primary.className = 'upload-row';
      const title = document.createElement('span'); title.textContent = 'Main Part';
      const mainRename=document.createElement('input');mainRename.type='text';mainRename.className='part-name-input';mainRename.value=state.mainPartNames?.[i]||'Main Part';mainRename.title='Rename this part';mainRename.style.cssText='width:100px;min-width:70px;padding:6px;border:1px solid var(--border);border-radius:6px;background:var(--panel);color:var(--text);';
      mainRename.addEventListener('change',()=>{state.mainPartNames=state.mainPartNames||Array(8).fill('');state.mainPartNames[i]=mainRename.value.trim()||'Main Part';title.textContent=state.mainPartNames[i];saveState();rebuildLayerOrderUI();});
      const status = document.createElement('span'); status.className = 'upload-status'; status.textContent = assets.heads[i] ? assets.heads[i]._fileName : 'Empty';
      const label = document.createElement('label'); label.textContent = 'Upload';
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.addEventListener('change', e => handleImageUpload(e.target.files[0], (img, name) => {
        assets.heads[i] = img; state.characters[i].offsetX = 0; state.characters[i].offsetY = 0;
        saveState(); rebuildHeadUploadRows();
      }, `head-${i}`));
      label.appendChild(inp);
      const clear = document.createElement('button'); clear.className = 'remove-image'; clear.type = 'button'; clear.textContent = 'Remove'; clear.disabled = !assets.heads[i];
      clear.addEventListener('click', () => { assets.heads[i] = null; removeSavedAsset(`head-${i}`); rebuildHeadUploadRows(); });
      primary.append(title, mainRename, status, label, clear); card.append(heading, primary);

      const extras = assets.extraHeads[i] || [];
      extras.forEach((img, j) => {
        if (!img) return;
        const row = document.createElement('div'); row.className = 'extra-head-row';
        const name = document.createElement('span'); name.className='extra-head-name'; name.textContent = (state.extraHeadNames[i][j] || `Part ${j + 2}`);
        const fileLabel = document.createElement('label'); fileLabel.textContent = 'Replace';
        const fileInput = document.createElement('input'); fileInput.type='file'; fileInput.accept='image/*';
        fileInput.addEventListener('change', e=>handleImageUpload(e.target.files[0], (next)=>{assets.extraHeads[i][j]=next;rebuildHeadUploadRows();}, `extra-head-${i}-${j}`));
        fileLabel.appendChild(fileInput);
        const offset = state.extraHeadOffsets[i][j] || {x:0,y:0};
        const xLabel=document.createElement('label');xLabel.className='offset-field';xLabel.textContent='X';
        const xInput=document.createElement('input');xInput.type='number';xInput.min=-1000;xInput.max=1000;xInput.value=offset.x;xInput.setAttribute('aria-label',`Part ${j+2} X offset`);
        xInput.addEventListener('change',()=>{beginEdit();state.extraHeadOffsets[i][j].x=Math.max(-1000,Math.min(1000,Number(xInput.value)||0));commitEdit();});xLabel.appendChild(xInput);
        const yLabel=document.createElement('label');yLabel.className='offset-field';yLabel.textContent='Y';
        const yInput=document.createElement('input');yInput.type='number';yInput.min=-1000;yInput.max=1000;yInput.value=offset.y;yInput.setAttribute('aria-label',`Part ${j+2} Y offset`);
        yInput.addEventListener('change',()=>{beginEdit();state.extraHeadOffsets[i][j].y=Math.max(-1000,Math.min(1000,Number(yInput.value)||0));commitEdit();});yLabel.appendChild(yInput);
        const remove=document.createElement('button');remove.type='button';remove.className='remove-image';remove.textContent='Remove';
        remove.addEventListener('click',()=>{assets.extraHeads[i][j]=null;removeSavedAsset(`extra-head-${i}-${j}`);rebuildHeadUploadRows();});
        const rename=document.createElement('input');rename.type='text';rename.className='part-name-input';rename.value=state.extraHeadNames[i][j]||`Part ${j+2}`;rename.title='Rename this part';rename.style.cssText='width:100px;min-width:70px;padding:6px;border:1px solid var(--border);border-radius:6px;background:var(--panel);color:var(--text);';
        rename.addEventListener('change',()=>{state.extraHeadNames[i][j]=rename.value.trim()||`Part ${j+2}`;saveState();name.textContent=state.extraHeadNames[i][j];rebuildLayerOrderUI();});
        const settings=state.extraHeadSettings[i][j] || (state.extraHeadSettings[i][j]={tilt:11,roll:2,drop:15,sway:4,pivotX:50,pivotY:62,offsetX:0,offsetY:0,scale:100,beatDelay:0,motionSpeed:1,bend:0,bendSpeed:1,bendDirection:1,bendSegments:32,bendFalloff:1,bendPhase:0,bendSecondary:0});
        const details=document.createElement('details');details.className='part-settings';
        const summary=document.createElement('summary');summary.textContent='Edit this part’s animation';details.append(summary);
        const partControls=document.createElement('div');partControls.className='part-controls';partControls.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:10px 2px;';
        headSliderDefs.forEach(def=>{
          const field=document.createElement('label');field.className='offset-field';field.style.cssText='display:flex;flex-direction:column;align-items:stretch;gap:4px;';
          const caption=document.createElement('span');caption.textContent=def.label;
          const val=document.createElement('span');val.className='control-val';val.textContent=formatVal(settings[def.key]??({pivotX:50,pivotY:62,scale:100}[def.key]??0),def.unit);val.title='Double-click to type any value';
          const range=document.createElement('input');range.type='range';range.min=def.min;range.max=def.max;range.step=def.step;range.value=settings[def.key]??0;
          range.addEventListener('input',()=>{beginEdit();settings[def.key]=Number(range.value);val.textContent=formatVal(settings[def.key],def.unit);});range.addEventListener('change',()=>commitEdit());
          attachFreeValueEdit(val,()=>settings,(v)=>{settings[def.key]=v;range.value=v;val.textContent=formatVal(v,def.unit);range.min=Math.min(def.min,v);range.max=Math.max(def.max,v);});
          field.append(caption,val,range);partControls.append(field);
        });
        details.append(partControls);
        row.append(name,rename,fileLabel,xLabel,yLabel,remove);card.append(row,details);
      });
      const addRow=document.createElement('div');addRow.className='add-head-row';
      const add=document.createElement('label');add.className='btn add-head-button';add.textContent=extras.filter(Boolean).length>=5?'Maximum 5 extra parts':'＋ Add another part';
      const addInput=document.createElement('input');addInput.type='file';addInput.accept='image/*';addInput.disabled=extras.filter(Boolean).length>=5;
      addInput.addEventListener('change',e=>{
        const free=assets.extraHeads[i].findIndex(v=>!v);const slot=free>=0?free:assets.extraHeads[i].length;
        if(slot>=5)return;
        state.extraHeadOffsets[i][slot]={x:0,y:0};
        state.extraHeadSettings[i][slot]={tilt:11,roll:2,drop:15,sway:4,pivotX:50,pivotY:62,offsetX:0,offsetY:0,scale:100,beatDelay:0,motionSpeed:1,bend:0,bendSpeed:1,bendDirection:1,bendSegments:32,bendFalloff:1,bendPhase:0,bendSecondary:0};
        state.extraHeadNames[i][slot]=`Part ${slot+2}`;
        saveState();
        handleImageUpload(e.target.files[0],img=>{assets.extraHeads[i][slot]=img;rebuildHeadUploadRows();},`extra-head-${i}-${slot}`);
      });
      add.appendChild(addInput);addRow.appendChild(add);card.appendChild(addRow);
      const note=document.createElement('div');note.className='helper-text';note.textContent='Each part has its own motion controls. Rename parts and fine-tune them independently.';card.appendChild(note);
      container.appendChild(card);
    }
    rebuildLayerOrderUI();
  }

  function removeSavedAsset(key) { removePersistedAsset(key); }

  function rebuildBodyUploadRows() {
    const container=document.getElementById('bodyUploadsContainer'); if(!container)return;
    container.innerHTML='';
    for(let i=0;i<state.numCharacters;i++){
      const row=document.createElement('div');row.className='upload-row';
      const title=document.createElement('span');title.textContent=`Person ${i+1} Body`;
      const status=document.createElement('span');status.className='upload-status';status.textContent=assets.bodyParts[i]?assets.bodyParts[i]._fileName:'No body';
      const label=document.createElement('label');label.textContent='Upload PNG';
      const input=document.createElement('input');input.type='file';input.accept='image/*';
      input.addEventListener('change',e=>handleImageUpload(e.target.files[0],(img,name)=>{assets.bodyParts[i]=img;status.textContent=name;rebuildLayerOrderUI();},`body-${i}`));
      label.appendChild(input);
      const baseActive=!!assets.bodies; input.disabled=baseActive; label.style.opacity=baseActive?'.4':'1'; label.title=baseActive?'Remove Base Body to enable individual bodies':'';
      const remove=document.createElement('button');remove.className='remove-image';remove.type='button';remove.textContent='Remove';
      remove.disabled=baseActive; remove.style.opacity=baseActive?'.4':'1';
      remove.addEventListener('click',()=>{if(assets.bodies)return;assets.bodyParts[i]=null;input.value='';status.textContent='No body';removeSavedAsset(`body-${i}`);rebuildLayerOrderUI();});
      row.append(title,status,label,remove);container.appendChild(row);
    }
  }
  function getAvailableLayerKeys(){
    const keys=[];
    // Top-to-bottom defaults: parts in front, bodies behind them, base body at the back.
    for(let i=0;i<state.numCharacters;i++){
      if(assets.heads[i])keys.push(`part-${i}-main`);
      (assets.extraHeads[i]||[]).forEach((img,j)=>{if(img)keys.push(`part-${i}-${j}`);});
    }
    for(let i=0;i<state.numCharacters;i++)if(!assets.bodies && assets.bodyParts[i])keys.push(`body-${i}`);
    if(assets.bodies)keys.push('base-body');
    return keys;
  }
  function layerDisplayName(key){
    if(key==='base-body')return 'Base Body';
    const bits=key.split('-');
    if(bits[0]==='body')return `Body ${Number(bits[1])+1}`;
    if(bits[0]==='part'){
      const i=Number(bits[1]);
      return bits[2]==='main'?(state.mainPartNames?.[i]||`Person ${i+1} Main Part`):(state.extraHeadNames?.[i]?.[Number(bits[2])]||`Person ${i+1} Part ${Number(bits[2])+2}`);
    }
    return key;
  }
  function normaliseLayerOrder(){
    const available=getAvailableLayerKeys();
    const old=Array.isArray(state.layerOrder)?state.layerOrder:[];
    const migrated=old.map(k=>k.startsWith('head-')?`part-${k.split('-')[1]}-main`:k);
    const kept=migrated.filter(k=>available.includes(k));
    // Newly uploaded parts are inserted at the very top; newly available body layers sit above Base Body.
    const missing=available.filter(k=>!kept.includes(k));
    const frontMissing=missing.filter(k=>k.startsWith('part-'));
    const backMissing=missing.filter(k=>!k.startsWith('part-'));
    state.layerOrder=[...frontMissing,...kept.filter(k=>k!=='base-body'),...backMissing.filter(k=>k!=='base-body'),...(available.includes('base-body')?['base-body']:[])];
    state.layerOrder=state.layerOrder.filter((k,i,a)=>a.indexOf(k)===i);
    return state.layerOrder;
  }
  function rebuildLayerOrderUI(){
    const container=document.getElementById('layerOrderContainer');if(!container)return;
    const order=normaliseLayerOrder();container.innerHTML='';
    if(!order.length){const empty=document.createElement('div');empty.className='helper-text';empty.textContent='Upload a body or part to create layers here.';container.appendChild(empty);return;}
    order.forEach((key,index)=>{
      const row=document.createElement('div');row.className='upload-row';
      row.style.cssText='display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:9px;background:var(--panel);';
      const rank=document.createElement('span');rank.textContent=String(index+1);rank.style.cssText='width:22px;color:var(--muted);font-size:12px;text-align:center;';
      const name=document.createElement('span');name.textContent=layerDisplayName(key);name.style.cssText='flex:1;font-weight:600;';
      const type=document.createElement('span');type.className='upload-status';type.textContent=key==='base-body'?'BACK':key.startsWith('body-')?'BODY':'PART';
      const up=document.createElement('button');up.className='btn';up.type='button';up.textContent='↑';up.title='Move up — bring forward';up.disabled=index===0;
      up.addEventListener('click',()=>moveLayer(index,-1));
      const down=document.createElement('button');down.className='btn';down.type='button';down.textContent='↓';down.title='Move down — send backward';down.disabled=index===order.length-1;
      down.addEventListener('click',()=>moveLayer(index,1));
      row.append(rank,name,type,up,down);container.appendChild(row);
    });
  }
  function moveLayer(index,delta){instantMutation(s=>{const a=s.layerOrder||[];const j=index+delta;if(j<0||j>=a.length)return;[a[index],a[j]]=[a[j],a[index]];});}

  function updateTopBadges() {
    const loopSec = (8 * 60) / state.bpm;
    document.getElementById('badge-people').textContent = `${state.numCharacters} ${state.numCharacters === 1 ? 'Person' : 'People'}`;
    document.getElementById('badge-bpm').textContent = `${state.bpm} BPM`;
    document.getElementById('badge-loop').textContent = `${loopSec.toFixed(2)}s Loop (8 Beats)`;
    document.getElementById('bpmSummaryText').innerHTML =
      `At <strong>${state.bpm} BPM</strong>, the clean recording runs for <strong>${loopSec.toFixed(2)}s</strong> (exact 8 beats) so your video editor cuts into a seamless loop.`;
  }

  function syncSliders(containerId, defs, targetObj) {
    defs.forEach(def => {
      const slider = document.getElementById(`slider-${containerId}-${def.key}`);
      const valSpan = document.getElementById(`val-${containerId}-${def.key}`);
      if (slider && valSpan) {
        slider.min = Math.min(def.min, Number(targetObj[def.key]));
        slider.max = Math.max(def.max, Number(targetObj[def.key]));
        slider.min = Math.min(def.min,targetObj[def.key]); slider.max = Math.max(def.max,targetObj[def.key]);
        slider.value = targetObj[def.key];
        valSpan.textContent = formatVal(targetObj[def.key], def.unit);
      }
    });
  }

  function buildIndividualBodyControls(){
    const container=document.getElementById('bodySlidersContainer'); if(!container)return;
    container.innerHTML='';
    for(let i=0;i<state.numCharacters;i++){
      const card=document.createElement('div');card.className='section-card';card.style.margin='0';
      const heading=document.createElement('div');heading.className='section-title';heading.textContent=`Body ${i+1} Animation`;
      const controls=document.createElement('div');controls.style.cssText='display:flex;flex-direction:column;gap:12px';
      bodySliderDefs.forEach(def=>{
        const group=document.createElement('div');group.className='control-group';
        const header=document.createElement('div');header.className='control-header';
        const label=document.createElement('span');label.textContent=def.label;
        const value=document.createElement('span');value.className='control-val';value.textContent=formatVal(state.bodySettings[i][def.key],def.unit);
        header.append(label,value);
        const input=document.createElement('input');input.type='range';input.min=def.min;input.max=def.max;input.step=def.step;input.value=state.bodySettings[i][def.key];
        input.addEventListener('pointerdown',()=>beginEdit());
        input.addEventListener('input',()=>{beginEdit();state.bodySettings[i][def.key]=parseFloat(input.value);value.textContent=formatVal(state.bodySettings[i][def.key],def.unit);});
        input.addEventListener('change',()=>commitEdit());
        attachFreeValueEdit(value,()=>state.bodySettings[i],(v)=>{state.bodySettings[i][def.key]=v;input.min=Math.min(def.min,v);input.max=Math.max(def.max,v);input.value=v;value.textContent=formatVal(v,def.unit);});
        group.append(header,input);controls.append(group);
      });
      card.append(heading,controls);container.append(card);
    }
  }

  function syncAllUI() {
    if (!Array.isArray(state.layerOrder)) state.layerOrder=[];
    if (!state.layerOrder.includes('base-body')) state.layerOrder.unshift('base-body');
    if (state.selectedChar >= state.numCharacters) {
      state.selectedChar = 0;
    }

    buildNumberButtons('charCountGrid', 8, () => state.numCharacters - 1, (idx) => {
      instantMutation(s => {
        s.numCharacters = idx + 1;
        if (s.selectedChar >= s.numCharacters) s.selectedChar = 0;
      });
    });

    buildNumberButtons('charSelectGrid', state.numCharacters, () => state.selectedChar, (idx) => {
      instantMutation(s => { s.selectedChar = idx; });
    });

    rebuildHeadUploadRows();

    document.getElementById('chkShowPivots').checked = state.showPivots;
    document.getElementById('btnToggleGuides').textContent = `Guides: ${state.guides?'On':'Off'}`;
    document.getElementById('chkRedHighlight').checked = state.redHighlight;
    document.getElementById('chkCountdown').checked = state.countdown;
    document.getElementById('personSettingsTitle').textContent = `Person ${state.selectedChar + 1} Settings`;

    rebuildPartSelector();
    const activeChar = getSelectedPartTarget();
    syncSliders('headSlidersContainer', headSliderDefs, activeChar);
    syncSliders('physicsSlidersContainer', physicsSliderDefs, state);
    buildIndividualBodyControls();
    syncSliders('beatSlidersContainer', beatSliderDefs, state);
    syncSliders('fxSlidersContainer', fxSliderDefs, state);
    updateTopBadges();
    rebuildBodyUploadRows();
    rebuildLayerOrderUI();
    syncQuickInspector();
  }

  window.addEventListener('pagehide',()=>{saveState();saveCanvasSize();});

  // Initialize Controls
  buildSliderGroup('headSlidersContainer', headSliderDefs, getSelectedPartTarget);
  buildSliderGroup('physicsSlidersContainer', physicsSliderDefs, () => state);
  // Body controls are built per character by buildIndividualBodyControls().
  buildSliderGroup('beatSlidersContainer', beatSliderDefs, () => state);
  buildSliderGroup('fxSlidersContainer', fxSliderDefs, () => state);

  // The summary BPM badge is editable with the same double-click interaction.
  const bpmBadge=document.getElementById('badge-bpm');
  if(bpmBadge) attachFreeValueEdit(bpmBadge,()=>state,(v)=>{
    state.bpm=v;
    const slider=document.getElementById('slider-beatSlidersContainer-bpm');
    const value=document.getElementById('val-beatSlidersContainer-bpm');
    if(slider){slider.min=Math.min(60,v);slider.max=Math.max(200,v);slider.value=v;}
    if(value)value.textContent=formatVal(v,' BPM');
    updateTopBadges();
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
    });
  });

  // Checkboxes & Selects
  document.getElementById('chkShowPivots').addEventListener('change', (e) => {
    instantMutation(s => { s.showPivots = e.target.checked; });
  });
  document.getElementById('chkRedHighlight').addEventListener('change', (e) => {
    instantMutation(s => { s.redHighlight = e.target.checked; });
  });
  document.getElementById('chkCountdown').addEventListener('change', (e) => {
    instantMutation(s => { s.countdown = e.target.checked; });
  });

  // Copy Motion & Reset Single Character
  document.getElementById('btnCopyAll').addEventListener('click', () => {
    instantMutation(s => {
      const copyKeys=['tilt','roll','drop','sway','pivotX','pivotY','offsetX','offsetY','scale','beatDelay','motionSpeed','bend','bendSpeed','bendDirection','bendSegments','bendFalloff','bendPhase','bendSecondary'];
      const copyInto=(target,source)=>copyKeys.forEach(k=>{if(source[k]!==undefined)target[k]=source[k];});
      const char=s.selectedChar;
      const source=getSelectedPartTarget();
      if(assets.bodies){
        // A single Base Body represents the whole cast: copy this part's motion to every uploaded part.
        for(let i=0;i<s.numCharacters;i++){
          if(assets.heads[i])copyInto(s.characters[i],source);
          (assets.extraHeads[i]||[]).forEach((img,j)=>{if(img){if(!s.extraHeadSettings[i])s.extraHeadSettings[i]=[];s.extraHeadSettings[i][j]={...(s.extraHeadSettings[i][j]||{}),...Object.fromEntries(copyKeys.filter(k=>source[k]!==undefined).map(k=>[k,source[k]]))};}});
        }
      } else {
        // Individual body mode: affect only parts belonging to the selected character/body.
        if(assets.heads[char])copyInto(s.characters[char],source);
        (assets.extraHeads[char]||[]).forEach((img,j)=>{if(img){if(!s.extraHeadSettings[char])s.extraHeadSettings[char]=[];s.extraHeadSettings[char][j]={...(s.extraHeadSettings[char][j]||{}),...Object.fromEntries(copyKeys.filter(k=>source[k]!==undefined).map(k=>[k,source[k]]))};}});
      }
    });
  });

  document.getElementById('btnResetChar').addEventListener('click', () => {
    instantMutation(s => {
      s.characters[s.selectedChar] = createDefaultChar(s.selectedChar);
    });
  });

  document.getElementById('btnApplyBodyAll').addEventListener('click',()=>instantMutation(s=>{
    const source={...s.bodySettings[s.selectedChar]};
    s.bodySettings=s.bodySettings.map(()=>({...source}));
  }));

  // Base Uploads
  document.getElementById('upload-bg').addEventListener('change', (e) => {
    handleImageUpload(e.target.files[0], (img, name) => {
      assets.bg = img;
      canvas.width = img.width;
      canvas.height = img.height; saveCanvasSize();
      document.getElementById('status-bg').textContent = name;
    }, 'bg');
  });

  document.getElementById('upload-bodies').addEventListener('change', (e) => {
    handleImageUpload(e.target.files[0], (img, name) => {
      assets.bodies = img;
      rebuildBodyUploadRows();
      rebuildLayerOrderUI();
      if (!assets.bg) {
        canvas.width = img.width;
        canvas.height = img.height; saveCanvasSize();
      }
      document.getElementById('status-bodies').textContent = name;
    }, 'bodies');
  });

  // Quick layout tools
  document.getElementById('btnFit').addEventListener('click',()=>instantMutation(s=>{
    s.characters.forEach((c,i)=>{c.offsetX=([-140,0,140,-210,210,-70,70,0][i]||0);c.offsetY=0;});
  }));
  document.getElementById('btnAlign').addEventListener('click',()=>instantMutation(s=>{
    // Same-size full-canvas PNGs should retain their original shared canvas positions.
    s.characters.forEach(c=>{c.offsetX=0;c.offsetY=0;c.pivotX=50;c.pivotY=62;c.scale=100;});
  }));
  document.getElementById('btnDistribute').addEventListener('click',()=>instantMutation(s=>{
    const n=s.numCharacters, gap=Math.min(150,560/Math.max(1,n-1));
    s.characters.forEach((c,i)=>{if(i<n)c.offsetX=Math.round((i-(n-1)/2)*gap);});
  }));
  document.getElementById('btnToggleGuides').addEventListener('click',()=>{
    instantMutation(s=>{s.guides=!s.guides;});
    document.getElementById('btnToggleGuides').textContent=`Guides: ${state.guides?'On':'Off'}`;
  });
  document.getElementById('btnCenterChar').addEventListener('click',()=>instantMutation(s=>{
    const c=s.characters[s.selectedChar];c.offsetX=0;c.offsetY=0;
  }));

  document.getElementById('remove-bg').addEventListener('click',()=>{
    assets.bg=null;document.getElementById('upload-bg').value='';document.getElementById('status-bg').textContent='Default Studio';
    removeSavedAsset('bg');
  });
  document.getElementById('remove-bodies').addEventListener('click',()=>{
    assets.bodies=null;document.getElementById('upload-bodies').value='';document.getElementById('status-bodies').textContent='No base body';rebuildBodyUploadRows();rebuildLayerOrderUI();
    removeSavedAsset('bodies');
  });

  // History Toolbar & Shortcuts
  document.getElementById('btnUndo').addEventListener('click', undo);
  document.getElementById('btnRedo').addEventListener('click', redo);
  document.getElementById('btnReset').addEventListener('click', resetAll);

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  });

  // Canvas Animation & Interactive Dragging
  const canvas = document.getElementById('studioCanvas');
  const ctx = canvas.getContext('2d');
  let isPlaying = true;
  let isRecording = false;
  let startTime = performance.now();
  let pivotScreenCoords = [];
  let pivotWorldCoords = [];
  let partHitRegions = [];
  let draggingCharIdx = -1;
  let draggingPartIdx = -1;
  let dragOffset = { x: 0, y: 0 };

  document.getElementById('btnTogglePlay').addEventListener('click', (e) => {
    isPlaying = !isPlaying;
    e.target.textContent = isPlaying ? 'Pause Loop' : 'Play Loop';
  });

  // Canvas selection and dragging (works on touchscreens as well as desktop)
  let lastCamera = {zoom:1, shakeX:0, shakeY:0};
  let dragMode = '';
  let dragStart = null;
  let pivotDragOrigin = null;
  let partDragOrigin = null;
  function getCanvasMousePos(e) {
    const rect = canvas.getBoundingClientRect();
    return {x:(e.clientX-rect.left)*canvas.width/rect.width, y:(e.clientY-rect.top)*canvas.height/rect.height};
  }
  function screenToWorld(pos) {
    const w=canvas.width,h=canvas.height,z=lastCamera.zoom||1;
    return {x:(pos.x-w/2-lastCamera.shakeX)/z+w/2, y:(pos.y-h/2-lastCamera.shakeY)/z+h/2};
  }
  function worldToScreen(p) {
    const w=canvas.width,h=canvas.height,z=lastCamera.zoom||1;
    return {x:(p.x-w/2)*z+w/2+lastCamera.shakeX,y:(p.y-h/2)*z+h/2+lastCamera.shakeY};
  }
  canvas.addEventListener('pointerdown', (e) => {
    const pos=getCanvasMousePos(e); let hit=null; let mode='';
    // Only the selected Part's pivot is draggable. Tapping another pivot selects
    // that Part first; a second deliberate drag moves its pivot (prevents accidents).
    let pivotHit=null;
    for(let k=partHitRegions.length-1;k>=0;k--){const r=partHitRegions[k];if(Math.hypot(pos.x-r.pivotScreen.x,pos.y-r.pivotScreen.y)<=28){pivotHit=r;break;}}
    if(pivotHit){
      if(pivotHit.char!==state.selectedChar || pivotHit.part!==selectedPartIndex){
        state.selectedChar=pivotHit.char; selectedPartIndex=pivotHit.part; syncAllUI(); return;
      }
      hit=pivotHit; mode='pivot';
    }
    if(!hit){
      for(let k=partHitRegions.length-1;k>=0;k--){const r=partHitRegions[k],wpos=screenToWorld(pos);if(wpos.x>=r.left-12&&wpos.x<=r.right+12&&wpos.y>=r.top-12&&wpos.y<=r.bottom+12){hit=r;mode='part';break;}}
    }
    if(!hit)return;
    e.preventDefault();canvas.setPointerCapture(e.pointerId);beginEdit();
    state.selectedChar=hit.char;selectedPartIndex=hit.part;
    draggingCharIdx=hit.char;draggingPartIdx=hit.part;dragMode=mode;
    const world=screenToWorld(pos);dragStart={x:world.x-hit.pivotWorld.x,y:world.y-hit.pivotWorld.y};
    pivotDragOrigin={x:hit.pivotWorld.x,y:hit.pivotWorld.y,pivotX:hit.cfg.pivotX??50,pivotY:hit.cfg.pivotY??62};
    partDragOrigin={offsetX:Number(hit.cfg.offsetX)||0,offsetY:Number(hit.cfg.offsetY)||0,startX:world.x,startY:world.y};
    syncAllUI();
  });
  canvas.addEventListener('pointermove',(e)=>{
    if(draggingCharIdx===-1)return;
    const c=draggingPartIdx<0?state.characters[draggingCharIdx]:getPartSettings(draggingCharIdx,draggingPartIdx);
    const pos=screenToWorld(getCanvasMousePos(e));const targetX=pos.x-dragStart.x,targetY=pos.y-dragStart.y;
    if(dragMode==='pivot'&&pivotDragOrigin){
      c.pivotX=Math.max(-500,Math.min(500,pivotDragOrigin.pivotX+(targetX-pivotDragOrigin.x)/canvas.width*100));
      c.pivotY=Math.max(-500,Math.min(500,pivotDragOrigin.pivotY+(targetY-pivotDragOrigin.y)/canvas.height*100));
    } else {
      const dx=pos.x-(partDragOrigin?.startX??pos.x),dy=pos.y-(partDragOrigin?.startY??pos.y);
      c.offsetX=Math.round((partDragOrigin?.offsetX??c.offsetX)+dx);
      c.offsetY=Math.round((partDragOrigin?.offsetY??c.offsetY)+dy);
    }
    syncSliders('headSlidersContainer',headSliderDefs,c);
  });
  function finishDrag(){if(draggingCharIdx!==-1){draggingCharIdx=-1;draggingPartIdx=-1;dragMode='';dragStart=null;pivotDragOrigin=null;partDragOrigin=null;commitEdit();syncAllUI();}}
  canvas.addEventListener('pointerup',finishDrag);canvas.addEventListener('pointercancel',finishDrag);
  function getPartSettings(i,j){return state.extraHeadSettings[i]?.[j]||(state.extraHeadSettings[i][j]={tilt:11,roll:2,drop:15,sway:4,pivotX:50,pivotY:62,offsetX:0,offsetY:0,scale:100,beatDelay:0,motionSpeed:1,bend:0,bendSpeed:1,bendDirection:1,bendSegments:32,bendFalloff:1,bendPhase:0,bendSecondary:0});}

  // Physics Curve Calculator
  function computeBeatImpulse(phase) {
    // phase in [0, 1)
    const hit = Math.max(0.05, state.hitSpeed);
    const rec = Math.max(0.1, state.returnSpeed);
    const elas = state.elasticity / 100;

    if (state.physicsStyle === 'smooth') {
      return 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    }

    let val = 0;
    if (phase < hit) {
      const t = phase / hit;
      val = state.physicsStyle === 'phonk' ? Math.pow(t, 0.5) : t * t;
    } else {
      const t = (phase - hit) / (1 - hit);
      const decay = Math.exp(-t * (2.5 + rec * 5));
      const bounce = elas > 0 ? Math.cos(t * Math.PI * (2 + elas * 3)) * elas * 0.35 : 0;
      val = Math.max(-0.25, decay * (1 + bounce));
    }
    return val;
  }

  function renderFrame(now, outputCanvas = null, scheduleNext = true) {
    const targetCanvas = outputCanvas || canvas;
    const drawCtx = targetCanvas.getContext('2d');
    const renderScale = targetCanvas.width / canvas.width;
    drawCtx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    const elapsed = isPlaying ? (now - startTime) / 1000 : 0;
    const beatsPerSec = state.bpm / 60;
    const rawBeat = elapsed * beatsPerSec;
    const beatPhase = rawBeat % 1;
    const halfBeatPhase = (rawBeat * 0.5) % 1;

    const impulse = computeBeatImpulse(beatPhase);
    const halfSway = Math.sin(halfBeatPhase * Math.PI * 2);

    const w = canvas.width;
    const h = canvas.height;
    const margin = state.outerMargin;

    drawCtx.clearRect(0, 0, targetCanvas.width / renderScale, targetCanvas.height / renderScale);

    // Outer White Margin Frame
    drawCtx.fillStyle = '#ffffff';
    drawCtx.fillRect(0, 0, w, h);

    drawCtx.save();
    drawCtx.beginPath();
    drawCtx.rect(margin, margin, w - margin * 2, h - margin * 2);
    drawCtx.clip();

    // Camera Shake & Beat Zoom Punch
    const zoom = 1 + (state.zoomPunch / 100) * impulse;
    const shakeX = (Math.sin(now * 0.09) * state.camShake) * impulse;
    const shakeY = (Math.cos(now * 0.11) * state.camShake) * impulse;
    lastCamera = {zoom, shakeX, shakeY};

    drawCtx.translate(w / 2 + shakeX, h / 2 + shakeY);
    drawCtx.scale(zoom, zoom);
    drawCtx.translate(-w / 2, -h / 2);

    // 1. Background Layer
    if (assets.bg) {
      drawCtx.drawImage(assets.bg, 0, 0, w, h);
    } else {
      const grad = drawCtx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1e222d');
      grad.addColorStop(1, '#12141c');
      drawCtx.fillStyle = grad;
      drawCtx.fillRect(0, 0, w, h);

      // Subtle Grid
      drawCtx.strokeStyle = 'rgba(255,255,255,0.04)';
      drawCtx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 40) {
        drawCtx.beginPath(); drawCtx.moveTo(gx, 0); drawCtx.lineTo(gx, h); drawCtx.stroke();
      }
      for (let gy = 0; gy < h; gy += 40) {
        drawCtx.beginPath(); drawCtx.moveTo(0, gy); drawCtx.lineTo(w, gy); drawCtx.stroke();
      }
    }

    if(state.guides){
      drawCtx.save();drawCtx.strokeStyle='rgba(59,130,246,.45)';drawCtx.lineWidth=1;drawCtx.setLineDash([8,7]);
      drawCtx.beginPath();drawCtx.moveTo(w/2,0);drawCtx.lineTo(w/2,h);drawCtx.moveTo(0,h*.48);drawCtx.lineTo(w,h*.48);drawCtx.stroke();drawCtx.restore();
    }

    // Each person has an independent body transform. Their matching parts uses
    // the exact same transform so the two layers remain attached while animating.
    const bodyAnchor={x:w/2,y:h*0.85};
    function bodyMotion(i){
      const bs=state.bodySettings[i]||state;
      const personImpulse=computeBeatImpulse((((rawBeat-bs.headLag-state.characters[i].beatDelay)%1)+1)%1);
      const swayPhase=(rawBeat*(bs.bodySwaySpeed||1)*Math.PI)+(Number(bs.bodySwayPhase||0)*Math.PI/180);
      const swayWave=Math.sin(swayPhase);
      const x=swayWave*bs.bodySway+Math.sin(swayPhase*2)*(bs.bodySwaySecondary||0);
      const y=personImpulse*bs.bodyBounce+Math.cos(swayPhase)*(bs.bodySwayVertical||0);
      const angle=(swayWave*bs.bodyRock*Math.PI)/180;
      const squash=(bs.bodySquash/100)*personImpulse;
      return {bs,impulse:personImpulse,x,y,angle,squash};
    }
    function applyBodyTransform(i){
      const m=bodyMotion(i);
      drawCtx.translate(bodyAnchor.x+m.x,bodyAnchor.y+m.y);drawCtx.rotate(m.angle);drawCtx.scale(1+m.squash,1-m.squash);drawCtx.translate(-bodyAnchor.x,-bodyAnchor.y);
      return m;
    }
    function bodyPoint(i,x,y){
      const m=bodyMotion(i),dx=x-bodyAnchor.x,dy=y-bodyAnchor.y;
      const xx=dx*(1+m.squash),yy=dy*(1-m.squash);
      return {x:bodyAnchor.x+m.x+xx*Math.cos(m.angle)-yy*Math.sin(m.angle),y:bodyAnchor.y+m.y+xx*Math.sin(m.angle)+yy*Math.cos(m.angle)};
    }
    function drawBody(i){
      if(assets.bodies) return;
      drawCtx.save();applyBodyTransform(i);
      if(assets.bodyParts[i])drawCtx.drawImage(assets.bodyParts[i],0,0,w,h);
      drawCtx.restore();
    }
    function drawBentPart(img, pivotX, pivotY, cfg, phase){
      const bend=Number(cfg.bend||0), secondary=Number(cfg.bendSecondary||0);
      if(Math.abs(bend)+Math.abs(secondary)<0.01){drawCtx.drawImage(img,-pivotX,-pivotY,w,h);return;}
      // Multi-joint 2D mesh rig. Joint count, falloff, phase and secondary bend
      // are independently editable for every Part and are previewed live.
      const strips=Math.max(4,Math.min(64,Math.round(Number(cfg.bendSegments)||32)));
      const width=img.naturalWidth||img.width, height=img.naturalHeight||img.height;
      const wave=Math.sin((phase+Number(cfg.bendPhase||0)/360)*Math.PI*2);
      const amount=bend*wave*(Number(cfg.bendDirection)||1), falloff=Number(cfg.bendFalloff)||1;
      for(let n=0;n<strips;n++){
        const sy=n*height/strips, sh=height/strips+1, t=(n+0.5)/strips;
        const curve=Math.pow(Math.sin(t*Math.PI),falloff);
        const primary=amount*curve*(t-0.5)*2;
        const jointWave=Math.sin((t*2-0.5)*Math.PI);
        const secondaryOffset=secondary*wave*jointWave*(t*t);
        const dx=primary+secondaryOffset;
        drawCtx.drawImage(img,0,sy,width,sh,-pivotX+dx,-pivotY+t*h,w,h/strips+1);
      }
    }

    function drawHead(i,partFilter){
      const c=state.characters[i];
      const bodyCfg=state.bodySettings[i]||state;
      const hasMain=!!assets.heads[i];
      const extras=(assets.extraHeads[i]||[]);
      if(!hasMain && !extras.some(Boolean)) return;

      // Main part retains the character-level animation controls.
      if(hasMain && (partFilter===undefined || partFilter===-1)){
        const delayedPhase=(((rawBeat*(c.motionSpeed||1)-bodyCfg.headLag-c.beatDelay)%1)+1)%1;
        const headImpulse=computeBeatImpulse(delayedPhase);
        const pivotOffsetX=(c.pivotX/100)*w;
        const pivotOffsetY=(c.pivotY/100)*h;
        const baseX=pivotOffsetX+c.offsetX;
        const baseY=pivotOffsetY+c.offsetY+headImpulse*c.drop;
        const swayX=halfSway*c.sway;
        const tiltRad=(headImpulse*c.tilt*Math.PI)/180;
        const rollRad=(halfSway*c.roll*Math.PI)/180;
        const scale=c.scale/100;
        const pivot=bodyPoint(i,baseX+swayX,baseY);
        const headImg=assets.heads[i];
        pivotWorldCoords[i]={x:pivot.x,y:pivot.y};pivotScreenCoords[i]=worldToScreen(pivot);
        const mb=headImg._bounds||{x:0,y:0,w:headImg.width,h:headImg.height};const mw=w/(headImg.naturalWidth||headImg.width),mh=h/(headImg.naturalHeight||headImg.height);
        partHitRegions.push({char:i,part:-1,cfg:c,pivotWorld:pivot,pivotScreen:worldToScreen(pivot),left:baseX+swayX-pivotOffsetX+mb.x*mw,right:baseX+swayX-pivotOffsetX+(mb.x+mb.w)*mw,top:baseY-pivotOffsetY+mb.y*mh,bottom:baseY-pivotOffsetY+(mb.y+mb.h)*mh});
        drawCtx.save();applyBodyTransform(i);drawCtx.translate(baseX+swayX,baseY);drawCtx.rotate(tiltRad+rollRad);drawCtx.scale(scale,scale);
        drawBentPart(headImg,pivotOffsetX,pivotOffsetY,c,rawBeat*(c.bendSpeed||1)-c.beatDelay);
        if(!isRecording&&state.redHighlight&&i===state.selectedChar&&selectedPartIndex===-1){
          drawCtx.strokeStyle='rgba(255,59,92,.85)';drawCtx.lineWidth=3;
          const b=headImg._bounds||{x:-65,y:-80,w:130,h:160};
          const bw=w/(headImg.naturalWidth||headImg.width),bh=h/(headImg.naturalHeight||headImg.height);
          drawCtx.strokeRect(-pivotOffsetX+b.x*bw,-pivotOffsetY+b.y*bh,b.w*bw,b.h*bh);
        }
        drawCtx.restore();
      }

      // Each additional part gets its own independent animation transform while
      // still inheriting the matching body's movement.
      extras.forEach((extra,j)=>{
        if(!extra || (partFilter!==undefined && partFilter!==j))return;
        const cfg=state.extraHeadSettings[i]?.[j]||{...c};
        const off=(state.extraHeadOffsets[i]&&state.extraHeadOffsets[i][j])||{x:0,y:0};
        const partPhase=(((rawBeat*(cfg.motionSpeed||1)-bodyCfg.headLag-(cfg.beatDelay||0))%1)+1)%1;
        const partImpulse=computeBeatImpulse(partPhase);
        const partPivotX=((cfg.pivotX??c.pivotX)/100)*w;
        const partPivotY=((cfg.pivotY??c.pivotY)/100)*h;
        const partX=partPivotX+(cfg.offsetX||0)+(off.x||0)+halfSway*(cfg.sway||0);
        const partY=partPivotY+(cfg.offsetY||0)+(partImpulse*(cfg.drop||0));
        const partPivot=bodyPoint(i,partX,partY);const eb=extra._bounds||{x:0,y:0,w:extra.width,h:extra.height};const ew=w/(extra.naturalWidth||extra.width),eh=h/(extra.naturalHeight||extra.height);
        partHitRegions.push({char:i,part:j,cfg,pivotWorld:partPivot,pivotScreen:worldToScreen(partPivot),left:partX-partPivotX+eb.x*ew,right:partX-partPivotX+(eb.x+eb.w)*ew,top:partY-partPivotY+eb.y*eh,bottom:partY-partPivotY+(eb.y+eb.h)*eh});
        drawCtx.save();applyBodyTransform(i);
        drawCtx.translate(partX,partY);
        drawCtx.rotate((partImpulse*(cfg.tilt||0)+halfSway*(cfg.roll||0))*Math.PI/180);
        drawCtx.scale((cfg.scale??100)/100,(cfg.scale??100)/100);
        drawBentPart(extra,partPivotX,partPivotY,cfg,rawBeat*(cfg.bendSpeed||1)-(cfg.beatDelay||0));
        if(!isRecording&&state.redHighlight&&i===state.selectedChar&&selectedPartIndex===j){drawCtx.strokeStyle='rgba(255,59,92,.95)';drawCtx.lineWidth=4;drawCtx.strokeRect(-partPivotX+eb.x*ew,-partPivotY+eb.y*eh,eb.w*ew,eb.h*eh);}
        drawCtx.restore();
      });
    }
    // Background remains behind every editable layer. Base Body is a real,
    // independently reorderable layer; individual bodies are disabled while it exists.
    pivotScreenCoords=[];pivotWorldCoords=[];partHitRegions=[];
    const layerOrder=normaliseLayerOrder();
    // The UI is top-to-bottom. Paint in reverse so the top row is drawn last and appears in front.
    for(const key of [...layerOrder].reverse()){
      if(key==='base-body'){
        if(assets.bodies){drawCtx.save();applyBodyTransform(0);drawCtx.drawImage(assets.bodies,0,0,w,h);drawCtx.restore();}
        continue;
      }
      const bits=key.split('-');const kind=bits[0],i=Number(bits[1]);if(i>=state.numCharacters)continue;
      if(kind==='body')drawBody(i);
      else if(kind==='part')drawHead(i,bits[2]==='main'?-1:Number(bits[2]));
    }

    // Pivot handles for every part (not just each character's main part).
    // The selected part always gets a bright, larger pink handle so it is discoverable.
    if (!isRecording) {
      drawCtx.setTransform(renderScale,0,0,renderScale,0,0);
      for (const r of partHitRegions) {
        if (!state.showPivots && !(r.char===state.selectedChar && r.part===selectedPartIndex)) continue;
        const selected=r.char===state.selectedChar && r.part===selectedPartIndex;
        const p=r.pivotScreen;
        drawCtx.save();drawCtx.beginPath();drawCtx.arc(p.x,p.y,selected?13:8,0,Math.PI*2);
        drawCtx.fillStyle=selected?'#ff3b78':'rgba(255,105,180,.88)';drawCtx.fill();
        drawCtx.lineWidth=2.5;drawCtx.strokeStyle='#fff';drawCtx.stroke();
        drawCtx.fillStyle='#fff';drawCtx.font='bold 10px system-ui';drawCtx.textAlign='center';drawCtx.textBaseline='middle';
        drawCtx.fillText(selected?'●':'',p.x,p.y);drawCtx.restore();
      }
    }

    drawCtx.restore();
    if (scheduleNext) requestAnimationFrame(renderFrame);
  }


  // High-resolution still export: redraws all layers directly at 4K rather than
  // enlarging the 720px preview, preserving the source PNG detail.
  document.getElementById('btnExport4K').addEventListener('click', () => {
    const btn = document.getElementById('btnExport4K');
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Rendering 4K…';
    try {
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = 3840;
      exportCanvas.height = Math.round(3840 * (canvas.height / canvas.width));
      renderFrame(performance.now(), exportCanvas, false);
      exportCanvas.toBlob(blob => {
        if (!blob) { alert('Could not create the 4K PNG.'); btn.disabled = false; btn.textContent = oldText; return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'headbop_4k.png';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        btn.disabled = false;
        btn.textContent = oldText;
      }, 'image/png');
    } catch (err) {
      console.error('4K export failed:', err);
      alert('4K export failed. Try using fewer or smaller source images.');
      btn.disabled = false;
      btn.textContent = oldText;
    }
  });

  // Load FFmpeg.wasm on demand. Try two CDNs because some mobile browsers or
  // networks block one CDN. Use the single-threaded core for better compatibility
  // on Android and avoid SharedArrayBuffer / cross-origin-isolation requirements.
  let ffmpegLoadPromise = null;
  async function importFirstWorking(urls) {
    let lastError;
    for (const url of urls) {
      try { return await import(url); }
      catch (err) { lastError = err; console.warn('Could not load encoder module:', url, err); }
    }
    throw lastError || new Error('Could not load the MP4 encoder modules.');
  }
  async function convertWebMToMP4(webmBlob, onProgress) {
    if (!webmBlob || !webmBlob.size) throw new Error('The WebM recording is empty.');
    if (!ffmpegLoadPromise) {
      ffmpegLoadPromise = (async () => {
        const ffmpegModule = await importFirstWorking([
          'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js',
          'https://unpkg.com/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js'
        ]);
        const utilModule = await importFirstWorking([
          'https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.2/dist/esm/index.js',
          'https://unpkg.com/@ffmpeg/util@0.12.2/dist/esm/index.js'
        ]);
        const { FFmpeg } = ffmpegModule;
        const { fetchFile, toBlobURL } = utilModule;
        let ffmpeg = new FFmpeg();
        ffmpeg.on('progress', ({ progress }) => onProgress?.(Math.max(0, Math.min(1, progress))));

        let loadError;
        for (const cdn of ['https://cdn.jsdelivr.net/npm', 'https://unpkg.com']) {
          let temporaryWorkerURLs = [];
          try {
            const packageBase = `${cdn}/@ffmpeg/ffmpeg@0.12.15/dist/esm`;
            const coreBase = `${cdn}/@ffmpeg/core@0.12.10/dist/umd`;

            // FFmpeg 0.12 starts a separate class worker. Its default URL is
            // relative to the CDN-hosted module, which browsers block on GitHub
            // Pages. Build an origin-local Blob worker and redirect its two
            // relative module imports to same-origin Blob module URLs.
            const [workerResponse, constResponse, errorsResponse, coreResponse, wasmResponse] = await Promise.all([
              fetch(`${packageBase}/worker.js`),
              fetch(`${packageBase}/const.js`),
              fetch(`${packageBase}/errors.js`),
              fetch(`${coreBase}/ffmpeg-core.js`),
              fetch(`${coreBase}/ffmpeg-core.wasm`)
            ]);
            for (const [label, response] of [['FFmpeg worker', workerResponse], ['FFmpeg constants', constResponse], ['FFmpeg errors', errorsResponse], ['Encoder core', coreResponse], ['Encoder WASM', wasmResponse]]) {
              if (!response.ok) throw new Error(`${label} download failed (${response.status}).`);
            }

            const [workerTextRaw, constText, errorsText, coreBlob, wasmBlob] = await Promise.all([
              workerResponse.text(), constResponse.text(), errorsResponse.text(), coreResponse.blob(), wasmResponse.blob()
            ]);
            const constURL = URL.createObjectURL(new Blob([constText], { type: 'text/javascript' }));
            const errorsURL = URL.createObjectURL(new Blob([errorsText], { type: 'text/javascript' }));
            temporaryWorkerURLs.push(constURL, errorsURL);
            const workerText = workerTextRaw
              .replaceAll('"./const.js"', JSON.stringify(constURL))
              .replaceAll("'./const.js'", JSON.stringify(constURL))
              .replaceAll('"./errors.js"', JSON.stringify(errorsURL))
              .replaceAll("'./errors.js'", JSON.stringify(errorsURL));
            if (workerText === workerTextRaw || workerText.includes('"./const.js"') || workerText.includes('"./errors.js"')) {
              throw new Error('Could not prepare the local FFmpeg worker modules.');
            }

            const classWorkerURL = URL.createObjectURL(new Blob([workerText], { type: 'text/javascript' }));
            temporaryWorkerURLs.push(classWorkerURL);
            const coreURL = URL.createObjectURL(new Blob([coreBlob], { type: 'text/javascript' }));
            const wasmURL = URL.createObjectURL(new Blob([wasmBlob], { type: 'application/wasm' }));
            try {
              await ffmpeg.load({ coreURL, wasmURL, classWorkerURL });
              return { ffmpeg, fetchFile };
            } finally {
              URL.revokeObjectURL(coreURL);
              URL.revokeObjectURL(wasmURL);
            }
          } catch (err) {
            loadError = err;
            console.warn('FFmpeg same-origin worker/CDN initialisation failed:', cdn, err);
            // If load failed after creating a Worker, terminate it before trying
            // the next CDN. FFmpeg's public API supports terminate().
            if (!ffmpeg.loaded) {
              try { ffmpeg.terminate(); } catch (_) {}
              // A terminated FFmpeg instance cannot be reused; create a fresh one.
              // Reassign the outer instance used by this loader.
              ffmpeg = new FFmpeg();
              ffmpeg.on('progress', ({ progress }) => onProgress?.(Math.max(0, Math.min(1, progress))));
            }
          } finally {
            temporaryWorkerURLs.forEach(url => URL.revokeObjectURL(url));
          }
        }
        throw loadError || new Error('Could not initialise the MP4 encoder.');
      })().catch(err => { ffmpegLoadPromise = null; throw err; });
    }

    const { ffmpeg, fetchFile } = await ffmpegLoadPromise;
    const stamp = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const inputName = `headbop_input_${stamp}.webm`;
    const outputName = `headbop_output_${stamp}.mp4`;
    try {
      await ffmpeg.writeFile(inputName, await fetchFile(webmBlob));
      // libx264 produces the most widely compatible MP4. Check the exit code:
      // FFmpeg may return a non-zero code without throwing a JavaScript exception.
      let exitCode = await ffmpeg.exec([
        '-i', inputName, '-map', '0:v:0', '-an', '-c:v', 'libx264',
        '-preset', 'ultrafast', '-crf', '18', '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart', outputName
      ]);
      if (exitCode !== 0) {
        console.warn('H.264 encoding unavailable; trying compatible MPEG-4 video.');
        await ffmpeg.deleteFile(outputName).catch(() => {});
        exitCode = await ffmpeg.exec([
          '-i', inputName, '-map', '0:v:0', '-an', '-c:v', 'mpeg4',
          '-q:v', '2', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputName
        ]);
      }
      if (exitCode !== 0) throw new Error('The encoder could not create an MP4. Try exporting at 1080p instead of 4K.');
      const data = await ffmpeg.readFile(outputName);
      if (!data || !data.length) throw new Error('The encoder created an empty MP4.');
      // Pass the exact typed-array view, not its potentially larger backing buffer.
      return new Blob([data], { type: 'video/mp4' });
    } finally {
      await ffmpeg.deleteFile(inputName).catch(() => {});
      await ffmpeg.deleteFile(outputName).catch(() => {});
    }
  }

  // High-quality video export. Render to a dedicated full-resolution canvas rather
  // than recording the small on-screen preview. Manual frame capture keeps the
  // exported frames in sync with the animation and avoids uneven capture timing.
  document.getElementById('btnRecord').addEventListener('click', async () => {
    if (isRecording) return;
    const btn = document.getElementById('btnRecord');
    const overlay = document.getElementById('countdownOverlay');
    const qualitySelect = document.getElementById('videoExportQuality');
    const selectedWidth = Number(qualitySelect.value) || 1080;

    if (state.countdown) {
      overlay.style.display = 'flex';
      for (let s = 3; s >= 1; s--) {
        overlay.textContent = s;
        await new Promise(r => setTimeout(r, 1000));
      }
      overlay.style.display = 'none';
    }

    const oldText = btn.textContent;
    btn.disabled = true;
    qualitySelect.disabled = true;
    isRecording = true;
    isPlaying = true;
    startTime = performance.now();
    const durationMs = ((8 * 60) / state.bpm) * 1000;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = selectedWidth;
    exportCanvas.height = Math.max(1, Math.round(selectedWidth * (canvas.height / canvas.width)));

    try {
      const exportCtx = exportCanvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
      if (!exportCtx) throw new Error('Could not create the export canvas.');
      // The renderer paints an opaque background; alpha:false avoids extra
      // compositing and helps keep colours consistent in the encoded video.
      const stream = exportCanvas.captureStream(0);
      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack || typeof videoTrack.requestFrame !== 'function') {
        stream.getTracks().forEach(t => t.stop());
        throw new Error('Manual high-quality frame capture is not supported by this browser.');
      }

      const preferredTypes = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
      ];
      const mimeType = preferredTypes.find(t => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw new Error('This browser does not support WebM video export.');
      const bitrate = selectedWidth >= 2160 ? 42000000 : selectedWidth >= 1440 ? 26000000 : 18000000;
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: bitrate
      });
      const chunks = [];
      let frameTimer = null;
      let finishTimer = null;
      let frameCount = 0;
      let stopped = false;
      const frameInterval = 1000 / 60;

      const stopExport = () => {
        if (stopped) return;
        stopped = true;
        if (frameTimer) clearInterval(frameTimer);
        if (finishTimer) clearTimeout(finishTimer);
        // Capture the final frame before stopping to avoid a short/blank tail.
        renderFrame(performance.now(), exportCanvas, false);
        videoTrack.requestFrame();
        if (recorder.state !== 'inactive') recorder.stop();
      };

      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onerror = e => {
        console.error('Video encoder error:', e.error || e);
        stopExport();
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const webmBlob = new Blob(chunks, { type: mimeType });
        try {
          if (!webmBlob.size) throw new Error('The video recording was empty.');
          btn.textContent = 'Loading MP4 encoder…';
          const mp4Blob = await convertWebMToMP4(webmBlob, progress => {
            btn.textContent = `Converting to MP4… ${Math.round(progress * 100)}%`;
          });
          if (!mp4Blob.size) throw new Error('The MP4 encoder returned an empty file.');
          const url = URL.createObjectURL(mp4Blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `headbop_${state.bpm}bpm_${selectedWidth}p_8beat_loop.mp4`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch (err) {
          console.error('MP4 conversion failed:', err);
          // Keep the recording rather than losing it if this browser cannot run WASM.
          const url = URL.createObjectURL(webmBlob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `headbop_${state.bpm}bpm_${selectedWidth}p_8beat_loop.webm`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
          alert(`MP4 conversion failed, so your original WebM was saved instead.\n\n${err.message || 'The browser could not initialise the encoder.'}\n\nTry 1080p, keep this page open, and make sure the browser has an internet connection. If you opened the HTML directly as a file, try hosting it on HTTPS.`);
        } finally {
          isRecording = false;
          btn.disabled = false;
          qualitySelect.disabled = false;
          btn.textContent = oldText;
        }
      };

      // Paint the first frame before recording begins so there is no blank lead-in.
      renderFrame(performance.now(), exportCanvas, false);
      recorder.start(1000);
      videoTrack.requestFrame();
      const exportStarted = performance.now();
      frameTimer = setInterval(() => {
        if (recorder.state !== 'recording') return;
        renderFrame(performance.now(), exportCanvas, false);
        videoTrack.requestFrame();
        frameCount++;
        btn.textContent = `Rendering video… ${Math.min(99, Math.round((performance.now() - exportStarted) / durationMs * 100))}%`;
      }, frameInterval);
      finishTimer = setTimeout(stopExport, durationMs);
    } catch (err) {
      console.error('Video export failed:', err);
      alert(`Video export failed: ${err.message || 'Unsupported browser feature.'}`);
      isRecording = false;
      btn.disabled = false;
      qualitySelect.disabled = false;
      btn.textContent = oldText;
    }
  });

  // Quick Inspector: always-visible high-frequency controls with immediate preview.
  const quickFields={quickOffsetX:'offsetX',quickOffsetY:'offsetY',quickTilt:'tilt',quickScale:'scale'};
  function syncQuickInspector(){
    const t=getSelectedPartTarget();
    const name=selectedPartName();
    const n=document.getElementById('quickInspectorName');if(n)n.textContent=name;
    const p=document.getElementById('previewSelection');if(p)p.textContent=`Person ${state.selectedChar+1} · ${name}`;
    Object.entries(quickFields).forEach(([id,key])=>{const el=document.getElementById(id);if(el && document.activeElement!==el)el.value=Number(t[key]??0);});
  }
  Object.entries(quickFields).forEach(([id,key])=>{
    const el=document.getElementById(id);if(!el)return;
    el.addEventListener('focus',()=>beginEdit());
    el.addEventListener('input',()=>{const t=getSelectedPartTarget();const v=Number(el.value);if(Number.isFinite(v)){t[key]=v;const def=headSliderDefs.find(d=>d.key===key);if(def){const s=document.getElementById(`slider-headSlidersContainer-${key}`);const val=document.getElementById(`val-headSlidersContainer-${key}`);if(s)s.value=v;if(val)val.textContent=formatVal(v,def.unit);}}});
    el.addEventListener('change',()=>{commitEdit();syncAllUI();});
  });
  document.getElementById('btnPreviewZoom')?.addEventListener('click',()=>{const wrap=document.getElementById('canvasWorkspace');wrap?.scrollIntoView({behavior:'smooth',block:'nearest'});});

  // Boot App
  restoreCanvasSize();
  syncAllUI();
  updateHistoryUI();
  rebuildBodyUploadRows();
  rebuildLayerOrderUI();
  restoreAssets();
  rebuildLayerOrderUI();
  syncQuickInspector();
  requestAnimationFrame(renderFrame);
})();

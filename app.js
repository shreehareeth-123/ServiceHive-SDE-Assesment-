// Simple frontend to interact with SlotSwapper backend.
const apiBase = ''; // same origin; backend serves frontend when running from backend directory
function getToken(){ return localStorage.getItem('token'); }
function setToken(t){ localStorage.setItem('token', t); }
async function api(path, opts={}){
  const headers = opts.headers || {};
  headers['Content-Type'] = 'application/json';
  const token = getToken();
  if(token) headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(path, {...opts, headers});
  return res.json();
}

document.getElementById('signup').onclick = async ()=>{
  const name = document.getElementById('name').value;
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;
  const r = await api('/api/auth/signup', { method:'POST', body: JSON.stringify({name,email,password}) });
  if(r.token){ setToken(r.token); document.getElementById('authStatus').innerText = 'Signed up and logged in'; showApp(); }
  else document.getElementById('authStatus').innerText = JSON.stringify(r);
}

document.getElementById('login').onclick = async ()=>{
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;
  const r = await api('/api/auth/login', { method:'POST', body: JSON.stringify({email,password}) });
  if(r.token){ setToken(r.token); document.getElementById('authStatus').innerText = 'Logged in'; showApp(); }
  else document.getElementById('authStatus').innerText = JSON.stringify(r);
}

document.getElementById('createEvtBtn').onclick = async ()=>{
  const title = document.getElementById('etitle').value;
  const startTime = document.getElementById('estart').value;
  const endTime = document.getElementById('eend').value;
  const r = await api('/api/events', { method:'POST', body: JSON.stringify({ title, startTime, endTime }) });
  alert(JSON.stringify(r));
  await loadEvents();
}

async function loadEvents(){
  const list = document.getElementById('eventsList');
  list.innerHTML = '';
  const evts = await api('/api/events');
  if(evts.error) return alert(JSON.stringify(evts));
  evts.forEach(e=>{
    const d = document.createElement('div'); d.className='card';
    d.innerHTML = `<b>${e.title}</b><div>${new Date(e.start_time).toLocaleString()} - ${new Date(e.end_time).toLocaleString()}</div>
      <div>Status: ${e.status}</div>
      <button onclick='makeSwappable(${e.id})'>Make SWAPPABLE</button>`;
    list.appendChild(d);
  });
}

async function makeSwappable(id){
  const r = await api('/api/events/'+id+'/status', { method:'PATCH', body: JSON.stringify({ status: 'SWAPPABLE' }) });
  alert(JSON.stringify(r));
  await loadEvents();
  await loadMarketplace();
}

async function loadMarketplace(){
  const m = document.getElementById('marketList');
  m.innerHTML = '';
  const slots = await api('/api/swappable-slots');
  if(slots.error) return;
  slots.forEach(s=>{
    const d = document.createElement('div'); d.className='card';
    d.innerHTML = `<b>${s.title}</b><div>Owner: ${s.owner_name}</div><div>${new Date(s.start_time).toLocaleString()}</div>
      <button onclick='requestSwap(${s.id})'>Request Swap</button>`;
    m.appendChild(d);
  });
}

async function requestSwap(theirSlotId){
  // choose first own swappable slot automatically (for demo)
  const myEvents = await api('/api/events');
  const mySwappables = myEvents.filter(e=> e.status === 'SWAPPABLE');
  if(mySwappables.length === 0){ alert('Make one of your slots SWAPPABLE first'); return; }
  const mySlotId = mySwappables[0].id;
  const r = await api('/api/swap-request', { method:'POST', body: JSON.stringify({ mySlotId, theirSlotId }) });
  alert(JSON.stringify(r));
  await loadEvents(); await loadMarketplace(); await loadRequests();
}

async function loadRequests(){
  const rdiv = document.getElementById('incoming'); rdiv.innerHTML = '<h4>Incoming</h4>';
  const od = document.getElementById('outgoing'); od.innerHTML = '<h4>Outgoing</h4>';
  const data = await api('/api/swap-requests');
  if(data.incoming){
    data.incoming.forEach(i=>{
      const d = document.createElement('div'); d.className='card';
      d.innerHTML = `<div>From: ${i.requester_name} | status: ${i.status}</div>
        <button onclick='respond(${i.id}, true)'>Accept</button>
        <button onclick='respond(${i.id}, false)'>Reject</button>`;
      rdiv.appendChild(d);
    });
  }
  if(data.outgoing){
    data.outgoing.forEach(o=>{
      const d = document.createElement('div'); d.className='card';
      d.innerText = `To: ${o.responder_name} | status: ${o.status}`;
      od.appendChild(d);
    });
  }
}

async function respond(requestId, accept){
  const r = await api('/api/swap-response/'+requestId, { method:'POST', body: JSON.stringify({ accept }) });
  alert(JSON.stringify(r));
  await loadEvents(); await loadMarketplace(); await loadRequests();
}

function showApp(){
  document.getElementById('createEvent').style.display = 'block';
  document.getElementById('myEvents').style.display = 'block';
  document.getElementById('marketplace').style.display = 'block';
  document.getElementById('requests').style.display = 'block';
  loadEvents(); loadMarketplace(); loadRequests();
}

const $ = id => document.getElementById(id);
const bloodGroups = ["A+","A-","B+","B-","AB+","AB-","O+","O-"];
let latest = [];
function toast(message){const t=$("toast");t.textContent=message;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
async function api(url,method="GET",body){const r=await fetch(url,{method,headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw new Error(d.error||"Request failed");return d}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function refresh(){
 try{
  const d=await api("/api/dashboard");latest=d.nodes;
  const active=d.nodes.filter(n=>n.online).length;
  $("activeCount").textContent=`${active} / 3`;$("leader").textContent=d.leader;$("networkStatus").textContent=active===3?"Healthy":active?"Degraded":"Offline";
  $("nodes").innerHTML=d.nodes.map(n=>`<article class="node-card"><div class="node-top"><span class="node-id">${n.id} · NODE</span><span class="status ${n.online?"":"off"}">${n.status}</span></div><h3>${esc(n.name)}</h3><p>Independent HTTP service · localhost:${n.port}</p><div class="node-meta"><span>Lamport: ${n.logicalClock??"—"}</span><span>Term: ${n.term??"—"}</span></div></article>`).join("");
  const online=d.nodes.find(n=>n.online&&n.inventory);
  $("inventory").innerHTML=bloodGroups.map(g=>`<div class="blood"><b>${g}</b><span>AVAILABLE UNITS</span><strong>${online?online.inventory[g]??0:"—"} units</strong></div>`).join("");
  $("clockRows").innerHTML=d.nodes.map(n=>`<tr><td><b>${n.id}</b></td><td>${n.physicalTime?new Date(n.physicalTime).toLocaleTimeString():"Unavailable"}</td><td>${n.logicalClock??"—"}</td><td>${n.leader??"—"}</td><td>${n.prepared?Object.keys(n.prepared).length:"—"}</td></tr>`).join("");
  $("events").innerHTML=d.nodes.filter(n=>n.events).flatMap(n=>n.events.slice(0,3).map(e=>`<span class="event-chip">${n.id} · L${e.logicalClock} · ${esc(e.message)}</span>`)).slice(0,9).join("");
 }catch(e){toast(e.message)}
}
$("requestForm").addEventListener("submit",async e=>{
 e.preventDefault();const box=$("requestResult");box.className="result";box.textContent="Executing distributed request…";
 try{const d=await api("/api/request","POST",{node:$("nodeSelect").value,bloodGroup:$("bloodGroup").value,units:$("units").value});box.innerHTML=`<b>Committed · ${d.txId}</b><br>${d.message}<br>Votes: ${d.votes.map(v=>`${v.node}: ${v.vote}`).join(" · ")}`;await refresh()}
 catch(err){box.className="result error";box.textContent=err.message;await refresh()}
});
async function runElection(){try{const d=await api("/api/election","POST",{});toast(`${d.algorithm}: leader ${d.leader}`);await refresh()}catch(e){toast(e.message)}}
async function syncClocks(){try{const d=await api("/api/sync-clocks","POST",{});toast("Clock synchronization completed");console.table(d.results);await refresh()}catch(e){toast(e.message)}}
async function nodeAction(action){try{const id=$("failureNode").value;await api(`/api/nodes/${id}/${action}`,"POST",{});$("actionResult").textContent=`${id} ${action==="fail"?"marked unavailable":"recovered from persistent state"}.`;await refresh()}catch(e){$("actionResult").textContent=e.message}}
async function viewFile(){try{const d=await api(`/api/nodes/${$("fileNode").value}/file`);const w=window.open("","_blank");w.document.write(`<pre style="white-space:pre-wrap;font:13px monospace;padding:20px">${esc(JSON.stringify(d,null,2))}</pre>`)}catch(e){toast(e.message)}}
refresh();setInterval(refresh,7000);

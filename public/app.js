const $ = id => document.getElementById(id);
const video = $("video"), canvas = $("captureCanvas"), ctx = canvas.getContext("2d");
let stream = null, layout = "single", filter = "natural", shots = [], finalBlob = null, finalUrl = null, pendingAutoUpload = false, isUploading = false;
const filterCss = {
  natural: "none",
  bw: "grayscale(1) contrast(1.08)",
  cream: "sepia(.18) saturate(.82) brightness(1.05)",
  warm: "sepia(.28) saturate(1.25) hue-rotate(-8deg) contrast(1.03)",
  rose: "sepia(.12) saturate(1.18) hue-rotate(326deg) brightness(1.03)",
  vintage: "sepia(.35) saturate(.78) contrast(.92) brightness(1.04)",
  cool: "saturate(.85) hue-rotate(8deg) contrast(1.03)",
  fade: "saturate(.72) contrast(.86) brightness(1.08)"
};
function showMessage(text, error=false){$("message").textContent=text;$("message").classList.toggle("error",error)}
function updatePreview(blob){
  if(finalUrl) URL.revokeObjectURL(finalUrl);
  finalBlob=blob; finalUrl=URL.createObjectURL(blob);
  $("previewImage").src=finalUrl;$("previewImage").hidden=false;$("previewEmpty").hidden=true;
  $("download").disabled=false;$("saveDrive").disabled=false;
  if(pendingAutoUpload){pendingAutoUpload=false;uploadToDrive();}
}
function applyVideoFilter(){video.style.filter=filterCss[filter]||"none"}
document.querySelectorAll(".filter").forEach(btn=>btn.addEventListener("click",()=>{
  document.querySelectorAll(".filter").forEach(x=>x.classList.remove("active"));
  btn.classList.add("active");filter=btn.dataset.filter;applyVideoFilter();
  if(shots.length) renderOutput();
}));
document.querySelectorAll(".choice").forEach(btn=>btn.addEventListener("click",()=>{
  document.querySelectorAll(".choice").forEach(x=>x.classList.remove("active"));
  btn.classList.add("active");layout=btn.dataset.layout;shots=[];finalBlob=null;
  $("previewImage").hidden=true;$("previewEmpty").hidden=false;$("download").disabled=true;$("saveDrive").disabled=true;
  showMessage(layout==="strip"?"Photo strip dipilih. Ambil 3 gambar untuk melengkapkan strip.":"Single photo dipilih.");
}));
$("startCamera").addEventListener("click", async()=>{
  try{
    if(!navigator.mediaDevices?.getUserMedia) throw new Error("Kamera memerlukan laman HTTPS atau localhost.");
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:1920},height:{ideal:1080}},audio:false});
    video.srcObject=stream;video.classList.add("active");$("cameraPlaceholder").hidden=true;
    $("cameraStatus").textContent="CAMERA READY";$("takePhoto").disabled=false;$("retake").disabled=false;
    $("startCamera").textContent="Camera ready";applyVideoFilter();
  }catch(e){showMessage(e.message||"Tidak dapat mengakses kamera. Sila benarkan permission.",true)}
});
async function countdown(){
  const el=$("countdown");el.style.display="block";
  for(let n=3;n>0;n--){el.textContent=n;await new Promise(r=>setTimeout(r,700))}
  el.textContent="✳";await new Promise(r=>setTimeout(r,250));el.style.display="none";
}
$("takePhoto").addEventListener("click",async()=>{
  if(!stream)return;
  $("takePhoto").disabled=true;await countdown();
  const w=video.videoWidth,h=video.videoHeight;
  const shot=document.createElement("canvas");shot.width=w;shot.height=h;
  const c=shot.getContext("2d");
  c.translate(w,0);c.scale(-1,1);c.filter=filterCss[filter]||"none";c.drawImage(video,0,0,w,h);c.filter="none";
  shots.push(shot);
  if(layout==="single"){shots=shots.slice(-1);pendingAutoUpload=true;renderOutput();showMessage("Photo captured. Saving your memory to the wedding gallery…");}
  else if(shots.length>=3){shots=shots.slice(-3);pendingAutoUpload=true;renderOutput();showMessage("Your 3-photo strip is ready. Saving to the wedding gallery…");}
  else showMessage(`Photo ${shots.length} of 3 captured. Take ${3-shots.length} more.`);
  $("takePhoto").disabled=false;
});
$("retake").addEventListener("click",()=>{
  shots=[];finalBlob=null;$("previewImage").hidden=true;$("previewEmpty").hidden=false;
  $("download").disabled=true;$("saveDrive").disabled=true;showMessage("Ready for a fresh set of photos.");
});
function renderOutput(){
  if(!shots.length)return;
  const name=$("eventName").value.trim()||"Our Wedding";
  const date=$("eventDate").value;
  const strip=layout==="strip", margin=strip?42:48, gap=strip?18:0;
  const photoW=strip?540:900, photoH=strip?360:1125;
  const width=photoW+margin*2, height=strip?margin*2+photoH*3+gap*2+150:photoH+margin*2+125;
  const out=document.createElement("canvas");out.width=width;out.height=height;
  const c=out.getContext("2d");
  c.fillStyle="#f8f4ed";c.fillRect(0,0,width,height);
  c.strokeStyle="#c7b18c";c.lineWidth=2;c.strokeRect(18,18,width-36,height-36);
  c.strokeStyle="#dfd2bd";c.lineWidth=1;c.strokeRect(25,25,width-50,height-50);
  const count=strip?3:1;
  for(let i=0;i<count;i++){
    const shot=shots[strip?i:shots.length-1];const y=margin+i*(photoH+gap);
    c.save();c.filter=filterCss[filter]||"none";
    // Cover crop with center framing
    const scale=Math.max(photoW/shot.width,photoH/shot.height), sw=photoW/scale, sh=photoH/scale;
    c.drawImage(shot,(shot.width-sw)/2,(shot.height-sh)/2,sw,sh,margin,y,photoW,photoH);
    c.restore();
  }
  c.textAlign="center";c.fillStyle="#75654f";
  c.font="italic 34px Georgia";c.fillText(name,width/2,height-(strip?83:76));
  c.font="15px Arial";c.letterSpacing="3px";c.fillStyle="#a18d70";c.fillText(date?new Date(date+"T00:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"}).toUpperCase():"WITH LOVE, ALWAYS",width/2,height-(strip?48:42));
  out.toBlob(blob=>{if(blob)updatePreview(blob)},"image/jpeg",.93);
}
$("download").addEventListener("click",()=>{
  if(!finalBlob)return;
  const a=document.createElement("a");a.href=finalUrl;
  const safe=($("eventName").value||"wedding").replace(/[^a-z0-9-_]/gi,"_");
  a.download=`${safe}-photobooth.jpg`;a.click();
});
async function uploadToDrive(){
  if(!finalBlob || isUploading)return;
  const eventName=$("eventName").value.trim()||"Our Wedding",eventDate=$("eventDate").value||"date-not-set";
  isUploading=true;$("saveDrive").disabled=true;$("saveDrive").textContent="Saving your memory…";
  try{
    const image=await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(finalBlob);
    });
    const response=await fetch("/api/photos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({image,eventName,eventDate,layout,filter})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Upload failed");
    showMessage("Your photo has been saved automatically to the wedding gallery. Thank you!");
    await loadGallery();
  }catch(e){showMessage(e.message+" You can retry using Save to wedding gallery.",true)}
  finally{isUploading=false;$("saveDrive").disabled=false;$("saveDrive").innerHTML='Save to wedding gallery <span>↗</span>'}
}
$("saveDrive").addEventListener("click",uploadToDrive);
async function loadGallery(){
  const eventName=$("eventName").value.trim(),eventDate=$("eventDate").value;
  $("galleryGrid").innerHTML='<div class="gallery-empty">Loading lovely memories…</div>';
  try{
    const qs=new URLSearchParams();if(eventName&&eventDate){qs.set("eventName",eventName);qs.set("eventDate",eventDate)}
    const r=await fetch("/api/photos?"+qs.toString());const data=await r.json();if(!r.ok)throw new Error(data.error);
    $("galleryCount").textContent=`${data.photos.length} ${data.photos.length===1?"memory":"memories"}`;
    if(!data.photos.length){$("galleryGrid").innerHTML='<div class="gallery-empty">No photos yet. Be the first to add a memory.</div>';return}
    $("galleryGrid").innerHTML="";
    data.photos.forEach(p=>{
      const card=document.createElement("article");card.className="gallery-item";
      const img=document.createElement("img");img.loading="lazy";img.src=`/api/photos/${encodeURIComponent(p.id)}/image`;img.alt="Wedding memory";
      const caption=document.createElement("p");caption.textContent=new Date(p.createdTime).toLocaleString();
      card.append(img,caption);$("galleryGrid").append(card);
    });
  }catch(e){$("galleryGrid").innerHTML=`<div class="gallery-empty">Gallery unavailable: ${escapeHtml(e.message)}</div>`}
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("refreshGallery").addEventListener("click",loadGallery);
$("eventName").addEventListener("change",loadGallery);$("eventDate").addEventListener("change",loadGallery);
const params = new URLSearchParams(window.location.search);
if (params.get("name")) $("eventName").value = params.get("name").slice(0,50);
if (params.get("date") && /^\\d{4}-\\d{2}-\\d{2}$/.test(params.get("date"))) $("eventDate").value = params.get("date");
else $("eventDate").value=new Date().toISOString().slice(0,10);
loadGallery();
window.addEventListener("beforeunload",()=>{if(stream)stream.getTracks().forEach(t=>t.stop())});

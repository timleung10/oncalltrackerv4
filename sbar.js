function el(id){return document.getElementById(id);}
const s=el("s"), b=el("b"), a=el("a"), r=el("r"), preview=el("preview");
function build(){
  const lines=[];
  lines.push("SBAR (anonymised)","");
  lines.push("S: "+(s.value||"").trim(),"");
  lines.push("B: "+(b.value||"").trim(),"");
  lines.push("A: "+(a.value||"").trim(),"");
  lines.push("R: "+(r.value||"").trim());
  return lines.join("\n");
}
function render(){ preview.textContent = build(); }
async function copyText(text){
  try{ await navigator.clipboard.writeText(text); alert("Copied."); }
  catch{
    const ta=document.createElement("textarea"); ta.value=text; document.body.appendChild(ta);
    ta.select(); document.execCommand("copy"); document.body.removeChild(ta); alert("Copied.");
  }
}
["input","change"].forEach(evt=>[s,b,a,r].forEach(x=>x.addEventListener(evt, render)));
el("copySbar").addEventListener("click", ()=>copyText(build()));
el("clearSbar").addEventListener("click", ()=>{ s.value=""; b.value=""; a.value=""; r.value=""; render(); });
render();

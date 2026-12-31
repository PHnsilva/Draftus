// Avisos podem aparecer numa chamada anterior ou na resposta final do agente.
// O estado remoto continua sendo validado separadamente: texto não prova escrita.
export function observedRoadmapPending(calls,messages) {
  const out=[];
  for(const call of calls)for(const content of call.result??[]){
    if(content.type!=="text")continue;
    try{for(const p of JSON.parse(content.text)?.pending??[])if(/roadmap/i.test(p.resource??p.reason??""))out.push(p);}catch{}
  }
  for(const text of messages)for(const paragraph of text.split(/\n\s*\n/)){
    const plain=paragraph.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    if(/roadmap/.test(plain)&&/(pendente|pendencia|limitacao avancada|limitad[ao] pela api|exige.{0,80}(interface|manual))/.test(plain)&&!/(sem (qualquer )?pendencia|nao ha (qualquer )?(pendencia|limitacao))/.test(plain))
      out.push({resource:"Roadmap",reason:paragraph,source:"assistant"});
  }
  return out;
}

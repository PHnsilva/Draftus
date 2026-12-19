import test from "node:test";
import assert from "node:assert/strict";
import {observedRoadmapPending} from "../scripts/catalogue-observations.js";
test("aviso de Roadmap não precisa ser repetido em todas as consultas posteriores",()=>{
  const calls=[{result:[{type:"text",text:JSON.stringify({pending:[{resource:"Roadmap",reason:"Conferir na interface"}]})}]},{result:[{type:"text",text:JSON.stringify({pending:[]})}]}];
  assert.equal(observedRoadmapPending(calls,[]).length,1);
  assert.equal(observedRoadmapPending([], ["Pendente: configuração avançada do Roadmap, limitada pela API."]).length,1);
  assert.equal(observedRoadmapPending([], ["Roadmap concluído. Sem pendências."]).length,0);
  assert.equal(observedRoadmapPending([], ["Roadmap criado."]).length,0);
});

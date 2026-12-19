// Servidor exclusivo do benchmark. Não é instalado nem exposto pelo produto.
import {createInterface} from "node:readline";
import {writeFile,appendFile} from "node:fs/promises";
import {join} from "node:path";
import {dispatch} from "../bin/ghpo-mcp.js";
import {catalogueSession} from "./catalogue-session.js";
const [root,route,feature]=process.argv.slice(2),session=await catalogueSession(root,feature);
await writeFile(join(root,"before.json"),JSON.stringify(session.fixture.before));
await writeFile(join(root,"input.json"),JSON.stringify(session.fixture.desired));
const cli={name:"draftus_cli",description:"Executa comandos locais da instalação Draftus. args é uma lista de strings, por exemplo [show,plan.json]. Comandos deste caso: init,add,show,options,help. Arquivos devem estar na raiz da simulação.",inputSchema:{type:"object",properties:{args:{type:"array",items:{type:"string"}}},required:["args"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}};
const control={name:"github_code",description:"Executa JavaScript assíncrono escrito pelo agente sobre APIs GitHub sintéticas, sem funções Draftus. api.snapshot() retorna {state:{project,fields,views,repos},itemList,deps,writes}. api.history() retorna histórico bruto {project,statusField,items,histories,apiCalls}. Métodos async: createProject(),createField(projectId,spec),updateField(field,spec),createView(null,project,spec,fields),addItem(projectId,nodeId),setValue(projectId,itemId,fieldId,{singleSelectOptionId|iterationId|date|number}),clearValue(projectId,itemId,fieldId),request(method,path,body). files.read/write JSON e files.text leem somente arquivos do caso. facts={config,now}. hash(obj) calcula SHA-256 de JSON.stringify. Retorne resumo; não há compilador, presets ou geração automática de texto. Sem rede, shell, import ou acesso ao ambiente.",inputSchema:{type:"object",properties:{code:{type:"string"}},required:["code"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}};
control.description+=" Contrato de campos: spec={name,dataType,options?:string[],calendar?:[{name,start,days}]}. Exemplo SINGLE_SELECT: {name:'Status',dataType:'SINGLE_SELECT',options:['Backlog','Ready','In progress','In review','Done']}. Não envie opções como objetos GraphQL. createView spec={name,layout,filter?,group?,columns?,visible:string[]}, agrupamentos são nomes de campos em string. Para criar issue use request('POST','/repos/OWNER/REPO/issues',{title,body,type?,labels:string[]}); PATCH parcial aceita propriedades de issue. Criar recursos requer executar as operações: retornar um plano em JSON não aplica nada.";
control.description+=" createMilestone(repo,spec={title,description?,dueOn?}) cria marco e retorna {number,...}; associe via PATCH /repos/OWNER/REPO/issues/NUMBER com {milestone:number}.";
const name=session.defaultCall()[0],all=(await dispatch({method:"tools/list"},{initialized:true})).tools;
for await(const line of createInterface({input:process.stdin})) {
  let m;
  try{
    m=JSON.parse(line);if(!("id"in m))continue;let result;
    if(m.method==="initialize")result={protocolVersion:m.params?.protocolVersion??"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"draftus-catalogue-test",version:"1"}};
    else if(m.method==="ping")result={};
    else if(m.method==="tools/list")result={tools:route==="manual"?[control]:name==="draftus_cli"?[cli]:all.filter(t=>t.name===name).map(t=>({...t,annotations:{...t.annotations,openWorldHint:false}}))};
    else {
      if(m.method!=="tools/call")throw Error("Método inválido.");
      const params=m.params;
      if(route==="manual"&&params.name!=="github_code")throw Error("Rota manual não dispõe do Draftus.");
      const value=route==="manual"?await session.control(params.arguments.code):await session.product(params.name,params.arguments);
      result={content:[{type:"text",text:JSON.stringify(value)}]};
      // Persistir mesmo antes da verificação para contar e diagnosticar falhas.
      await writeFile(join(root,"after.json"),JSON.stringify({n:session.fixture.api.n,state:session.fixture.api.state,itemList:session.fixture.api.itemList,deps:[...session.fixture.api.deps],writes:session.fixture.api.writes}));
      await writeFile(join(root,"result.json"),JSON.stringify(value??null));
      try{await session.finish();await writeFile(join(root,"valid.json"),"true");}catch(e){await writeFile(join(root,"valid.json"),JSON.stringify({error:e.message}));}
      await appendFile(join(root,"calls.jsonl"),JSON.stringify({name:params.name,args:params.arguments})+"\n");
    }
    process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m.id,result})+"\n");
  }catch(e){process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m?.id??null,result:{isError:true,content:[{type:"text",text:e.message}]}})+"\n");}
}

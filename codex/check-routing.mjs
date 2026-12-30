import {join} from 'node:path';
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {createServer} from "node:http";
import assert from "node:assert/strict";
const c=new Client({name:"routing-check",version:"1"});
const logs=[[],[]];
const servers=logs.map(log=>createServer((req,res)=>{log.push(req.url);res.writeHead(503);res.end()}));
try{
  await Promise.all(servers.map(s=>new Promise(r=>s.listen(0,"127.0.0.1",r))));
  await c.connect(new StdioClientTransport({command:process.execPath,args:[join(import.meta.dirname,"remote.mjs")]}));
  const {tools}=await c.listTools();
  const upstream = new Client({name:"catalog-check",version:"1"});
  const expected = [];
  try {
    await upstream.connect(new StdioClientTransport({
      command:process.execPath, args:[join(import.meta.dirname,"../dist/index.js"),"--full"],
      env:{COMFYUI_URL:"http://127.0.0.1:1",COMFYUI_MCP_FORCE_REMOTE:"1",COMFYUI_MCP_AUTO_UPDATE_DISABLE:"1"}
    }));
    let cursor;
    do {
      const page = await upstream.listTools({cursor});
      expected.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);
  } finally { await upstream.close(); }
  assert(expected.length > 0);
  assert.equal(tools.length,expected.length);
  for (const [i,tool] of expected.entries()) {
    const schema = tool.inputSchema;
    schema.properties ??= {};
    schema.properties.remote_url = tools[i].inputSchema.properties.remote_url;
    assert.equal(schema.properties.remote_url.type,"string");
    schema.required = ["remote_url",...(schema.required??[])];
    assert.deepEqual(tools[i],tool);
  }
  console.log("Upstream schemas verified:",tools.length);
  assert(tools.every(t=>t.inputSchema.required.includes("remote_url")));
  const stats=remote_url=>c.callTool({name:"get_system_stats",arguments:{action:"stats",remote_url}});
  for(const url of [undefined,"file:///x","http://user:pass@localhost"]) {
    assert(await stats(url).then(r=>r.isError,()=>true));
  }
  for(const i of [0,1,0]){
    const n=logs[i].length;
    await stats("http://127.0.0.1:"+servers[i].address().port+"/test"+i);
    console.log(logs);
    assert(logs[i].slice(n).includes("/test"+i+"/system_stats"));
    assert(logs[i].every(p=>p.startsWith("/test"+i+"/")));
  }
  async function graph(args) {
    const result=await c.callTool({name:"create_workflow",arguments:{remote_url:"http://127.0.0.1:"+servers[0].address().port+"/test0",...args}});
    assert(!result.isError);
    return JSON.parse(result.content[0].text);
  }
  const workflow=await graph({action:"create",template:"txt2img",params:{positive_prompt:"mountains",checkpoint:"test.safetensors"}});
  assert.equal(workflow[2].inputs.text,"mountains");
  const changed=await graph({action:"modify",workflow,operations:[{op:"set_input",node_id:"2",input_name:"text",value:"ocean"}]});
  assert.equal(changed.workflow[2].inputs.text,"ocean");
  console.log("PASS");
}finally{servers.forEach(s=>s.close()); await c.close()}

import {join} from "node:path";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {Server} from "@modelcontextprotocol/sdk/server/index.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {ListToolsRequestSchema, CallToolRequestSchema} from "@modelcontextprotocol/sdk/types.js";

const root = import.meta.dirname;

const info = {name:"comfyui-remote", version:"1.0.0"};
const sessions = new Map();

function normalize(raw) {
  if (typeof raw !== "string" || !/^https?:\/\//i.test(raw)) throw Error("请指定本次任务的 remote_url (HTTP/HTTPS)");
  const u = new URL(raw);
  if (u.username || u.password || u.search || u.hash || u.port==="0") throw Error("仅支持不含凭据、查询参数和片段的服务根地址");
  return u.href.replace(/\/+$/, "");
}

async function connect(url) {
  const client = new Client(info);
  const transport = new StdioClientTransport({
    command:process.execPath, args:[join(root,"..","dist","index.js"),"--full"], cwd:root,
    env:{COMFYUI_URL:url, COMFYUI_MCP_FORCE_REMOTE:"1", COMFYUI_MCP_AUTO_UPDATE_DISABLE:"1"}
  });
  client.onclose = () => sessions.delete(url);
  try { await client.connect(transport); return client; }
  catch (e) { await transport.close(); sessions.delete(url); throw e; }
}

// 使用独立的完整模式进程读取注册表，不探测本机 ComfyUI，也不执行工具。
async function discoverTools() {
  const source = await connect("http://127.0.0.1:1");
  const tools = [];
  try {
    let cursor;
    do {
      const page = await source.listTools({cursor});
      for (const tool of page.tools) {
        const schema = tool.inputSchema;
        schema.properties ??= {};
        if (Object.hasOwn(schema.properties, "remote_url")) {
          throw Error(tool.name + " 使用了路由保留字段 remote_url");
        }
        schema.properties.remote_url = {
          type:"string", description:"用户为本次任务指定的 ComfyUI 根地址，含协议、端口及路径前缀。"
        };
        schema.required = ["remote_url", ...(schema.required ?? [])];
        tools.push(tool);
      }
      cursor = page.nextCursor;
    } while (cursor);
    return tools;
  } finally {
    await source.close();
  }
}

const tools = await discoverTools();
const server = new Server(info,{capabilities:{tools:{}}});
server.setRequestHandler(ListToolsRequestSchema, async()=>({tools}));
server.setRequestHandler(CallToolRequestSchema, async({params}, {signal})=>{
  if (!tools.some(t=>t.name===params.name)) throw Error("未知工具");
  const {remote_url,...args} = params.arguments??{};
  const url = normalize(remote_url);
  if (!sessions.has(url)) sessions.set(url, connect(url));
  const client = await sessions.get(url);
  return client.callTool({name:params.name, arguments:args},undefined,{signal,timeout:280000});
});
server.onclose = async()=> {
  await Promise.allSettled([...sessions.values()].map(async p=>(await p).close()));
};
await server.connect(new StdioServerTransport());

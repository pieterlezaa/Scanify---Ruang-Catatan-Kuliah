import { createServer } from 'node:http';
import { createProxyServer } from 'http-proxy-3';

const upstream = {
  '/auth/v1': '127.0.0.1:54331',
  '/rest/v1': '127.0.0.1:54332',
  '/realtime/v1': '127.0.0.1:54333',
  '/storage/v1': '127.0.0.1:54334',
  '/functions/v1/scanify': '127.0.0.1:54335',
};
const proxy = createProxyServer({ changeOrigin: true });
function target(req) {
  const path = new URL(req.url,'http://localhost').pathname;
  const prefix = Object.keys(upstream).find(value => path===value || path.startsWith(value+'/'));
  if (!prefix) return null;
  req.url=req.url.slice(prefix.length) || '/';
  if (req.url.startsWith('?')) req.url='/'+req.url;
  if (prefix==='/realtime/v1' && req.url.startsWith('/websocket')) req.url='/socket'+req.url;
  return 'http://'+upstream[prefix];
}
const server=createServer((req,res)=>{
  if (req.url==='/health') { res.writeHead(200).end('Scanify'); return; }
  const destination=target(req);
  if (!destination) { res.writeHead(404).end(); return; }
  proxy.web(req,res,{ target:destination });
});
server.on('upgrade',(req,socket,head)=>{
  const destination=target(req);
  if (!destination) { socket.destroy(); return; }
  proxy.ws(req,socket,head,{target:destination,changeOrigin:false,headers:{host:'realtime-dev.scanify'}});
});
proxy.on('error',(_err,_req,res)=>{
  if (typeof res.writeHead==='function' && !res.headersSent) res.writeHead(503,{'Content-Type':'application/json'}).end('{"error":"Layanan Scanify sedang dimulai."}');
  else res.destroy();
});
server.listen(54321,'127.0.0.1');

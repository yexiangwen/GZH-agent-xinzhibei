// The development server keeps the shared site's HTTP password in memory only.
// Browsers talk to this loopback server; the Tencent API key remains on Tencent Cloud.
export function createCloudApiProxy(target) {
 let authorization = '';
 const plugin = {
  name: 'shared-material-site-login',
  configureServer(server) {
   server.middlewares.use('/__cloud-login', async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const expectedOrigin = `http://${req.headers.host}`;
    if (req.method !== 'POST' || req.headers.origin !== expectedOrigin || !req.headers['content-type']?.startsWith('application/json')) {
     res.statusCode = 403; res.end(JSON.stringify({ error: '请从本机素材库页面连接共享服务。' })); return;
    }
    try {
     let raw = '';
     for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 4096) throw new Error('输入内容过长。');
     }
     const { username, password } = JSON.parse(raw);
     if (typeof username !== 'string' || typeof password !== 'string' || !username || !password || username.length > 128 || password.length > 1024) throw new Error('请填写网站账号和密码。');
     const candidate = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
     const response = await fetch(new URL('/api/bootstrap', target), { headers: { Authorization: candidate }, redirect: 'manual', signal: AbortSignal.timeout(10000) });
     await response.body?.cancel();
     if (response.status !== 200) {
      res.statusCode = response.status === 401 ? 401 : 502;
      res.end(JSON.stringify({ error: response.status === 401 ? '网站账号或密码不正确。' : '云端服务暂不可用，请稍后重试。' }));
      return;
     }
     authorization = candidate;
     res.end(JSON.stringify({ ok: true }));
    } catch (error) {
     res.statusCode = 400;
     res.end(JSON.stringify({ error: error.message === '输入内容过长。' || error.message === '请填写网站账号和密码。' ? error.message : '无法连接云端服务，请检查网络后重试。' }));
    }
   });
  },
 };
 const proxy = {
  target, changeOrigin: true, secure: true,
  configure(server) {
   server.on('proxyReq', request => { if (authorization) request.setHeader('Authorization', authorization); });
  },
 };
 return { plugin, proxy };
}

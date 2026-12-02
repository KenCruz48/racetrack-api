const fs = require('node:fs/promises');
const path = require('node:path');
const REPO = 'KenCruz48/racetrack-api';
const SERVICES = ['srv-dc6rts7f3r2c73crne8g', 'srv-dc83nj3m8hqs73e3hg5g'];
const FAILED = ['build_failed', 'update_failed', 'canceled', 'pre_deploy_failed'];

async function deploy({ sha, githubToken, renderKey, request = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), save = async () => {} }) {
  if (!/^[a-f0-9]{40}$/.test(sha || '') || !githubToken || !renderKey) throw new Error('Faltan commit o credenciales privadas de CI.');
  const report = { commit: sha, startedAt: new Date().toISOString(), status: 'checking', deployments: [] };
  const gh = async route => {
    const r = await request(`https://api.github.com/repos/${REPO}${route}`, { headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('No se pudo verificar GitHub.'); return r.json();
  };
  const render = async (route, body) => {
    const r = await request('https://api.render.com/v1' + route, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${renderKey}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`Render rechazó la operación (HTTP ${r.status}).`); return r.json();
  };
  try {
    let ready = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      const head = await gh('/git/ref/heads/prod');
      if (head.object.sha !== sha) { report.status = 'superseded'; await save(report); return report; }
      const response = await gh(`/commits/${sha}/check-runs?per_page=100`);
      const latest = new Map();
      for (const check of response.check_runs) if (!latest.has(check.name) || check.id > latest.get(check.name).id) latest.set(check.name, check);
      const required = ['frontend', 'release-source'].map(name => latest.get(name));
      if (required.some(c => c?.status === 'completed' && c.conclusion !== 'success')) throw new Error('Una comprobación requerida no aprobó.');
      if (required.every(c => c?.status === 'completed' && c.conclusion === 'success')) { ready = true; break; }
      await wait(15000);
    }
    if (!ready) throw new Error('Tiempo de espera de comprobaciones excedido.');
    // Parent jobs in Continuous Testing have already passed. Pin the verified SHA.
    const head = await gh('/git/ref/heads/prod');
    if (head.object.sha !== sha) { report.status = 'superseded'; await save(report); return report; }
    for (const service of SERVICES) {
      const created = await render(`/services/${service}/deploys`, { commitId: sha });
      if (created.commit?.id !== sha || !/^dep-[a-z0-9]+$/.test(created.id)) throw new Error('Render no confirmó el commit candidato.');
      report.deployments.push({ service, id: created.id, status: created.status, commit: sha });
    }
    report.status = 'deploying'; await save(report);
    for (let attempt = 0; attempt < 120; attempt++) {
      for (const item of report.deployments) {
        const state = await render(`/services/${item.service}/deploys/${item.id}`);
        item.status = state.status;
        if (FAILED.includes(state.status)) throw new Error('El despliegue candidato falló; revisar Render sin reemplazar datos.');
      }
      if (report.deployments.every(d => d.status === 'live')) { report.status = 'passed'; report.finishedAt = new Date().toISOString(); await save(report); return report; }
      await save(report); await wait(10000);
    }
    throw new Error('Tiempo de despliegue excedido.');
  } catch (error) { report.status = 'failed'; report.error = error.message; await save(report); throw error; }
}

if (require.main === module) {
  const output = path.resolve('evidence/generated/sprint4/deploy-production.json');
  const save = async report => { await fs.mkdir(path.dirname(output), { recursive: true }); await fs.writeFile(output, JSON.stringify(report, null, 2)); };
  deploy({ sha: process.env.GITHUB_SHA, githubToken: process.env.GITHUB_TOKEN, renderKey: process.env.RENDER_DEPLOY_KEY, save })
    .then(report => console.log(JSON.stringify(report, null, 2))).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { deploy };

const test = require('node:test');
const assert = require('node:assert/strict');
const { deploy } = require('../scripts/deploy-render');
const sha = 'a'.repeat(40);
function fixture({ stale = false, failedCheck = false, failedDeploy = false } = {}) {
  const posts = [];
  const request = async (url, options) => {
    let body;
    if (url.includes('/git/ref/')) body = { object: { sha: stale ? 'b'.repeat(40) : sha } };
    else if (url.includes('/check-runs')) body = { check_runs: ['frontend','release-source'].map((name,id)=>({name,id,status:'completed',conclusion:failedCheck?'failure':'success'})) };
    else if (options.method === 'POST') { posts.push(JSON.parse(options.body)); body = { id: 'dep-test' + posts.length, commit: { id: sha }, status: 'build_in_progress' }; }
    else body = { status: failedDeploy ? 'build_failed' : 'live' };
    return { ok: true, json: async () => body };
  };
  return { request, posts };
}
const config = { sha, githubToken: 'fake-github-key', renderKey: 'fake-render-key', wait: async () => {} };
test('CD publica solo el SHA probado y espera ambos servicios live sin divulgar claves', async () => {
  const f = fixture(); const report = await deploy({ ...config, request:f.request });
  assert.deepEqual(f.posts,[{commitId:sha},{commitId:sha}]); assert.equal(report.status,'passed');
  assert.doesNotMatch(JSON.stringify(report),/fake-github-key|fake-render-key/);
});
test('CD rechaza comprobaciones fallidas y no publica versiones superadas', async () => {
  const failed = fixture({failedCheck:true}); await assert.rejects(deploy({...config,request:failed.request}),/no aprobó/); assert.equal(failed.posts.length,0);
  const stale=fixture({stale:true}); assert.equal((await deploy({...config,request:stale.request})).status,'superseded');assert.equal(stale.posts.length,0);
});
test('CD no informa éxito cuando una compilación de Render falla', async () => {
  const f=fixture({failedDeploy:true});await assert.rejects(deploy({...config,request:f.request}),/candidato falló/);
});

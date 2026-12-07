import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Exercise the actual CLI in a separate process with every HTTP request stubbed.
// An image or unverified-video request fails instead of reaching the network.
const preload = `
  import assert from 'node:assert/strict';
  const variants = ['01M6MQG2J9ZF86MES4FJ4MR1DJ', '01M765CW9DP2X9GD4MG8G54P2V'];
  const workflow = '01M6MQJ5G8ESWMGB3TH7F28PXH';
  const type = 'voplica.types.ai.video.BaseVideoGenerationInput';
  let modelReads = 0, billingReads = 0, dryRuns = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(url).origin, 'https://api.voplica.com');
    const body = JSON.parse(init.body);
    const method = new URL(url).pathname.split('/').at(-1);
    let result;
    if (method === 'GetWorkflowVariant') {
      result = { workflowVariant: { variantId: workflow, status: 'PUBLISHED',
        inputsSpec: { main: { valueSpec: { literalType: { protoTypeUrl: type } } } } } };
    } else if (method === 'GetMessageSpec') {
      const entries = Object.fromEntries(Object.entries({ prompt: 'STRING', width: 'INT32', height: 'INT32',
        num_frames: 'INT32', base_model_id: 'STRING', generation_mode: 'ANY_ENUM' })
        .map(([key, dataType]) => [key, { literalType: { dataType } }]));
      entries.references = { listType: { valueSpec: { literalType: { protoTypeUrl: 'voplica.types.ai.common.MediaReference' } } } };
      result = { messageSpec: { entries } };
    } else if (method === 'GetModelVariant') {
      assert.ok(variants.includes(body.id), 'The H3 checker must not inspect the expanded image catalogue');
      modelReads++;
      result = { modelVariant: { variantId: body.id, modelFamily: 'MINIMAX_H3', status: 'PUBLISHED', inferenceEnabled: true } };
    } else if (method === 'GetBillingInfo') {
      billingReads++;
      result = { billingInfo: { permanentCreditsMilli: '1000' } };
    } else if (method === 'ExecuteWorkflow') {
      assert.equal(body.dryRun, true, 'The checker must never submit a paid generation');
      assert.equal(body.workflowVariantId, workflow);
      assert.ok(variants.includes(body.workflowInput.main.mapLiteral.map.base_model_id.literal.stringValue));
      assert.equal(body.visibility, 'PRIVATE');
      dryRuns++;
      result = { workflowExecutionId: 'dry_run_' + dryRuns };
    } else {
      throw new Error('Unexpected request: ' + method);
    }
    return Response.json(result);
  };
  process.on('exit', () => console.log('CHECK_COUNTS', JSON.stringify({ modelReads, billingReads, dryRuns })));
`

test('the actual Voplica CLI checks only the two documented H3 variants and never submits paid work', () => {
  const cwd = fileURLToPath(new URL('../../', import.meta.url))
  for (const authenticated of [false, true]) {
    const output = execFileSync(process.execPath, ['--import', 'tsx', '--import',
      `data:text/javascript,${encodeURIComponent(preload)}`, 'scripts/voplica-check.ts', ...(authenticated ? ['--dry-run'] : [])], {
      cwd, encoding: 'utf8', timeout: 15_000,
      env: { PATH: process.env.PATH, VOPLICA_API_KEY: 'synthetic_check_key' },
    })
    assert.match(output, /minimax-h3: verified/)
    assert.match(output, /h3-eros-max: verified/)
    const counts = JSON.parse(output.match(/CHECK_COUNTS (.+)/)![1]!)
    assert.deepEqual(counts, { modelReads: 2, billingReads: authenticated ? 1 : 0, dryRuns: authenticated ? 2 : 0 })
  }
})

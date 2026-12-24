import test from 'node:test';import assert from 'node:assert/strict';
import {envReadiness,healthInterpretation,REQUIRED_RENDER_ENV} from './env-readiness.mjs';
test('missing env names listed, no deploy/secrets',()=>{const r=envReadiness(['SUPABASE_URL'],{cloudConfigured:false});assert.equal(r.status,'NOT_DONE');assert.ok(r.missing.includes('SUPABASE_SERVICE_ROLE_KEY'));assert.equal(r.deployWithoutOwnerYes,false);assert.equal(r.secretsInChat,false);});
test('all names + cloud true ready for live test only',()=>{assert.equal(envReadiness(REQUIRED_RENDER_ENV,{cloudConfigured:true}).status,'READY_FOR_LIVE_TEST');});
test('health mismatch flagged',()=>{assert.equal(healthInterpretation({ok:true,aiProvider:'openai',aiModel:'gemini-3.8-flash',cloudConfigured:false}).providerModelMismatch,true);});
test('health issue codes drive exact fix, no values',()=>{const r=envReadiness(REQUIRED_RENDER_ENV,{cloudConfigured:false,cloudConfigIssues:['SUPABASE_URL_invalid','SUPABASE_keys_identical']});assert.equal(r.status,'NOT_DONE');assert.match(r.nextStep,/SUPABASE_URL_invalid/);assert.match(r.nextStep,/no values in chat/);});

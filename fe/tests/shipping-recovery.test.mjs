import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createServer } from 'vite';
let server, presentation, ApiError;
before(async () => {
  server = await createServer({ configFile:false, envDir:false, optimizeDeps:{noDiscovery:true,include:[]}, server:{middlewareMode:true,hmr:false} });
  presentation = await server.ssrLoadModule('/src/features/fulfillment-notify/types/shipping-presentation.ts');
  ({ ApiError } = await server.ssrLoadModule('/src/api/client.ts'));
});
after(async () => server?.close());
test('business failures release a pending operation while ambiguous failures keep its retry key', () => {
  for (const status of [400,401,403,404,409,422]) assert.equal(presentation.isDefinitiveShippingError(new ApiError(status,'BUSINESS_ERROR','fixture')),true);
  for (const status of [0,408,425,429,500,502,503,504]) assert.equal(presentation.isDefinitiveShippingError(new ApiError(status,'RETRYABLE','fixture')),false);
  assert.equal(presentation.isDefinitiveShippingError(new TypeError('Network failed')),false);
});
test('shipping status choices use the actual UI state machine and keep terminal states closed', () => {
  assert.deepEqual(presentation.transitions.READY_FOR_PICKUP,['PICKED_UP','CANCELLED']);
  assert.deepEqual(presentation.transitions.FAILED,['IN_TRANSIT','RETURNED']);
  for (const status of ['DELIVERED','RETURNED','CANCELLED']) assert.deepEqual(presentation.transitions[status],[]);
});

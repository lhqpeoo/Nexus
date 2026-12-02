// Isolated visual-QA fixture. Never imported by server.ts or production builds.
import { hash } from 'bcryptjs';
import { MemoryStore } from './memory-store.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp } from '../src/app.js';
if (process.env.NEXUS_BROWSER_TEST !== '1') throw new Error('Explicit browser test flag required');
const store=new MemoryStore(await hash('visual-test-only',4));
store.user.name='Kiểm thử giao diện';store.roles=['ADMIN','BUYER','SELLER','SUPPORT'];
const service=new AuthService(store,new AccessTokens('visual-test-secret-not-for-production-'.repeat(2)));
createApp(service,{origin:'http://localhost:8444',secure:false}).listen(3101,'127.0.0.1');

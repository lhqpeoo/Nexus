import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
let client: typeof import('../src/api/client');
const session = { accessToken:'access', accessExpiresAt:'2030-01-01T00:00:00Z',sessionExpiresAt:'2030-01-01T00:30:00Z',user:{id:'1',username:'buyer',name:'Nguyễn Văn An',email:'buyer@example.invalid',roles:['BUYER'],permissions:['AUTH.LOGIN']} };
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
beforeEach(async()=>{vi.resetModules();vi.stubGlobal('window',new EventTarget());vi.stubGlobal('navigator',{});client=await import('../src/api/client');});
afterEach(()=>vi.unstubAllGlobals());
describe('Frontend auth client',()=>{
  it('submits password recovery anonymously without retrying mutations or storing credentials',async()=>{
    const {authService}=await import('../src/services/auth.service');
    const fetch=vi.fn().mockResolvedValueOnce(response({message:'Check inbox'},202)).mockResolvedValueOnce(response({message:'Reset complete'})).mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch',fetch);client.setSession(session);
    const input={email:'buyer@example.invalid',code:'012345',password:'New-password-123',confirmPassword:'New-password-123'};
    await authService.forgotPassword(input.email);await authService.resetPassword(input);
    await expect(authService.resetPassword(input)).rejects.toMatchObject({code:'NETWORK_ERROR'});
    expect(fetch.mock.calls.map(call=>call[0])).toEqual(['/api/v1/auth/forgot-password','/api/v1/auth/reset-password','/api/v1/auth/reset-password']);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({email:input.email});
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(input);
    for(const call of fetch.mock.calls)expect(call[1].headers.Authorization).toBeUndefined();
  });
  it('retains only a pending-login challenge and resends with that token instead of credentials',async()=>{
    const { authService }=await import('../src/services/auth.service');
    const challenge={resendToken:'signed.resend.challenge',expiresAt:'2030-01-01T00:05:00Z'};
    const fetch=vi.fn().mockResolvedValueOnce(response({code:'EMAIL_NOT_VERIFIED',message:'Verify email',verificationChallenge:challenge},403)).mockResolvedValueOnce(response({verificationRequired:true,emailDelivery:'sent',message:'Sent'},202)).mockResolvedValueOnce(response({}));
    vi.stubGlobal('fetch',fetch);
    let pendingError:InstanceType<typeof client.ApiError>|undefined;
    try{await authService.login('buyer','private-test-password');}catch(error){pendingError=error as InstanceType<typeof client.ApiError>;}
    expect(pendingError?.verificationChallenge).toEqual(challenge);expect(fetch).toHaveBeenCalledTimes(1);
    await authService.resendVerificationWithChallenge(pendingError!.verificationChallenge!.resendToken);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({resendToken:challenge.resendToken});
    expect(fetch.mock.calls[1][1].body).not.toContain('private-test-password');expect(fetch.mock.calls[1][1].headers.Authorization).toBeUndefined();
    await client.request('/auth/me',{},true);expect(fetch.mock.calls[2][1].headers.Authorization).toBeUndefined();
  });
  it('does not accept malformed challenge metadata or attach a challenge to invalid credentials',async()=>{
    const { authService }=await import('../src/services/auth.service');
    vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(response({code:'EMAIL_NOT_VERIFIED',verificationChallenge:{resendToken:'token',expiresAt:'bad-date'}},403)).mockResolvedValueOnce(response({code:'INVALID_CREDENTIALS',verificationChallenge:{resendToken:'token',expiresAt:'2030-01-01'}},401)));
    await expect(authService.login('buyer','password')).rejects.toMatchObject({verificationChallenge:undefined});
    await expect(authService.login('buyer','password')).rejects.toMatchObject({verificationChallenge:undefined});
  });
  it('submits registration, verification and resend to public APIs without issuing a local session', async () => {
    const { authService } = await import('../src/services/auth.service');
    const input = { username:'newbuyer',name:'Nguyễn Văn An',email:'buyer@example.invalid',phone:'0901234567',identityNumber:'123456789012',gender:'UNSPECIFIED' as const,dateOfBirth:'2000-01-01',address:'TP. Hồ Chí Minh',password:'Safe-password-123',confirmPassword:'Safe-password-123' };
    const fetch = vi.fn().mockResolvedValueOnce(response({ verificationRequired:true,emailDelivery:'sent',message:'Check email' },202)).mockResolvedValueOnce(response({ message:'Verified' })).mockResolvedValueOnce(response({ verificationRequired:true,emailDelivery:'unknown',message:'Check email' },202));
    vi.stubGlobal('fetch',fetch);
    await authService.register(input);await authService.verifyEmail(input.username,'012345');await authService.resendVerification(input.username,input.password);
    expect(fetch.mock.calls.map(call=>call[0])).toEqual(['/api/v1/auth/register','/api/v1/auth/verify-email','/api/v1/auth/resend-verification']);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(input);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({username:input.username,code:'012345'});
    for(const call of fetch.mock.calls)expect(call[1].headers.Authorization).toBeUndefined();
  });
  it('logout sends the current bearer and clears the local token after server success', async () => {
    const { authService } = await import('../src/services/auth.service');
    client.setSession(session);
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(response({}));
    vi.stubGlobal('fetch', fetch);
    await authService.logout();
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/auth/logout');
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer access' } });
    await client.request('/auth/me', {}, true);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBeUndefined();
  });
  it('logout clears the local token even when the server cannot be reached', async () => {
    const { authService } = await import('../src/services/auth.service');
    client.setSession(session);
    const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response({}));
    vi.stubGlobal('fetch', fetch);
    await expect(authService.logout()).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/auth/logout');
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer access' } });
    await client.request('/auth/me', {}, true);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBeUndefined();
  });
  it('deduplicates concurrent session restoration and sends same-origin cookies/CSRF header',async()=>{
    const fetch=vi.fn(async()=>response(session));vi.stubGlobal('fetch',fetch);
    const [a,b]=await Promise.all([client.refreshSession(),client.refreshSession()]);expect(a).toEqual(b);expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({credentials:'same-origin',headers:{'X-Nexus-Request':'1'}});
  });
  it('retries a protected 401 once after refresh and uses new bearer token',async()=>{
    client.setSession({...session,accessToken:'old'});const fetch=vi.fn().mockResolvedValueOnce(response({message:'expired'},401)).mockResolvedValueOnce(response(session)).mockResolvedValueOnce(response({user:session.user}));vi.stubGlobal('fetch',fetch);
    await expect(client.request('/auth/me',{},true)).resolves.toEqual({user:session.user});expect(fetch).toHaveBeenCalledTimes(3);expect(fetch.mock.calls[2][1].headers.Authorization).toBe('Bearer access');
  });
  it('does not refresh or retry rejected login, forbidden response or network failure',async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(response({code:'INVALID_CREDENTIALS',message:'Sai'},401)).mockResolvedValueOnce(response({message:'Forbidden'},403)).mockRejectedValueOnce(new Error('offline'));vi.stubGlobal('fetch',fetch);
    await expect(client.request('/auth/login',{method:'POST'})).rejects.toMatchObject({status:401});await expect(client.request('/auth/me',{},true)).rejects.toMatchObject({status:403});await expect(client.request('/auth/me',{},true)).rejects.toMatchObject({code:'NETWORK_ERROR'});expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('surfaces a timeout instead of leaving a stalled login pending indefinitely',async()=>{
    const originalTimeout=AbortSignal.timeout;
    const timeout=vi.spyOn(AbortSignal,'timeout').mockImplementation(()=>originalTimeout(1));
    const fetch=vi.fn((_url:RequestInfo|URL,init:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
      const signal=init.signal!;
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    }));
    vi.stubGlobal('fetch',fetch);
    try {
      await expect(client.request('/auth/login',{method:'POST'})).rejects.toMatchObject({status:504,code:'REQUEST_TIMEOUT'});
      expect(timeout).toHaveBeenCalledWith(15000);
    } finally {
      timeout.mockRestore();
    }
  });
  it('clears session after invalid refresh and does not invent success',async()=>{
    client.setSession(session);const expired=vi.fn();window.addEventListener('nexus:expired',expired);vi.stubGlobal('fetch',vi.fn(async()=>response({message:'expired'},401)));
    await expect(client.refreshSession()).rejects.toMatchObject({status:401});expect(expired).toHaveBeenCalledTimes(1);
  });
  it('rejects late refresh after logout changed session generation',async()=>{
    let complete!:(response:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(resolve=>{complete=resolve;})));
    const refresh=client.refreshSession();client.setSession(null);complete(response(session));await expect(refresh).rejects.toMatchObject({code:'SESSION_CHANGED'});
  });
  it('accepts 204 logout without trying to parse JSON',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:204})));await expect(client.request('/auth/logout',{method:'POST'},true)).resolves.toBeUndefined();});
  it('preserves aborted requests instead of reporting network failure',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>{throw new DOMException('Aborted','AbortError');}));await expect(client.request('/auth/me',{signal:new AbortController().signal},true)).rejects.toMatchObject({name:'AbortError'});});
});
